import type { Point } from '../geometry'
import { segmentDistance, type Segment } from './segments'

const TWO_PI = Math.PI * 2
const EPS = 1e-5
/** Rays along the range arc: one every 4 degrees (90 around a full circle). */
const ARC_STEP = (4 * Math.PI) / 180
const HIT_MIN = 1e-9

export interface VisibilityOptions {
  rangeM: number
  /** Direction of the first edge of the wedge (degrees, clockwise, 0 = +x). Default 0. */
  startAngleDeg?: number
  /** Width of the wedge; 360 / absent = all around. */
  angleDeg?: number
}

const norm = (a: number): number => ((a % TWO_PI) + TWO_PI) % TWO_PI

/**
 * The area visible from `origin` through gaps between `segments`, limited to `rangeM` and
 * optionally to a wedge. Angular sweep: a ray to every segment end (+/- a hair), every crossing
 * of a segment with the range circle, the wedge edges and a fine arc; each ray stops at the
 * nearest segment or at the range. Returns a closed polygon (the origin is its first point for a
 * wedge, absent for a full circle). Pure.
 */
export function visibilityPolygon(origin: Point, segments: readonly Segment[], opts: VisibilityOptions): Point[] {
  const range = opts.rangeM
  const fullCircle = opts.angleDeg === undefined || opts.angleDeg >= 360 - 1e-9
  const span = fullCircle ? TWO_PI : (Math.max(0, opts.angleDeg ?? 360) * Math.PI) / 180
  const start = norm(((opts.startAngleDeg ?? 0) * Math.PI) / 180)

  // only walls that can matter inside the range
  const near = segments.filter((s) => segmentDistance(origin, s) < range)

  const rels: number[] = []
  /** Relative angle of an absolute angle inside the wedge (clamped near its edges), or null. */
  const place = (theta: number): number | null => {
    const d = norm(theta - start)
    if (fullCircle) return d
    if (d <= span) return d
    if (TWO_PI - d <= EPS * 2) return 0
    if (d - span <= EPS * 2) return span
    return null
  }
  const addAround = (theta: number): void => {
    for (const t of [theta - EPS, theta + EPS]) {
      const rel = place(t)
      if (rel !== null) rels.push(rel)
    }
  }

  rels.push(0)
  if (!fullCircle) rels.push(span)
  for (let a = ARC_STEP; a < span; a += ARC_STEP) rels.push(a)

  const r2 = range * range
  for (const s of near) {
    for (const [x, y] of [
      [s.ax, s.ay],
      [s.bx, s.by],
    ]) {
      const dx = x - origin.x
      const dy = y - origin.y
      if (dx * dx + dy * dy <= r2) addAround(Math.atan2(dy, dx))
    }
    // where the wall crosses the range circle the boundary switches between wall and arc
    const dx = s.bx - s.ax
    const dy = s.by - s.ay
    const fx = s.ax - origin.x
    const fy = s.ay - origin.y
    const a = dx * dx + dy * dy
    if (a === 0) continue
    const b = 2 * (fx * dx + fy * dy)
    const c = fx * fx + fy * fy - r2
    const disc = b * b - 4 * a * c
    if (disc <= 0) continue
    const root = Math.sqrt(disc)
    for (const u of [(-b - root) / (2 * a), (-b + root) / (2 * a)]) {
      if (u <= 0 || u >= 1) continue
      addAround(Math.atan2(fy + u * dy, fx + u * dx))
    }
  }

  rels.sort((p, q) => p - q)
  const pts: Point[] = []
  let prev = -Infinity
  for (const rel of rels) {
    if (rel - prev < 1e-9) continue
    prev = rel
    const theta = start + rel
    const dirX = Math.cos(theta)
    const dirY = Math.sin(theta)
    let dist = range
    for (const s of near) {
      // ray origin + t*dir  vs  segment a + u*(b - a)
      const ex = s.bx - s.ax
      const ey = s.by - s.ay
      const denom = dirX * ey - dirY * ex
      if (Math.abs(denom) < 1e-12) continue
      const px = s.ax - origin.x
      const py = s.ay - origin.y
      const t = (px * ey - py * ex) / denom
      if (t <= HIT_MIN || t >= dist) continue
      const u = (px * dirY - py * dirX) / denom
      if (u < -1e-9 || u > 1 + 1e-9) continue
      dist = t
    }
    pts.push({ x: origin.x + dirX * dist, y: origin.y + dirY * dist })
  }
  return fullCircle ? pts : [{ x: origin.x, y: origin.y }, ...pts]
}

export interface Observer extends VisibilityOptions {
  point: Point
  /** Height of the observer's eyes in metres. */
  eyeM: number
}

export interface SightRegions {
  /** Where nothing blocks (every wall, however low, shadows). Solid area. */
  full: Point[]
  /** Where only walls at least as tall as the eyes block: `outer` minus `full` is the cover zone. */
  outer: Point[]
  /** Some wall below eye height lies within range, so `outer` differs from `full`. */
  partial: boolean
}

/** The two nested visibility polygons of an observer: see {@link SightRegions}. */
export function sightRegions(observer: Observer, segments: readonly Segment[]): SightRegions {
  const { point, eyeM, ...opts } = observer
  const blocking = segments.filter((s) => s.heightM >= eyeM)
  const outer = visibilityPolygon(point, blocking, opts)
  const partial =
    blocking.length < segments.length &&
    segments.some((s) => s.heightM < eyeM && segmentDistance(point, s) < opts.rangeM)
  if (!partial) return { full: outer, outer, partial: false }
  return { full: visibilityPolygon(point, segments, opts), outer, partial: true }
}
