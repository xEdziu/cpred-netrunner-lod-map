import { describe, expect, it } from 'vitest'
import { createLayer, createToken, tokenHeight, type Layer, type MapElement } from '@/model'
import type { Point } from '../geometry'
import {
  applyLivePatches,
  cachedSightRegions,
  lineOfSight,
  occluderSegments,
  sceneSight,
  segmentsKey,
  sightRegions,
  tokenObserver,
  visibilityPolygon,
  type Segment,
} from '.'

const base = { rotation: 0, locked: false, hiddenFromPlayers: false }

const rect = (id: string, x: number, y: number, w: number, h: number, extra: Partial<MapElement> = {}): MapElement =>
  ({ ...base, id, type: 'rect', x, y, width: w, height: h, stroke: '#fff', fill: null, strokeWidth: 0.1, occluder: { heightM: null }, ...extra }) as MapElement

const line = (id: string, x: number, y: number, points: number[], extra: Partial<MapElement> = {}): MapElement =>
  ({ ...base, id, type: 'line', x, y, points, stroke: '#fff', strokeWidth: 0.2, dashed: false, closed: false, fill: null, occluder: { heightM: null }, ...extra }) as MapElement

const group = (id: string, x: number, y: number, rotation: number, children: MapElement[]): MapElement =>
  ({ ...base, id, type: 'group', x, y, rotation, name: '', children }) as MapElement

const map = (elements: MapElement[], layerExtra: Partial<Layer> = {}) => ({
  grid: { metersPerCell: 2, visible: true, snap: true },
  background: '#000000',
  layers: [{ ...createLayer(), id: 'L', elements, ...layerExtra }],
})

const seg = (ax: number, ay: number, bx: number, by: number, heightM = Infinity): Segment => ({ ax, ay, bx, by, heightM })
const O: Point = { x: 0, y: 0 }

/** Shoelace area of a polygon. */
const area = (pts: Point[]): number => {
  let sum = 0
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % pts.length]
    sum += a.x * b.y - b.x * a.y
  }
  return Math.abs(sum) / 2
}

const inside = (pts: Point[], p: Point): boolean => {
  let c = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i]
    const b = pts[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c
  }
  return c
}

describe('tokenHeight', () => {
  it('maps the stances to eye heights', () => {
    expect(tokenHeight(createToken('player'))).toBe(1.7)
    expect(tokenHeight(createToken('player', { stance: 'crouching' }))).toBe(1)
    expect(tokenHeight(createToken('player', { stance: 'prone' }))).toBe(0.3)
    expect(tokenHeight(createToken('player', { stance: 'custom', eyeHeightM: 5 }))).toBe(5)
    expect(tokenHeight(createToken('player', { stance: 'custom', eyeHeightM: null }))).toBe(1.7)
  })
})

