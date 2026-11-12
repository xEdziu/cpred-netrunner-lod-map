import { describe, expect, it } from 'vitest'
import {
  boxFromClick,
  boxFromDrag,
  buildEllipse,
  buildFreehand,
  buildLine,
  buildRect,
  buildText,
  closeThresholdM,
  dedupePoints,
  isNearFirstPoint,
  isTinyDrag,
  relativePoints,
  resolveBox,
  simplifyPoints,
  snapPoint,
} from './drawing'

const grid = { enabled: true, cellM: 2 }
const free = { enabled: false, cellM: 2 }
const opts = (extra = {}) => ({ grid, bypass: false, square: false, ...extra })

describe('simplifyPoints (Ramer-Douglas-Peucker)', () => {
  it('keeps short lists untouched', () => {
    expect(simplifyPoints([], 0.1)).toEqual([])
    expect(simplifyPoints([{ x: 0, y: 0 }], 0.1)).toEqual([{ x: 0, y: 0 }])
  })
  it('collapses collinear points to the two ends', () => {
    const pts = Array.from({ length: 11 }, (_, i) => ({ x: i, y: 0 }))
    expect(simplifyPoints(pts, 0.05)).toEqual([pts[0], pts[10]])
  })
  it('keeps a corner that exceeds the tolerance and drops noise below it', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 1, y: 0.01 },
      { x: 2, y: 0 },
      { x: 2, y: 1 },
      { x: 2, y: 2 },
    ]
    expect(simplifyPoints(pts, 0.05)).toEqual([pts[0], pts[2], pts[4]])
  })
  it('handles identical end points (closed stroke)', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 0 },
    ]
    expect(simplifyPoints(pts, 0.05)).toHaveLength(3)
  })
})

describe('boxFromDrag', () => {
  it('snaps both corners to the grid', () => {
    expect(boxFromDrag({ x: 0.3, y: 0.4 }, { x: 4.2, y: 5.7 }, opts())).toEqual({ x: 0, y: 0, width: 4, height: 6 })
  })
  it('normalises a drag towards the top-left', () => {
    expect(boxFromDrag({ x: 6, y: 6 }, { x: 2, y: 4 }, opts())).toEqual({ x: 2, y: 4, width: 4, height: 2 })
  })
  it('does not snap without the grid or with Alt', () => {
    const a = boxFromDrag({ x: 0.3, y: 0.4 }, { x: 4.2, y: 5.7 }, opts({ grid: free }))
    expect(a.x).toBeCloseTo(0.3)
    expect(a.width).toBeCloseTo(3.9)
    const b = boxFromDrag({ x: 0.3, y: 0.4 }, { x: 4.2, y: 5.7 }, opts({ bypass: true }))
    expect(b.height).toBeCloseTo(5.3)
  })
  it('Shift makes a square in the drag direction (longer side wins)', () => {
    expect(boxFromDrag({ x: 0, y: 0 }, { x: 4, y: 2 }, opts({ square: true }))).toEqual({ x: 0, y: 0, width: 4, height: 4 })
    expect(boxFromDrag({ x: 6, y: 6 }, { x: 4, y: 0 }, opts({ square: true }))).toEqual({ x: 0, y: 0, width: 6, height: 6 })
  })
  it('never returns a zero-sized axis', () => {
    const b = boxFromDrag({ x: 0, y: 0 }, { x: 6, y: 0.2 }, opts())
    expect(b.height).toBe(2)
  })
})

describe('click / tiny drag', () => {
  it('detects tiny drags (< 0.2 m)', () => {
    expect(isTinyDrag({ x: 0, y: 0 }, { x: 0.1, y: 0.1 })).toBe(true)
    expect(isTinyDrag({ x: 0, y: 0 }, { x: 0.2, y: 0 })).toBe(false)
  })
  it('creates a 2x2 m rect and an r=1 m ellipse centred on the (snapped) click', () => {
    expect(resolveBox('rect', { x: 5, y: 5 }, { x: 5.05, y: 5 }, opts())).toEqual({ x: 5, y: 5, width: 2, height: 2 })
    expect(boxFromClick({ x: 5, y: 5 }, 2, free, false)).toEqual({ x: 4, y: 4, width: 2, height: 2 })
    const ellipse = buildEllipse(resolveBox('ellipse', { x: 0, y: 0 }, { x: 0, y: 0 }, opts()), '#000000')
    expect([ellipse.x, ellipse.y, ellipse.radiusX, ellipse.radiusY]).toEqual([0, 0, 1, 1])
  })
  it('uses a real drag otherwise', () => {
    expect(resolveBox('rect', { x: 0, y: 0 }, { x: 4, y: 4 }, opts())).toEqual({ x: 0, y: 0, width: 4, height: 4 })
  })
})

