import { newId } from '@/model'
import type { EllipseElement, FreehandElement, ImageElement, LineElement, RectElement, TextElement } from '@/model'
import { canvasInk } from './canvasColors'
import { snapToGrid, type Point } from './geometry'
import { MIN_ELEMENT_SIZE_M, type GridSnap } from './interaction'

/** Pure helpers of the drawing tools (no stores, no DOM). */

export const DEFAULT_STROKE_WIDTH_M = 0.1
export const DEFAULT_TEXT_SIZE_M = 0.6
/** A drag shorter than this (metres) is a click and creates the default shape. */
export const MIN_DRAG_M = 0.2
export const DEFAULT_RECT_SIZE_M = 2
export const DEFAULT_ELLIPSE_RADIUS_M = 1
export const PEN_TOLERANCE_M = 0.05
/** Distance (screen px) within which a click closes a polygon. */
export const CLOSE_RADIUS_PX = 14
export const CLOSE_RADIUS_COARSE_PX = 22
const CLOSE_RADIUS_MAX_M = 0.6

const r6 = (v: number): number => Math.round(v * 1e6) / 1e6

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** Snaps a point to the grid when snapping is on and not bypassed (Ctrl/Alt). */
export function snapPoint(p: Point, grid: GridSnap, bypass: boolean): Point {
  if (!grid.enabled || bypass) return p
  return { x: snapToGrid(p.x, grid.cellM), y: snapToGrid(p.y, grid.cellM) }
}

export interface DragOptions {
  grid: GridSnap
  /** Ctrl/Alt held: no grid snapping. */
  bypass: boolean
  /** Shift: square / circle. */
  square: boolean
}

/** True when the pointer travelled less than MIN_DRAG_M, i.e. the gesture is a click. */
export function isTinyDrag(a: Point, b: Point): boolean {
  return Math.hypot(b.x - a.x, b.y - a.y) < MIN_DRAG_M
}

/**
 * Box spanned by a drag from `start` to `end` (world metres). Both corners snap to the grid;
 * Shift makes the box square (the longer side wins, direction follows the pointer).
 * An axis that collapsed to nothing becomes one grid cell (or the minimum size without a grid).
 */
export function boxFromDrag(start: Point, end: Point, opts: DragOptions): Box {
  const a = snapPoint(start, opts.grid, opts.bypass)
  let b = snapPoint(end, opts.grid, opts.bypass)
  const fallback = opts.grid.enabled && !opts.bypass ? opts.grid.cellM : MIN_ELEMENT_SIZE_M
  let dx = b.x - a.x
  let dy = b.y - a.y
  if (opts.square) {
    const side = Math.max(Math.abs(dx), Math.abs(dy)) || fallback
    dx = (dx < 0 ? -1 : 1) * side
    dy = (dy < 0 ? -1 : 1) * side
    b = { x: a.x + dx, y: a.y + dy }
  }
  const width = Math.abs(dx) < MIN_ELEMENT_SIZE_M ? fallback : Math.abs(dx)
  const height = Math.abs(dy) < MIN_ELEMENT_SIZE_M ? fallback : Math.abs(dy)
  return {
    x: r6(dx < 0 ? a.x - width : Math.min(a.x, b.x)),
    y: r6(dy < 0 ? a.y - height : Math.min(a.y, b.y)),
    width: r6(width),
    height: r6(height),
  }
}

/** Default shape box for a click: `size` square centred on the (snapped) click. */
export function boxFromClick(at: Point, size: number, grid: GridSnap, bypass: boolean): Box {
  const c = snapPoint(at, grid, bypass)
  return { x: r6(c.x - size / 2), y: r6(c.y - size / 2), width: size, height: size }
}

/** Resolves a press-drag into the final box (tiny drag = default size at the press point). */
export function resolveBox(
  shape: 'rect' | 'ellipse',
  start: Point,
  end: Point,
  opts: DragOptions,
): Box {
  if (isTinyDrag(start, end)) {
    const size = shape === 'rect' ? DEFAULT_RECT_SIZE_M : DEFAULT_ELLIPSE_RADIUS_M * 2
    return boxFromClick(start, size, opts.grid, opts.bypass)
  }
  return boxFromDrag(start, end, opts)
}

// ---------------------------------------------------------------- polygon / line

/** World distance within which a click closes a polygon, for a view scale in px per metre. */
export function closeThresholdM(scalePxPerM: number, coarse: boolean): number {
  const px = coarse ? CLOSE_RADIUS_COARSE_PX : CLOSE_RADIUS_PX
  return Math.min(px / Math.max(scalePxPerM, 1e-6), CLOSE_RADIUS_MAX_M)
}

/** True when `p` lies within `threshold` metres of the first point and a polygon is possible (3+ points). */
export function isNearFirstPoint(points: readonly Point[], p: Point, threshold: number): boolean {
  if (points.length < 3) return false
  return Math.hypot(p.x - points[0].x, p.y - points[0].y) <= threshold
}

/** Removes consecutive duplicate points (e.g. from the two clicks of a double click). */
export function dedupePoints(points: readonly Point[], eps = 1e-6): Point[] {
  const out: Point[] = []
  for (const p of points) {
    const last = out[out.length - 1]
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) > eps) out.push(p)
  }
  return out
}

