import { describe, expect, it } from 'vitest'
import { boxInsideRing, boxIntersectsRing, boxVisible, fogRegionAt, makeRegion, makeRing, pointInRing, rectRing } from './fogGeometry'

const box = (minX: number, minY: number, maxX: number, maxY: number) => ({ minX, minY, maxX, maxY })
const square = makeRing(rectRing(0, 0, 10, 10))
const triangle = [0, 0, 10, 0, 0, 10]

describe('fog geometry', () => {
  it('tests points against polygons', () => {
    expect(pointInRing(5, 5, rectRing(0, 0, 10, 10))).toBe(true)
    expect(pointInRing(11, 5, rectRing(0, 0, 10, 10))).toBe(false)
    expect(pointInRing(2, 2, triangle)).toBe(true)
    expect(pointInRing(8, 8, triangle)).toBe(false)
  })

  it('finds boxes that overlap a polygon in every configuration', () => {
    expect(boxIntersectsRing(box(4, 4, 6, 6), square)).toBe(true) // box inside
    expect(boxIntersectsRing(box(-5, -5, 20, 20), square)).toBe(true) // polygon inside the box
    expect(boxIntersectsRing(box(8, 8, 14, 14), square)).toBe(true) // corner overlap
    expect(boxIntersectsRing(box(-2, 4, 12, 6), square)).toBe(true) // crossing without a vertex inside
    expect(boxIntersectsRing(box(11, 11, 14, 14), square)).toBe(false)
    expect(boxIntersectsRing(box(6, 6, 9, 9), makeRing(triangle))).toBe(false) // inside the bounding box only
  })

  it('knows when a box lies completely inside a polygon', () => {
    expect(boxInsideRing(box(2, 2, 8, 8), square)).toBe(true)
    expect(boxInsideRing(box(2, 2, 12, 8), square)).toBe(false)
    expect(boxInsideRing(box(1, 1, 9, 9), makeRing(triangle))).toBe(false)
  })

  it('a box is visible when it touches an added area and is not swallowed by a hidden one', () => {
    const region = makeRegion([rectRing(0, 0, 10, 10)], [rectRing(4, 4, 4, 4)])
    expect(boxVisible(region, box(1, 1, 2, 2))).toBe(true)
    expect(boxVisible(region, box(5, 5, 6, 6))).toBe(false)
    expect(boxVisible(region, box(3, 3, 6, 6))).toBe(true) // only partly hidden
    expect(boxVisible(region, box(20, 20, 22, 22))).toBe(false)
  })

  it('picks the region under a point, hidden before revealed, later before earlier', () => {
    const fog = {
      reveals: [{ id: 'r1', points: rectRing(0, 0, 10, 10) }, { id: 'r2', points: rectRing(0, 0, 10, 10) }],
      hides: [{ id: 'h1', points: rectRing(4, 4, 2, 2) }],
    }
    expect(fogRegionAt(fog, 5, 5)).toEqual({ id: 'h1', kind: 'hide' })
    expect(fogRegionAt(fog, 1, 1)).toEqual({ id: 'r2', kind: 'reveal' })
    expect(fogRegionAt(fog, 50, 50)).toBeNull()
  })
})
