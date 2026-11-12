import { describe, expect, it } from 'vitest'
import { areaElementSchema } from '@/model'
import {
  AREA_PRESETS,
  buildAreaCircle,
  buildAreaPolygon,
  buildAreaRect,
  circleRadiusFromDrag,
  hatchLines,
  kindChangePatch,
} from './areas'

const grid = { enabled: true, cellM: 2 }

describe('area builders', () => {
  it('builds valid rect, circle and polygon areas with the kind preset', () => {
    const rect = buildAreaRect({ x: 2, y: 4, width: 6, height: 4 }, 'cover')
    expect(areaElementSchema.safeParse(rect).success).toBe(true)
    expect(rect).toMatchObject({ x: 2, y: 4, kind: 'cover', color: '#C9A227', pattern: 'hatched', label: 'Osłona' })
    const circle = buildAreaCircle({ x: 1, y: 1 }, 4, 'danger')
    expect(areaElementSchema.safeParse(circle).success).toBe(true)
    expect(circle).toMatchObject({ geometry: { shape: 'circle', radius: 4 }, color: '#CD2417' })
    const poly = buildAreaPolygon([{ x: 1, y: 1 }, { x: 5, y: 1 }, { x: 5, y: 4 }], 'zone')
    expect(poly && areaElementSchema.safeParse(poly).success).toBe(true)
    expect(poly).toMatchObject({ x: 1, y: 1, geometry: { shape: 'polygon', points: [0, 0, 4, 0, 4, 3] } })
  })
  it('needs three distinct points for a polygon', () => {
    expect(buildAreaPolygon([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 0 }], 'zone')).toBeNull()
  })
  it('keeps net blue out of the presets (range is a grey dashed outline)', () => {
    for (const p of Object.values(AREA_PRESETS)) expect(p.color.toLowerCase()).not.toBe('#7fb0dc')
    expect(AREA_PRESETS.range).toMatchObject({ color: '#9A9AA0', pattern: 'outline', dashed: true })
  })
})

describe('circle radius', () => {
  it('snaps to half cells, never below half a cell, and a click gives one cell', () => {
    expect(circleRadiusFromDrag({ x: 0, y: 0 }, { x: 2.4, y: 0 }, grid, false)).toBe(2)
    expect(circleRadiusFromDrag({ x: 0, y: 0 }, { x: 0.3, y: 0 }, grid, false)).toBe(1)
    expect(circleRadiusFromDrag({ x: 0, y: 0 }, { x: 0.05, y: 0 }, grid, false)).toBe(2)
    expect(circleRadiusFromDrag({ x: 0, y: 0 }, { x: 2.4, y: 0 }, grid, true)).toBe(2.4)
  })
})

describe('kind change', () => {
  it('follows the preset only while colour / pattern / label are untouched', () => {
    const fresh = buildAreaRect({ x: 0, y: 0, width: 2, height: 2 }, 'zone')
    expect(kindChangePatch(fresh, 'danger')).toEqual({
      kind: 'danger',
      color: '#CD2417',
      pattern: 'hatched',
      label: 'Zagrożenie',
    })
    const custom = { ...fresh, color: '#123456', label: 'Magazyn' }
    expect(kindChangePatch(custom, 'danger')).toEqual({ kind: 'danger', pattern: 'hatched' })
    const patterned = { ...fresh, pattern: 'solid' as const }
    expect(kindChangePatch(patterned, 'cover')).toMatchObject({ color: '#C9A227' })
    expect(kindChangePatch(patterned, 'cover')).not.toHaveProperty('pattern')
  })
})

describe('hatch geometry', () => {
  const box = { minX: 0, minY: 0, maxX: 4, maxY: 2 }
  const normal = { x: Math.sin(Math.PI / 4), y: Math.cos(Math.PI / 4) }
  const offset = (l: { x1: number; y1: number }) => l.x1 * normal.x + l.y1 * normal.y

  it('makes parallel 45 degree lines at the requested spacing', () => {
    const lines = hatchLines(box, 0.5, 45)
    expect(lines.length).toBeGreaterThan(8)
    for (const l of lines) {
      expect(Math.abs(l.x2 - l.x1)).toBeCloseTo(Math.abs(l.y2 - l.y1), 4)
      expect(l.y2 - l.y1).toBeLessThan(0) // bottom-left to top-right on screen
    }
    expect(Math.abs(offset(lines[1]) - offset(lines[0]))).toBeCloseTo(0.5, 4)
  })
  it('reaches every corner of the box', () => {
    const lines = hatchLines(box, 0.5, 45)
    const offsets = lines.map(offset)
    const corners = [
      [0, 0],
      [4, 0],
      [0, 2],
      [4, 2],
    ].map(([x, y]) => x * normal.x + y * normal.y)
    expect(Math.min(...offsets)).toBeLessThanOrEqual(Math.min(...corners) + 0.5)
    expect(Math.max(...offsets)).toBeGreaterThanOrEqual(Math.max(...corners) - 0.5)
  })
  it('caps the number of lines for huge areas and returns nothing for empty boxes', () => {
    expect(hatchLines({ minX: 0, minY: 0, maxX: 5000, maxY: 5000 }).length).toBeLessThanOrEqual(401)
    expect(hatchLines({ minX: 0, minY: 0, maxX: 0, maxY: 3 })).toEqual([])
  })
})