describe('occluderSegments', () => {
  it('ignores shapes without an occluder and gives a rect four edges', () => {
    const segs = occluderSegments(map([rect('a', 0, 0, 4, 2), rect('b', 9, 9, 1, 1, { occluder: null })]))
    expect(segs).toHaveLength(4)
    expect(segs.every((s) => s.heightM === Infinity)).toBe(true)
  })

  it('keeps finite heights', () => {
    const segs = occluderSegments(map([rect('a', 0, 0, 4, 2, { occluder: { heightM: 1 } })]))
    expect(segs.every((s) => s.heightM === 1)).toBe(true)
  })

  it('applies group and element rotation to a rect inside a rotated group', () => {
    // group rotated 90deg (clockwise) at (10, 0): child at local (2, 0) -> world (10, 2)
    const segs = occluderSegments(map([group('g', 10, 0, 90, [rect('a', 2, 0, 4, 1)])]))
    const corners = new Set(segs.map((s) => `${Math.round(s.ax)},${Math.round(s.ay)}`))
    expect(corners).toEqual(new Set(['10,2', '10,6', '9,6', '9,2']))
  })

  it('turns an ellipse into a 32-gon and an area circle likewise', () => {
    const ell = { ...base, id: 'e', type: 'ellipse', x: 0, y: 0, radiusX: 2, radiusY: 1, stroke: '#fff', fill: null, strokeWidth: 0.1, occluder: { heightM: null } } as MapElement
    expect(occluderSegments(map([ell]))).toHaveLength(32)
    const circle = { ...base, id: 'c', type: 'area', x: 0, y: 0, label: '', kind: 'cover', color: '#fff', pattern: 'solid', geometry: { shape: 'circle', radius: 2 }, occluder: { heightM: 1 } } as MapElement
    expect(occluderSegments(map([circle]))).toHaveLength(32)
  })

  it('closes a closed line and leaves an open one open; area polygons close', () => {
    const pts = [0, 0, 4, 0, 4, 4]
    expect(occluderSegments(map([line('l', 0, 0, pts, { closed: true })]))).toHaveLength(3)
    expect(occluderSegments(map([line('l', 0, 0, pts)]))).toHaveLength(2)
    const poly = { ...base, id: 'p', type: 'area', x: 0, y: 0, label: '', kind: 'zone', color: '#fff', pattern: 'solid', geometry: { shape: 'polygon', points: [0, 0, 4, 0, 4, 4, 0, 4, 2, 5, 1, 5] }, occluder: { heightM: null } } as MapElement
    expect(occluderSegments(map([poly]))).toHaveLength(6)
  })

  it('ignores hidden layers but not elements hidden from players', () => {
    expect(occluderSegments(map([rect('a', 0, 0, 2, 2)], { visible: false }))).toHaveLength(0)
    expect(occluderSegments(map([rect('a', 0, 0, 2, 2, { hiddenFromPlayers: true })]))).toHaveLength(4)
  })
})

describe('visibilityPolygon', () => {
  it('is a circle without walls', () => {
    const poly = visibilityPolygon(O, [], { rangeM: 10 })
    expect(poly.length).toBeGreaterThanOrEqual(64)
    expect(area(poly)).toBeGreaterThan(Math.PI * 100 * 0.99)
    expect(area(poly)).toBeLessThan(Math.PI * 100 * 1.001)
    for (const p of poly) expect(Math.hypot(p.x, p.y)).toBeCloseTo(10, 6)
  })

  it('is a wedge (with the origin) without walls', () => {
    const poly = visibilityPolygon(O, [], { rangeM: 10, startAngleDeg: -45, angleDeg: 90 })
    expect(poly[0]).toEqual(O)
    expect(area(poly)).toBeGreaterThan((Math.PI * 100) / 4 * 0.98)
    expect(area(poly)).toBeLessThan((Math.PI * 100) / 4 * 1.001)
    expect(inside(poly, { x: 5, y: 0 })).toBe(true)
    expect(inside(poly, { x: -5, y: 0 })).toBe(false)
    expect(inside(poly, { x: 0, y: 5 })).toBe(false)
  })

  it('casts a shadow behind a single wall', () => {
    const poly = visibilityPolygon(O, [seg(4, -2, 4, 2)], { rangeM: 20 })
    expect(inside(poly, { x: 2, y: 0 })).toBe(true)
    expect(inside(poly, { x: 8, y: 0 })).toBe(false) // behind the wall
    expect(inside(poly, { x: 8, y: 6 })).toBe(true) // beside the shadow
    expect(inside(poly, { x: -8, y: 0 })).toBe(true)
  })

  it('clips the wedge to the angle and stops it at the wall', () => {
    const poly = visibilityPolygon(O, [seg(4, -10, 4, 10)], { rangeM: 20, startAngleDeg: -30, angleDeg: 60 })
    for (const p of poly) expect(p.x).toBeLessThanOrEqual(4 + 1e-6)
    expect(inside(poly, { x: 2, y: 0 })).toBe(true)
    expect(inside(poly, { x: 2, y: 8 })).toBe(false) // outside the wedge
  })

  it('works when the origin sits exactly on a wall end', () => {
    const poly = visibilityPolygon(O, [seg(0, 0, 6, 0)], { rangeM: 10 })
    expect(poly.length).toBeGreaterThan(8)
    expect(poly.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true)
    expect(inside(poly, { x: 0, y: 5 })).toBe(true)
    expect(inside(poly, { x: -5, y: 0 })).toBe(true)
  })

  it('handles collinear and zero-length segments', () => {
    const poly = visibilityPolygon(O, [seg(2, 0, 6, 0), seg(3, 0, 5, 0), seg(1, 1, 1, 1)], { rangeM: 10 })
    expect(poly.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true)
    // looking along the wall line the view is not blocked by it
    expect(inside(poly, { x: 8, y: 0.001 })).toBe(true)
  })

  it('handles crossing walls (a plus sign)', () => {
    const poly = visibilityPolygon({ x: -5, y: -5 }, [seg(-3, 0, 3, 0), seg(0, -3, 0, 3)], { rangeM: 30 })
    expect(inside(poly, { x: -2, y: -2 })).toBe(true)
    expect(inside(poly, { x: 2, y: 2 })).toBe(false)
    expect(inside(poly, { x: 2, y: -8 })).toBe(true)
  })

  it('ignores walls out of range', () => {
    const poly = visibilityPolygon(O, [seg(50, -2, 50, 2)], { rangeM: 10 })
    expect(area(poly)).toBeGreaterThan(Math.PI * 100 * 0.99)
  })
})