describe('snapPoint', () => {
  it('snaps unless disabled or bypassed', () => {
    expect(snapPoint({ x: 2.9, y: 0.4 }, grid, false)).toEqual({ x: 2, y: 0 })
    expect(snapPoint({ x: 2.9, y: 0.4 }, grid, true)).toEqual({ x: 2.9, y: 0.4 })
    expect(snapPoint({ x: 2.9, y: 0.4 }, free, false)).toEqual({ x: 2.9, y: 0.4 })
  })
})

describe('polygon helpers', () => {
  const tri = [
    { x: 0, y: 0 },
    { x: 4, y: 0 },
    { x: 4, y: 4 },
  ]
  it('detects a click near the first point, but only with 3+ points', () => {
    expect(isNearFirstPoint(tri, { x: 0.3, y: 0.2 }, 0.4)).toBe(true)
    expect(isNearFirstPoint(tri, { x: 1, y: 1 }, 0.4)).toBe(false)
    expect(isNearFirstPoint(tri.slice(0, 2), { x: 0, y: 0 }, 0.4)).toBe(false)
  })
  it('scales the close radius with the view and caps it', () => {
    expect(closeThresholdM(32, false)).toBeCloseTo(14 / 32)
    expect(closeThresholdM(256, false)).toBeLessThan(closeThresholdM(32, false))
    expect(closeThresholdM(1, false)).toBe(0.6)
    expect(closeThresholdM(32, true)).toBeGreaterThan(closeThresholdM(32, false))
  })
  it('stores points relative to the first point', () => {
    const { origin, flat } = relativePoints([
      { x: 3, y: 4 },
      { x: 5, y: 4 },
      { x: 5, y: 7 },
    ])
    expect(origin).toEqual({ x: 3, y: 4 })
    expect(flat).toEqual([0, 0, 2, 0, 2, 3])
  })
  it('removes consecutive duplicates (double click)', () => {
    expect(dedupePoints([{ x: 1, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 2 }])).toHaveLength(2)
  })
  it('builds lines and polygons, rejecting too few points', () => {
    const line = buildLine(tri, false, '#000000')
    expect(line).toMatchObject({ x: 0, y: 0, closed: false, points: [0, 0, 4, 0, 4, 4] })
    expect(buildLine(tri, true, '#000000')?.closed).toBe(true)
    expect(buildLine([tri[0]], false, '#000000')).toBeNull()
    expect(buildLine([tri[0], tri[0]], false, '#000000')).toBeNull()
    expect(buildLine(tri.slice(0, 2), true, '#000000')).toBeNull()
  })
})

describe('element builders', () => {
  it('uses the contrasting ink, no fill and 0.1 m strokes', () => {
    const dark = buildRect({ x: 0, y: 0, width: 2, height: 2 }, '#0b0f14')
    const light = buildRect({ x: 0, y: 0, width: 2, height: 2 }, '#ffffff')
    expect(dark.fill).toBeNull()
    expect(dark.strokeWidth).toBe(0.1)
    expect(dark.stroke).not.toBe(light.stroke)
  })
  it('freehand simplifies and needs two points', () => {
    const raw = Array.from({ length: 50 }, (_, i) => ({ x: 1 + i * 0.1, y: 2 }))
    const fh = buildFreehand(raw, '#000000')
    expect(fh).toMatchObject({ x: 1, y: 2 })
    expect(fh?.points).toHaveLength(4)
    expect(buildFreehand([{ x: 0, y: 0 }], '#000000')).toBeNull()
  })
  it('text is 0.6 m and blank text creates nothing', () => {
    expect(buildText('  \n ', { x: 0, y: 0 }, '#000000')).toBeNull()
    expect(buildText('Hej', { x: 1, y: 2 }, '#000000')).toMatchObject({ text: 'Hej', fontSize: 0.6, x: 1, y: 2 })
  })
})
