import { IDENTITY_TRANSFORM, type CompoundElement, type MapElement, type Transform } from '@/model'
import { clipOperands, type MultiPolygon, type Polygon, type Ring } from './clip'

/** Chords used to approximate a circle / ellipse before clipping. */
export const ARC_SEGMENTS = 64

const rad = (deg: number): number => (deg * Math.PI) / 180

/** Why a shape cannot take part in a boolean operation, or null when it can. */
export function shapeIneligibleReason(el: MapElement): string | null {
  switch (el.type) {
    case 'rect':
    case 'ellipse':
    case 'area':
    case 'compound':
      return null
    case 'line':
      if (!el.closed) return 'Linia otwarta nie ma wnętrza'
      return null
    default:
      return 'Operacje logiczne działają tylko na kształtach'
  }
}

export const isBooleanShape = (el: MapElement): boolean => shapeIneligibleReason(el) === null

function mapPoints(ring: readonly [number, number][], t: Transform): Ring {
  const r = rad(t.rotation)
  const cos = Math.cos(r)
  const sin = Math.sin(r)
  return ring.map(([x, y]) => [t.x + x * cos - y * sin, t.y + x * sin + y * cos])
}

function flatToRing(flat: readonly number[]): [number, number][] {
  const out: [number, number][] = []
  for (let i = 0; i + 1 < flat.length; i += 2) out.push([flat[i], flat[i + 1]])
  return out
}

function ellipseRing(rx: number, ry: number): [number, number][] {
  const out: [number, number][] = []
  for (let i = 0; i < ARC_SEGMENTS; i++) {
    const a = (i / ARC_SEGMENTS) * Math.PI * 2
    out.push([Math.cos(a) * rx, Math.sin(a) * ry])
  }
  return out
}

const rectRing = (w: number, h: number): [number, number][] => [
  [0, 0],
  [w, 0],
  [w, h],
  [0, h],
]

function closeRing(ring: Ring): Ring {
  if (ring.length === 0) return ring
  const [fx, fy] = ring[0]
  const [lx, ly] = ring[ring.length - 1]
  return fx === lx && fy === ly ? ring : [...ring, [fx, fy]]
}

/** Ring in the element's own frame (not yet moved by x / y / rotation). */
function localPolygon(el: MapElement): Polygon[] {
  switch (el.type) {
    case 'rect':
      return [[rectRing(el.width, el.height)]]
    case 'ellipse':
      return [[ellipseRing(el.radiusX, el.radiusY)]]
    case 'line': {
      if (!el.closed || el.points.length < 6) return []
      return [[flatToRing(el.points), ...(el.holes ?? []).map(flatToRing)]]
    }
    case 'area': {
      const g = el.geometry
      if (g.shape === 'rect') return [[rectRing(g.width, g.height)]]
      if (g.shape === 'circle') return [[ellipseRing(g.radius, g.radius)]]
      return [[flatToRing(g.points)]]
    }
    case 'compound':
      return compoundGeometry(el)
    default:
      return []
  }
}

/**
 * Outline of a shape as a MultiPolygon in the frame the element lives in: the element's own
 * x / y / rotation is applied (and `frame` on top of it when given). Unsupported / open shapes
 * give an empty geometry.
 */
export function shapeToPolygon(el: MapElement, frame: Transform = IDENTITY_TRANSFORM): MultiPolygon {
  const own = localPolygon(el)
  const r = rad(frame.rotation)
  const cos = Math.cos(r)
  const sin = Math.sin(r)
  const abs: Transform = {
    x: frame.x + el.x * cos - el.y * sin,
    y: frame.y + el.x * sin + el.y * cos,
    rotation: frame.rotation + el.rotation,
  }
  return own.map((polygon) => polygon.map((ring) => closeRing(mapPoints(ring, abs))))
}

/** Everything about a shape that changes the outline (for the memo key). */
function geometryKey(el: MapElement): string {
  const base = `${el.type}@${el.x},${el.y},${el.rotation}`
  switch (el.type) {
    case 'rect':
      return `${base}:${el.width}x${el.height}`
    case 'ellipse':
      return `${base}:${el.radiusX}x${el.radiusY}`
    case 'line':
      return `${base}:${el.closed ? 'c' : 'o'}:${el.points.join(',')}|${(el.holes ?? []).map((h) => h.join(',')).join(';')}`
    case 'area': {
      const g = el.geometry
      return `${base}:${g.shape}:${g.shape === 'rect' ? `${g.width}x${g.height}` : g.shape === 'circle' ? g.radius : g.points.join(',')}`
    }
    case 'compound':
      return `${base}:${compoundKey(el)}`
    default:
      return base
  }
}

function compoundKey(c: CompoundElement): string {
  return `${c.op}[${c.children.map(geometryKey).join('/')}]`
}

const MEMO_LIMIT = 300
const memo = new Map<string, MultiPolygon>()

/**
 * Result of the compound's operation in the compound's own frame (origin at its x / y, unrotated).
 * Rings with holes, possibly several parts; an empty array when nothing is left. Memoised by a
 * structural key of the children, so unchanged compounds are free to redraw.
 */
export function compoundGeometry(compound: CompoundElement): MultiPolygon {
  const key = compoundKey(compound)
  const hit = memo.get(key)
  if (hit) return hit
  const operands = compound.children
    .filter((child) => isBooleanShape(child))
    .map((child) => shapeToPolygon(child))
    .filter((mp) => mp.length > 0)
  // a subtract whose first (bottom) child is not a usable shape leaves nothing
  const first = compound.children[0]
  const result =
    compound.op === 'subtract' && (!first || !isBooleanShape(first) || shapeToPolygon(first).length === 0)
      ? []
      : clipOperands(compound.op, operands)
  if (memo.size >= MEMO_LIMIT) memo.clear()
  memo.set(key, result)
  return result
}

/** Outer rings of a MultiPolygon without the closing duplicate point, as flat arrays. */
export function ringToFlat(ring: Ring): number[] {
  const last = ring.length - 1
  const closed = last > 0 && ring[0][0] === ring[last][0] && ring[0][1] === ring[last][1]
  const flat: number[] = []
  const n = closed ? last : ring.length
  for (let i = 0; i < n; i++) flat.push(ring[i][0], ring[i][1])
  return flat
}

/** Every ring (outer rings and holes) of a MultiPolygon moved by `abs` (compound frame -> world). */
export function worldRings(mp: MultiPolygon, abs: Transform): Ring[] {
  return mp.flatMap((polygon) => polygon.map((ring) => mapPoints(ring, abs)))
}

/** Even-odd point test over every ring of a MultiPolygon (holes carve, parts add). */
export function pointInMultiPolygon(mp: MultiPolygon, x: number, y: number): boolean {
  let inside = false
  for (const polygon of mp) {
    for (const ring of polygon) {
      const n = ring.length
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const [xi, yi] = ring[i]
        const [xj, yj] = ring[j]
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
      }
    }
  }
  return inside
}

export function multiPolygonBox(mp: MultiPolygon): { minX: number; minY: number; maxX: number; maxY: number } | null {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const polygon of mp) {
    const outer = polygon[0]
    if (!outer) continue
    for (const [x, y] of outer) {
      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x)
      maxY = Math.max(maxY, y)
    }
  }
  return minX === Infinity ? null : { minX, minY, maxX, maxY }
}
