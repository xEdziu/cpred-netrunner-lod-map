import { IDENTITY_TRANSFORM, toAbsolute, type MapElement, type Transform } from '@/model'
import { compoundGeometry, worldRings } from './boolean/compoundGeometry'

/** Base scale: pixels per metre at zoom 1. */
export const PX_PER_METER = 32
export const MIN_ZOOM = 0.1
export const MAX_ZOOM = 8

/** Stage position in pixels plus a zoom multiplier on top of PX_PER_METER. */
export interface View {
  x: number
  y: number
  zoom: number
}

export interface Point {
  x: number
  y: number
}

export interface Size {
  width: number
  height: number
}

/** Axis-aligned box in world units (metres). */
export interface BBox {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

/** Placeholder sizes (metres) shared by renderers and bounding boxes. */
export const DEVICE_SIZE = 1
export const ACCESS_POINT_RADIUS = 0.3
/** Konva Text line height multiplier used by the text renderer. */
export const TEXT_LINE_HEIGHT = 1.2
/** Text nodes are drawn at this multiple of the font size under a 1/TEXT_SUPER scale. */
export const TEXT_SUPER = 100
const TEXT_CHAR_WIDTH = 0.55

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
}

export function viewScale(view: View): number {
  return PX_PER_METER * view.zoom
}

export function worldToScreen(view: View, world: Point): Point {
  const s = viewScale(view)
  return { x: world.x * s + view.x, y: world.y * s + view.y }
}

export function screenToWorld(view: View, screen: Point): Point {
  const s = viewScale(view)
  return { x: (screen.x - view.x) / s, y: (screen.y - view.y) / s }
}

/** Zooms by `factor` keeping the world point under `pointer` (px) fixed. */
export function zoomAt(view: View, pointer: Point, factor: number): View {
  const zoom = clampZoom(view.zoom * factor)
  if (zoom === view.zoom) return view
  const ratio = zoom / view.zoom
  return {
    zoom,
    x: pointer.x - (pointer.x - view.x) * ratio,
    y: pointer.y - (pointer.y - view.y) * ratio,
  }
}

export function snapToGrid(value: number, cellM: number): number {
  if (!(cellM > 0)) return value
  return Math.round(value / cellM) * cellM
}

// ---------------------------------------------------------------- bounding boxes