describe('sightRegions', () => {
  const low = seg(4, -3, 4, 3, 1)

  it('has a cover zone behind a wall lower than the eyes', () => {
    const r = sightRegions({ point: O, eyeM: 1.7, rangeM: 20 }, [low])
    expect(r.partial).toBe(true)
    expect(inside(r.outer, { x: 8, y: 0 })).toBe(true)
    expect(inside(r.full, { x: 8, y: 0 })).toBe(false)
    expect(inside(r.full, { x: 2, y: 0 })).toBe(true)
    expect(area(r.outer)).toBeGreaterThan(area(r.full))
  })

  it('has no cover zone when the wall is as tall as the eyes', () => {
    const r = sightRegions({ point: O, eyeM: 1, rangeM: 20 }, [low])
    expect(r.partial).toBe(false)
    expect(inside(r.outer, { x: 8, y: 0 })).toBe(false)
    expect(r.full).toBe(r.outer)
  })

  it('prone sees less over the same wall than standing', () => {
    const standing = sightRegions({ point: O, eyeM: 1.7, rangeM: 20 }, [low])
    const prone = sightRegions({ point: O, eyeM: 0.3, rangeM: 20 }, [low])
    expect(area(prone.outer)).toBeLessThan(area(standing.outer))
    expect(prone.partial).toBe(false)
  })
})

