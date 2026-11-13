import type { FogRegion } from '@/model'
import type { BBox, Point } from '../map/geometry'

/** Pure polygon helpers of the fog (flat rings: [x0, y0, x1, y1, ...], world metres). */

export function ringToPoints(ring: readonly number[]): Point[] {
  const out: Point[] = []
  for (let i = 0; i + 1 < ring.length; i += 2) out.push({ x: ring[i], y: ring[i + 1] })
  return out
}

export function pointsToRing(points: readonly Point[]): number[] {
  const out: number[] = []
  for (const p of points) out.push(p.x, p.y)
  return out
}

/** Flat ring of an axis-aligned rectangle. */
export function rectRing(x: number, y: number, width: number, height: number): number[] {
  return [x, y, x + width, y, x + width, y + height, x, y + height]
}

export function ringBox(ring: readonly number[]): BBox {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (let i = 0; i + 1 < ring.length; i += 2) {
    if (ring[i] < minX) minX = ring[i]
    if (ring[i] > maxX) maxX = ring[i]
    if (ring[i + 1] < minY) minY = ring[i + 1]
    if (ring[i + 1] > maxY) maxY = ring[i + 1]
  }
  return { minX, minY, maxX, maxY }
}

/** Even-odd point-in-polygon test. */
export function pointInRing(x: number, y: number, ring: readonly number[]): boolean {
  let inside = false
  const n = ring.length / 2
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = ring[i * 2]
    const yi = ring[i * 2 + 1]
    const xj = ring[j * 2]
    const yj = ring[j * 2 + 1]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

function ccw(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
}

function segmentsCross(
  ax: number, ay: number, bx: number, by: number,
  cx: number, cy: number, dx: number, dy: number,
): boolean {
  const d1 = ccw(cx, cy, dx, dy, ax, ay)
  const d2 = ccw(cx, cy, dx, dy, bx, by)
  const d3 = ccw(ax, ay, bx, by, cx, cy)
  const d4 = ccw(ax, ay, bx, by, dx, dy)
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
}

const boxCorners = (b: BBox): [number, number][] => [
  [b.minX, b.minY],
  [b.maxX, b.minY],
  [b.maxX, b.maxY],
  [b.minX, b.maxY],
]

/** A polygon ring with its bounding box (cached for repeated tests). */
export interface Ring {
  pts: readonly number[]
  box: BBox
}

export const makeRing = (pts: readonly number[]): Ring => ({ pts, box: ringBox(pts) })

const boxesOverlap = (a: BBox, b: BBox): boolean =>
  a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY

/** Do the box and the polygon share any area (or touch)? */
export function boxIntersectsRing(box: BBox, ring: Ring): boolean {
  if (!boxesOverlap(box, ring.box)) return false
  const pts = ring.pts
  const n = pts.length / 2
  for (let i = 0; i < n; i++) {
    const x = pts[i * 2]
    const y = pts[i * 2 + 1]
    if (x >= box.minX && x <= box.maxX && y >= box.minY && y <= box.maxY) return true
  }
  const corners = boxCorners(box)
  for (const [x, y] of corners) if (pointInRing(x, y, pts)) return true
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const ax = pts[j * 2]
    const ay = pts[j * 2 + 1]
    const bx = pts[i * 2]
    const by = pts[i * 2 + 1]
    for (let k = 0; k < 4; k++) {
      const [cx, cy] = corners[k]
      const [dx, dy] = corners[(k + 1) % 4]
      if (segmentsCross(ax, ay, bx, by, cx, cy, dx, dy)) return true
    }
  }
  return false
}

/** Is the whole box inside the polygon (all corners in, no edge crossing it)? */
export function boxInsideRing(box: BBox, ring: Ring): boolean {
  if (box.minX < ring.box.minX || box.maxX > ring.box.maxX || box.minY < ring.box.minY || box.maxY > ring.box.maxY) {
    return false
  }
  const corners = boxCorners(box)
  if (!corners.every(([x, y]) => pointInRing(x, y, ring.pts))) return false
  const pts = ring.pts
  const n = pts.length / 2
  for (let i = 0, j = n - 1; i < n; j = i++) {
    for (let k = 0; k < 4; k++) {
      const [cx, cy] = corners[k]
      const [dx, dy] = corners[(k + 1) % 4]
      if (segmentsCross(pts[j * 2], pts[j * 2 + 1], pts[i * 2], pts[i * 2 + 1], cx, cy, dx, dy)) return false
    }
  }
  return true
}

/**
 * What the players can see: the union of `adds` minus every `hides` ring. Used to decide whether a
 * map element can be sent at all (a box test, not a boolean polygon operation).
 */
export interface VisibleRegion {
  adds: Ring[]
  hides: Ring[]
}

export function makeRegion(adds: readonly (readonly number[])[], hides: readonly (readonly number[])[]): VisibleRegion {
  return { adds: adds.map(makeRing), hides: hides.map(makeRing) }
}

export function boxVisible(region: VisibleRegion, box: BBox): boolean {
  if (!region.adds.some((r) => boxIntersectsRing(box, r))) return false
  return !region.hides.some((h) => boxInsideRing(box, h))
}

export interface FogRegionHit {
  id: string
  kind: 'reveal' | 'hide'
}

/** The drawn region under a world point: hidden areas win over revealed ones, later over earlier. */
export function fogRegionAt(
  fog: { reveals: readonly FogRegion[]; hides: readonly FogRegion[] },
  x: number,
  y: number,
): FogRegionHit | null {
  for (let i = fog.hides.length - 1; i >= 0; i--) {
    if (pointInRing(x, y, fog.hides[i].points)) return { id: fog.hides[i].id, kind: 'hide' }
  }
  for (let i = fog.reveals.length - 1; i >= 0; i--) {
    if (pointInRing(x, y, fog.reveals[i].points)) return { id: fog.reveals[i].id, kind: 'reveal' }
  }
  return null
}