/** Element origin = first point; coordinates are stored relative to it. */
export function relativePoints(points: readonly Point[]): { origin: Point; flat: number[] } {
  const origin = points[0]
  const flat: number[] = []
  for (const p of points) flat.push(r6(p.x - origin.x), r6(p.y - origin.y))
  return { origin, flat }
}

export function flatten(points: readonly Point[]): number[] {
  return points.flatMap((p) => [p.x, p.y])
}

// ---------------------------------------------------------------- freehand

function perpendicularDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy)
  if (len === 0) return Math.hypot(p.x - a.x, p.y - a.y)
  return Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x) / len
}

/** Ramer–Douglas–Peucker; keeps the first and last point. */
export function simplifyPoints(points: readonly Point[], tolerance: number): Point[] {
  if (points.length <= 2) return [...points]
  const keep = new Array<boolean>(points.length).fill(false)
  keep[0] = true
  keep[points.length - 1] = true
  const stack: [number, number][] = [[0, points.length - 1]]
  while (stack.length > 0) {
    const [from, to] = stack.pop()!
    let maxDist = 0
    let index = -1
    for (let i = from + 1; i < to; i++) {
      const d = perpendicularDistance(points[i], points[from], points[to])
      if (d > maxDist) {
        maxDist = d
        index = i
      }
    }
    if (index >= 0 && maxDist > tolerance) {
      keep[index] = true
      stack.push([from, index], [index, to])
    }
  }
  return points.filter((_, i) => keep[i])
}

/** Flat [x, y, ...] list to points. */
export function toPoints(flat: readonly number[]): Point[] {
  const out: Point[] = []
  for (let i = 0; i + 1 < flat.length; i += 2) out.push({ x: flat[i], y: flat[i + 1] })
  return out
}

// ---------------------------------------------------------------- element builders

const base = { rotation: 0, locked: false, hiddenFromPlayers: false }

/** Stroke colour for new shapes: readable on the map background. */
export function defaultInk(background: string): string {
  return canvasInk(background)
}

export function buildRect(box: Box, background: string): RectElement {
  return {
    ...base,
    id: newId(),
    type: 'rect',
    x: box.x,
    y: box.y,
    width: box.width,
    height: box.height,
    stroke: defaultInk(background),
    fill: null,
    strokeWidth: DEFAULT_STROKE_WIDTH_M,
    occluder: null,
  }
}

export function buildEllipse(box: Box, background: string): EllipseElement {
  return {
    ...base,
    id: newId(),
    type: 'ellipse',
    x: r6(box.x + box.width / 2),
    y: r6(box.y + box.height / 2),
    radiusX: r6(box.width / 2),
    radiusY: r6(box.height / 2),
    stroke: defaultInk(background),
    fill: null,
    strokeWidth: DEFAULT_STROKE_WIDTH_M,
    occluder: null,
  }
}

/** Line or polygon from 2+ absolute points; null when there are not enough distinct points. */
export function buildLine(points: readonly Point[], closed: boolean, background: string): LineElement | null {
  const pts = dedupePoints(points)
  if (pts.length < 2 || (closed && pts.length < 3)) return null
  const { origin, flat } = relativePoints(pts)
  return {
    ...base,
    id: newId(),
    type: 'line',
    x: r6(origin.x),
    y: r6(origin.y),
    points: flat,
    stroke: defaultInk(background),
    strokeWidth: DEFAULT_STROKE_WIDTH_M,
    dashed: false,
    closed,
    fill: null,
    occluder: null,
  }
}

/** Thickness (metres) of a wall drawn by the wall tool. */
export const WALL_STROKE_WIDTH_M = 0.25

/** A wall: a thick polyline (or closed room outline) that blocks line of sight up to `heightM` (null = ceiling). */
export function buildWall(
  points: readonly Point[],
  closed: boolean,
  background: string,
  heightM: number | null,
): LineElement | null {
  const line = buildLine(points, closed, background)
  if (!line) return null
  return { ...line, strokeWidth: WALL_STROKE_WIDTH_M, occluder: { heightM } }
}

/** Freehand stroke from raw points: simplified, origin = first point; null under 2 points. */
export function buildFreehand(raw: readonly Point[], background: string): FreehandElement | null {
  const pts = dedupePoints(simplifyPoints(raw, PEN_TOLERANCE_M))
  if (pts.length < 2) return null
  const { origin, flat } = relativePoints(pts)
  return {
    ...base,
    id: newId(),
    type: 'freehand',
    x: r6(origin.x),
    y: r6(origin.y),
    points: flat,
    stroke: defaultInk(background),
    strokeWidth: DEFAULT_STROKE_WIDTH_M,
  }
}

/** New text element; null for blank text. */
export function buildText(text: string, at: Point, background: string): TextElement | null {
  if (text.trim() === '') return null
  return {
    ...base,
    id: newId(),
    type: 'text',
    x: r6(at.x),
    y: r6(at.y),
    text: text.slice(0, 2000),
    fontSize: DEFAULT_TEXT_SIZE_M,
    color: defaultInk(background),
  }
}

export function buildImage(
  assetId: string,
  size: { width: number; height: number },
  centre: Point,
): ImageElement {
  return {
    ...base,
    id: newId(),
    type: 'image',
    assetId,
    x: r6(centre.x - size.width / 2),
    y: r6(centre.y - size.height / 2),
    width: size.width,
    height: size.height,
  }
}