describe('lineOfSight', () => {
  const A = { point: O, eyeM: 1.7 }
  const B = (x: number, heightM = 1.7) => ({ point: { x, y: 0 }, heightM })
  const wall = (x: number, h = Infinity) => seg(x, -5, x, 5, h)

  it('is clear without walls and ignores range', () => {
    expect(lineOfSight(A, B(500), []).result).toBe('clear')
  })

  it('is blocked by a full wall and reports where', () => {
    const r = lineOfSight(A, B(10), [wall(4)])
    expect(r.result).toBe('blocked')
    expect(r.blockedAt?.x).toBeCloseTo(4, 6)
    expect(r.blockedAt?.y).toBeCloseTo(0, 6)
  })

  it('is clear when the wall is not between the two', () => {
    expect(lineOfSight(A, B(10), [wall(12)]).result).toBe('clear')
    expect(lineOfSight(A, B(10), [seg(4, 2, 4, 5)]).result).toBe('clear')
  })

  it('a 1 m wall: standing sees standing, crouching target is in cover, prone is hidden', () => {
    const w = wall(6, 1)
    expect(lineOfSight(A, B(10, 1.7), [w]).result).toBe('clear')
    expect(lineOfSight(A, B(10, 1), [w]).result).toBe('cover')
    expect(lineOfSight(A, B(10, 0.3), [w]).result).toBe('blocked')
  })

  it('a prone observer behind a 1 m wall does not see over it, a crouching one sees the head only', () => {
    expect(lineOfSight({ point: O, eyeM: 0.3 }, B(10), [wall(2, 1)]).result).toBe('blocked')
    expect(lineOfSight({ point: O, eyeM: 1 }, B(10), [wall(2, 1)]).result).toBe('cover')
  })

  it('a drone above a wall sees over it', () => {
    expect(lineOfSight({ point: O, eyeM: 5 }, B(10, 1.7), [wall(3, 2)]).result).toBe('clear')
    expect(lineOfSight({ point: O, eyeM: 5 }, B(10, 1.7), [wall(3, Infinity)]).result).toBe('blocked')
  })

  it('reports cover when only the middle of the target is hidden', () => {
    // wall right next to a standing target: ray to the head passes over it, ray to the chest does not
    const r = lineOfSight({ point: O, eyeM: 1.7 }, B(10, 1.7), [wall(9.5, 1.4)])
    expect(r.result).toBe('cover')
    expect(r.blockedAt?.x).toBeCloseTo(9.5, 6)
  })
})

describe('scene sight', () => {
  const tokens = [createToken('player', { id: 'p', x: 0, y: 0, rotation: 90, vision: { angleDeg: 60, rangeM: 12 }, stance: 'prone' })]

  it('collects segments, tokens and the observer from the cone and stance', () => {
    const m = map([rect('w', 3, -2, 1, 4), tokens[0] as MapElement])
    const s = sceneSight(m)
    expect(s.segments).toHaveLength(4)
    expect(s.tokens).toHaveLength(1)
    const obs = tokenObserver(s.tokens[0], null)
    expect(obs).toMatchObject({ eyeM: 0.3, rangeM: 12, startAngleDeg: 60, angleDeg: 60 })
    expect(tokenObserver({ ...s.tokens[0], vision: null }, null)).toBeNull()
    expect(tokenObserver({ ...s.tokens[0], vision: null }, 60)).toMatchObject({ rangeM: 60, angleDeg: 360 })
  })

  it('applies live patches without touching the original map', () => {
    const m = map([rect('w', 0, 0, 2, 2)])
    const live = applyLivePatches(m, { w: { x: 5 } })
    expect(occluderSegments(live).some((s) => s.ax === 5)).toBe(true)
    expect(occluderSegments(m).some((s) => s.ax === 5)).toBe(false)
    expect(applyLivePatches(m, null)).toBe(m)
    expect(applyLivePatches(m, { nope: { x: 1 } })).toBe(m)
  })

  it('keys equal wall sets equally and memoises the regions', () => {
    const a = [seg(0, 0, 1, 1, 1)]
    const b = [seg(0, 0, 1, 1, 1)]
    expect(segmentsKey(a)).toBe(segmentsKey(b))
    expect(segmentsKey(a)).not.toBe(segmentsKey([seg(0, 0, 1, 2, 1)]))
    const obs = { point: O, eyeM: 1.7, rangeM: 10 }
    expect(cachedSightRegions(obs, a, segmentsKey(a))).toBe(cachedSightRegions(obs, b, segmentsKey(b)))
  })

  it('computes 10 observers among 300 walls in reasonable time', () => {
    const segs: Segment[] = []
    for (let i = 0; i < 300; i++) {
      const x = (i % 20) * 5
      const y = Math.floor(i / 20) * 5
      segs.push(seg(x, y, x + 3, y + 1, i % 3 === 0 ? 1 : Infinity))
    }
    const t0 = performance.now()
    for (let i = 0; i < 10; i++) sightRegions({ point: { x: 10 + i * 7, y: 20 }, eyeM: 1.7, rangeM: 40, startAngleDeg: 0, angleDeg: 120 }, segs)
    expect(performance.now() - t0).toBeLessThan(3000)
  })
})
