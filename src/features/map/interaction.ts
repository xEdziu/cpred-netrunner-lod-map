import { isContainer, type MapElement, type MapElementType } from '@/model'
import { MAX_TOKEN_SIZE_M, MIN_TOKEN_SIZE_M } from './tokens'
import { snapToGrid, TEXT_SUPER, type Point } from './geometry'

/** Pointer travel (screen px) before a press turns into a drag / marquee. */
export const DRAG_THRESHOLD_PX = 4
export const ROTATION_SNAP_DEG = 15
/** Arrow-key nudge in metres. */
export const NUDGE_M = 0.5
export const MIN_ELEMENT_SIZE_M = 0.05

export type ElementPatch = Partial<MapElement>

export function exceedsDragThreshold(from: Point, to: Point, threshold = DRAG_THRESHOLD_PX): boolean {
  return Math.hypot(to.x - from.x, to.y - from.y) >= threshold
}

/**
 * Held modifier that places freely instead of snapping to the grid: Ctrl (Cmd on macOS) or Alt.
 */
export function isSnapBypass(e: { altKey: boolean; ctrlKey: boolean; metaKey: boolean }): boolean {
  return e.altKey || e.ctrlKey || e.metaKey
}

export interface GridSnap {
  enabled: boolean
  cellM: number
}

/**
 * World delta for a drag. With snapping the `anchor` (start position of the grabbed element)
 * lands on a grid corner and every other dragged element keeps its offset to it.
 * `bypass` (Ctrl/Alt, see isSnapBypass) disables snapping.
 */
export function snapDragDelta(anchor: Point, raw: Point, grid: GridSnap, bypass: boolean): Point {
  if (bypass || !grid.enabled || !(grid.cellM > 0)) return { x: raw.x, y: raw.y }
  return {
    x: snapToGrid(anchor.x + raw.x, grid.cellM) - anchor.x,
    y: snapToGrid(anchor.y + raw.y, grid.cellM) - anchor.y,
  }
}

export function rotationSnapAngles(step = ROTATION_SNAP_DEG): number[] {
  const out: number[] = []
  for (let a = 0; a < 360; a += step) out.push(a)
  return out
}

export type ArrowKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown'

/** Nudge vector (metres): 0.5 m, or one grid cell with Shift. */
export function nudgeDelta(key: ArrowKey, shift: boolean, cellM: number): Point {
  const step = shift ? cellM : NUDGE_M
  switch (key) {
    case 'ArrowLeft':
      return { x: -step, y: 0 }
    case 'ArrowRight':
      return { x: step, y: 0 }
    case 'ArrowUp':
      return { x: 0, y: -step }
    case 'ArrowDown':
      return { x: 0, y: step }
  }
}

/** Types that get a Konva Transformer; the others are only highlighted (they have no size). */
export function isTransformable(type: MapElementType): boolean {
  return type !== 'device' && type !== 'accessPoint'
}

/** Scale applied to the Konva node of an element when it is at rest. */
export function baseNodeScale(type: MapElementType): number {
  return type === 'text' ? 1 / TEXT_SUPER : 1
}

export interface TransformerConfig {
  keepRatio: boolean
  enabledAnchors: string[]
}

const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right']
const ALL_ANCHORS = [...CORNERS, 'top-center', 'middle-left', 'middle-right', 'bottom-center']

function needsKeepRatio(el: MapElement): boolean {
  // a group scales as one picture: stretching it would distort its parts relative to each other
  if (el.type === 'group') return true
  if (isContainer(el)) return el.children.some(needsKeepRatio)
  return el.type === 'text' || el.type === 'token' || (el.type === 'area' && el.geometry.shape === 'circle')
}

/**
 * Groups, text, tokens and circular areas (also inside compound shapes) keep their aspect ratio
 * (corner anchors only).
 */
export function transformerConfig(elements: readonly MapElement[]): TransformerConfig {
  const keepRatio = elements.some(needsKeepRatio)
  return { keepRatio, enabledAnchors: keepRatio ? CORNERS : ALL_ANCHORS }
}

/** Node state read from Konva after a transform. */
export interface NodeTransform {
  x: number
  y: number
  rotation: number
  scaleX: number
  scaleY: number
}

const round = (v: number, digits = 6): number => {
  const f = 10 ** digits
  return Math.round(v * f) / f
}

export function normalizeRotation(deg: number): number {
  return round(((deg % 360) + 360) % 360, 4)
}

const scaleList = (points: readonly number[], sx: number, sy: number): number[] =>
  points.map((v, i) => round(v * (i % 2 === 0 ? sx : sy)))