/** Box of local points rotated (degrees, clockwise as in Konva) about the origin, then translated. */
function boxOfPoints(ox: number, oy: number, rotationDeg: number, local: readonly Point[]): BBox {
  const rad = (rotationDeg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of local) {
    const x = ox + p.x * cos - p.y * sin
    const y = oy + p.x * sin + p.y * cos
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  return { minX, minY, maxX, maxY }
}

function rectBox(el: MapElement, x0: number, y0: number, w: number, h: number): BBox {
  return boxOfPoints(el.x, el.y, el.rotation, [
    { x: x0, y: y0 },
    { x: x0 + w, y: y0 },
    { x: x0 + w, y: y0 + h },
    { x: x0, y: y0 + h },
  ])
}

function ellipseBox(el: MapElement, rx: number, ry: number): BBox {
  const rad = (el.rotation * Math.PI) / 180
  const hx = Math.hypot(rx * Math.cos(rad), ry * Math.sin(rad))
  const hy = Math.hypot(rx * Math.sin(rad), ry * Math.cos(rad))
  return { minX: el.x - hx, minY: el.y - hy, maxX: el.x + hx, maxY: el.y + hy }
}

function pointsBox(el: MapElement, points: readonly number[]): BBox {
  const local: Point[] = []
  for (let i = 0; i + 1 < points.length; i += 2) local.push({ x: points[i], y: points[i + 1] })
  return boxOfPoints(el.x, el.y, el.rotation, local)
}

/** Rough text extent (metres) used for fit/selection before a real measure is available. */
export function estimateTextSize(text: string, fontSize: number): Size {
  const lines = text.split('\n')
  const longest = lines.reduce((m, l) => Math.max(m, l.length), 0)
  return {
    width: Math.max(longest, 1) * fontSize * TEXT_CHAR_WIDTH,
    height: lines.length * fontSize * TEXT_LINE_HEIGHT,
  }
}

/**
 * Axis-aligned bounding box (world metres) of an element, including rotation.
 * `parent` is the absolute transform of the group frame the element lives in (identity at layer
 * level); a group's box is the union of its descendants, a compound's box is its result outline.
 */
export function elementBBox(el: MapElement, parent: Transform = IDENTITY_TRANSFORM): BBox {
  if (parent !== IDENTITY_TRANSFORM) {
    const abs = toAbsolute(parent, el)
    return elementBBox({ ...el, x: abs.x, y: abs.y, rotation: abs.rotation } as MapElement)
  }
  switch (el.type) {
    case 'group': {
      const own = toAbsolute(IDENTITY_TRANSFORM, el)
      const box = unionBBox(el.children.map((child) => elementBBox(child, own)))
      return box ?? { minX: el.x, minY: el.y, maxX: el.x, maxY: el.y }
    }
    case 'compound': {
      const own = toAbsolute(IDENTITY_TRANSFORM, el)
      const pts: Point[] = []
      for (const polygon of compoundGeometry(el)) {
        for (const [x, y] of worldRings([polygon.slice(0, 1)], own)[0] ?? []) pts.push({ x, y })
      }
      const result = pts.length > 0 ? boxOfPoints(0, 0, 0, pts) : null
      const box = result ?? unionBBox(el.children.map((child) => elementBBox(child, own)))
      return box ?? { minX: el.x, minY: el.y, maxX: el.x, maxY: el.y }
    }
    case 'rect':
    case 'image':
      return rectBox(el, 0, 0, el.width, el.height)
    case 'ellipse':
      return ellipseBox(el, el.radiusX, el.radiusY)
    case 'line':
    case 'freehand':
      return pointsBox(el, el.points)
    case 'text': {
      const size = estimateTextSize(el.text, el.fontSize)
      return rectBox(el, 0, 0, size.width, size.height)
    }
    case 'token':
      return ellipseBox(el, el.size / 2, el.size / 2)
    case 'area': {
      const g = el.geometry
      if (g.shape === 'rect') return rectBox(el, 0, 0, g.width, g.height)
      if (g.shape === 'circle') return ellipseBox(el, g.radius, g.radius)
      return pointsBox(el, g.points)
    }
    case 'device':
      return rectBox(el, -DEVICE_SIZE / 2, -DEVICE_SIZE / 2, DEVICE_SIZE, DEVICE_SIZE)
    case 'accessPoint':
      return ellipseBox(el, el.rangeM, el.rangeM)
  }
}

/** Box of an element being edited from the inside: a compound also covers its children (they may stick out of the result). */
export function editBBox(el: MapElement, parent: Transform = IDENTITY_TRANSFORM): BBox {
  const box = elementBBox(el, parent)
  if (el.type !== 'compound') return box
  const own = toAbsolute(parent, el)
  return unionBBox([box, ...el.children.map((child) => elementBBox(child, own))]) ?? box
}

export function unionBBox(boxes: readonly BBox[]): BBox | null {
  if (boxes.length === 0) return null
  return boxes.reduce((a, b) => ({
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
  }))
}

export function intersects(a: BBox, b: BBox): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY
}

/** Visible world rectangle for a viewport of the given pixel size. */
export function visibleWorldBox(view: View, viewport: Size): BBox {
  const a = screenToWorld(view, { x: 0, y: 0 })
  const b = screenToWorld(view, { x: viewport.width, y: viewport.height })
  return { minX: a.x, minY: a.y, maxX: b.x, maxY: b.y }
}

/**
 * View that fits `bbox` into the viewport with `padding` px around it.
 * Empty map (null) centres the origin at zoom 1. Zoom is capped at 1 so tiny content is not blown up.
 */
export function fitView(bbox: BBox | null, viewport: Size, padding = 48): View {
  if (!bbox) return { x: viewport.width / 2, y: viewport.height / 2, zoom: 1 }
  const w = Math.max(bbox.maxX - bbox.minX, 0.01)
  const h = Math.max(bbox.maxY - bbox.minY, 0.01)
  const availW = Math.max(viewport.width - padding * 2, 1)
  const availH = Math.max(viewport.height - padding * 2, 1)
  const zoom = clampZoom(Math.min(1, availW / (w * PX_PER_METER), availH / (h * PX_PER_METER)))
  const s = PX_PER_METER * zoom
  const cx = (bbox.minX + bbox.maxX) / 2
  const cy = (bbox.minY + bbox.maxY) / 2
  return { zoom, x: viewport.width / 2 - cx * s, y: viewport.height / 2 - cy * s }
}

/** Keeps the world point at the viewport centre fixed when the viewport changes size. */
export function resizeView(view: View, oldSize: Size, newSize: Size): View {
  return {
    ...view,
    x: view.x + (newSize.width - oldSize.width) / 2,
    y: view.y + (newSize.height - oldSize.height) / 2,
  }
}
