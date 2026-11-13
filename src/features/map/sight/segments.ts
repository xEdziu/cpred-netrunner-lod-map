import { flattenElements, type MapElement, type Transform } from '@/model'
import type { Point } from '../geometry'
import { compoundGeometry } from '../boolean/compoundGeometry'

/** One wall piece in world metres. `heightM` is Infinity for full height (to the ceiling). */
export interface Segment {
  ax: number
  ay: number
  bx: number
  by: number
  heightM: number
}

type Layers = Parameters<typeof flattenElements>[0]
type OccluderElement = Extract<MapElement, { type: 'rect' | 'ellipse' | 'line' | 'area' | 'compound' }>

/** Edges of a circle / ellipse are approximated by this many chords. */
export const CURVE_SIDES = 32

/** Element types that can carry an `occluder`. */
export const OCCLUDER_TYPES = ['rect', 'ellipse', 'line', 'area', 'compound'] as const

export const canOcclude = (el: MapElement): el is OccluderElement =>
  el.type === 'rect' || el.type === 'ellipse' || el.type === 'line' || el.type === 'area' || el.type === 'compound'

const rad = (deg: number): number => (deg * Math.PI) / 180

/** Local point -> world, for a frame with the given absolute transform. */
function toWorld(abs: Transform): (x: number, y: number) => Point {
  const r = rad(abs.rotation)
  const cos = Math.cos(r)
  const sin = Math.sin(r)
  return (x, y) => ({ x: abs.x + x * cos - y * sin, y: abs.y + x * sin + y * cos })
}

function ring(points: readonly Point[], closed: boolean, heightM: number, out: Segment[]): void {
  const n = points.length
  const last = closed ? n : n - 1
  for (let i = 0; i < last; i++) {
    const a = points[i]
    const b = points[(i + 1) % n]
    if (a.x === b.x && a.y === b.y) continue
    out.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, heightM })
  }
}

function flatToPoints(flat: readonly number[], at: (x: number, y: number) => Point): Point[] {
  const out: Point[] = []
  for (let i = 0; i + 1 < flat.length; i += 2) out.push(at(flat[i], flat[i + 1]))
  return out
}

function ellipsePoints(rx: number, ry: number, at: (x: number, y: number) => Point, sides: number): Point[] {
  const out: Point[] = []
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2
    out.push(at(Math.cos(a) * rx, Math.sin(a) * ry))
  }
  return out
}

/**
 * Wall pieces of everything that blocks line of sight: rect / ellipse / line / area / compound elements with
 * an `occluder`, any group depth, absolute (rotated) coordinates. Only VISIBLE layers count;
 * elements hidden from players still block, they are physical. Pure.
 */
export function occluderSegments(source: Layers, opts: { sides?: number } = {}): Segment[] {
  const sides = opts.sides ?? CURVE_SIDES
  const out: Segment[] = []
  /** Compounds seen so far: their children never block on their own (only the combined result does). */
  const compounds = new Set<string>()
  for (const flat of flattenElements(source)) {
    const el = flat.el
    if (el.type === 'compound') compounds.add(el.id)
    if (flat.path.some((id) => compounds.has(id))) continue
    if (!flat.layer.visible || !canOcclude(el) || !el.occluder) continue
    const heightM = el.occluder.heightM ?? Infinity
    const at = toWorld(flat.abs)
    switch (el.type) {
      case 'rect':
        ring([at(0, 0), at(el.width, 0), at(el.width, el.height), at(0, el.height)], true, heightM, out)
        break
      case 'ellipse':
        ring(ellipsePoints(el.radiusX, el.radiusY, at, sides), true, heightM, out)
        break
      case 'line':
        ring(flatToPoints(el.points, at), el.closed, heightM, out)
        for (const hole of el.closed ? (el.holes ?? []) : []) ring(flatToPoints(hole, at), true, heightM, out)
        break
      case 'compound':
        // every ring of the result, holes included; the result is already a polygon (no curve sides)
        for (const polygon of compoundGeometry(el)) {
          for (const r of polygon) {
            ring(r.slice(0, -1).map(([x, y]) => at(x, y)), true, heightM, out)
          }
        }
        break
      case 'area': {
        const g = el.geometry
        if (g.shape === 'rect') ring([at(0, 0), at(g.width, 0), at(g.width, g.height), at(0, g.height)], true, heightM, out)
        else if (g.shape === 'circle') ring(ellipsePoints(g.radius, g.radius, at, sides), true, heightM, out)
        else ring(flatToPoints(g.points, at), true, heightM, out)
        break
      }
    }
  }
  return out
}

/** Shortest distance from `p` to the segment. */
export function segmentDistance(p: Point, s: Segment): number {
  const dx = s.bx - s.ax
  const dy = s.by - s.ay
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - s.ax) * dx + (p.y - s.ay) * dy) / len2))
  return Math.hypot(p.x - (s.ax + t * dx), p.y - (s.ay + t * dy))
}