/** Holes of a flattened boolean shape scale with its outline. */
const scaleHoles = (el: MapElement, sx: number, sy: number): { holes?: number[][] } =>
  el.type === 'line' && el.holes ? { holes: el.holes.map((h) => scaleList(h, sx, sy)) } : {}

const size = (v: number): number => round(Math.max(v, MIN_ELEMENT_SIZE_M))

/**
 * Turns a finished Transformer gesture into an element patch: the node scale is baked into
 * width/height/radius/points/fontSize/geometry so the saved model never stores a scale.
 * `baseScale` is the node's resting scale (see baseNodeScale).
 */
export function bakeTransform(el: MapElement, t: NodeTransform, baseScale = 1): ElementPatch {
  const sx = Math.abs(t.scaleX / baseScale)
  const sy = Math.abs(t.scaleY / baseScale)
  const pose = { x: round(t.x), y: round(t.y), rotation: normalizeRotation(t.rotation) }
  switch (el.type) {
    case 'rect':
    case 'image':
      return { ...pose, width: size(el.width * sx), height: size(el.height * sy) }
    case 'ellipse':
      return { ...pose, radiusX: size(el.radiusX * sx), radiusY: size(el.radiusY * sy) }
    case 'line':
    case 'freehand':
      return { ...pose, points: scaleList(el.points, sx, sy), ...scaleHoles(el, sx, sy) }
    case 'text':
      return { ...pose, fontSize: round(Math.max(el.fontSize * ((sx + sy) / 2), 0.05), 4) }
    case 'area': {
      const g = el.geometry
      if (g.shape === 'rect') {
        return { ...pose, geometry: { shape: 'rect', width: size(g.width * sx), height: size(g.height * sy) } }
      }
      if (g.shape === 'circle') {
        return { ...pose, geometry: { shape: 'circle', radius: size(g.radius * ((sx + sy) / 2)) } }
      }
      return { ...pose, geometry: { shape: 'polygon', points: scaleList(g.points, sx, sy) } }
    }
    case 'token':
      return {
        ...pose,
        size: round(Math.min(Math.max(el.size * ((sx + sy) / 2), MIN_TOKEN_SIZE_M), MAX_TOKEN_SIZE_M), 4),
      }
    case 'group':
    case 'compound':
      return { ...pose, children: el.children.map((c) => scaleElement(c, sx, sy)) }
    case 'device':
    case 'accessPoint':
      return pose
  }
}

/**
 * Scales an element that lives in a group frame by (sx, sy) along the group axes: its position
 * and geometry are baked, its rotation is kept. Tokens stay circular (uniform factor min(sx, sy)),
 * devices / access points only move. Used when a group is resized: the model never stores a scale.
 */
export function scaleElement(el: MapElement, sx: number, sy: number): MapElement {
  if (sx === 1 && sy === 1) return el
  const pos = { x: round(el.x * sx), y: round(el.y * sy) }
  const avg = (sx + sy) / 2
  switch (el.type) {
    case 'rect':
    case 'image':
      return { ...el, ...pos, width: size(el.width * sx), height: size(el.height * sy) }
    case 'ellipse':
      return { ...el, ...pos, radiusX: size(el.radiusX * sx), radiusY: size(el.radiusY * sy) }
    case 'line':
    case 'freehand':
      return { ...el, ...pos, points: scaleList(el.points, sx, sy), ...scaleHoles(el, sx, sy) }
    case 'text':
      return { ...el, ...pos, fontSize: round(Math.max(el.fontSize * avg, 0.05), 4) }
    case 'area': {
      const g = el.geometry
      if (g.shape === 'rect') {
        return { ...el, ...pos, geometry: { shape: 'rect', width: size(g.width * sx), height: size(g.height * sy) } }
      }
      if (g.shape === 'circle') return { ...el, ...pos, geometry: { shape: 'circle', radius: size(g.radius * avg) } }
      return { ...el, ...pos, geometry: { shape: 'polygon', points: scaleList(g.points, sx, sy) } }
    }
    case 'token':
      return {
        ...el,
        ...pos,
        size: round(Math.min(Math.max(el.size * Math.min(sx, sy), MIN_TOKEN_SIZE_M), MAX_TOKEN_SIZE_M), 4),
      }
    case 'group':
    case 'compound':
      return { ...el, ...pos, children: el.children.map((c) => scaleElement(c, sx, sy)) }
    case 'device':
    case 'accessPoint':
      return { ...el, ...pos }
  }
}
