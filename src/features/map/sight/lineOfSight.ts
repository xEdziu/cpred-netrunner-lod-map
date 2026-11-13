import type { Point } from '../geometry'
import type { Segment } from './segments'

export type LosResult = 'clear' | 'cover' | 'blocked'

export interface LosReport {
  result: LosResult
  /** First blocking crossing on the way from A to B (null when clear). */
  blockedAt: Point | null
}

interface Crossing {
  t: number
  heightM: number
  at: Point
}

/**
 * Does A see B? Walks the straight line A -> B and compares, at every wall it crosses, the wall's
 * height with the height of the sight ray (from A's eyes down / up to the target). B is tested at
 * the top of its body (`heightM`) and at its middle: top blocked = 'blocked', top clear but the
 * middle blocked = 'cover' (partially visible), both clear = 'clear'. Range is ignored. Pure.
 */
export function lineOfSight(
  a: { point: Point; eyeM: number },
  b: { point: Point; heightM: number },
  segments: readonly Segment[],
): LosReport {
  const dx = b.point.x - a.point.x
  const dy = b.point.y - a.point.y
  const crossings: Crossing[] = []
  for (const s of segments) {
    const ex = s.bx - s.ax
    const ey = s.by - s.ay
    const denom = dx * ey - dy * ex
    if (Math.abs(denom) < 1e-12) continue
    const px = s.ax - a.point.x
    const py = s.ay - a.point.y
    const t = (px * ey - py * ex) / denom
    const u = (px * dy - py * dx) / denom
    if (t <= 1e-9 || t >= 1 - 1e-9 || u < -1e-9 || u > 1 + 1e-9) continue
    crossings.push({ t, heightM: s.heightM, at: { x: a.point.x + dx * t, y: a.point.y + dy * t } })
  }
  crossings.sort((p, q) => p.t - q.t)
  const firstBlock = (targetM: number): Crossing | undefined =>
    crossings.find((c) => c.heightM >= a.eyeM + (targetM - a.eyeM) * c.t)

  const top = firstBlock(b.heightM)
  if (top) return { result: 'blocked', blockedAt: top.at }
  const mid = firstBlock(b.heightM / 2)
  if (mid) return { result: 'cover', blockedAt: mid.at }
  return { result: 'clear', blockedAt: null }
}
