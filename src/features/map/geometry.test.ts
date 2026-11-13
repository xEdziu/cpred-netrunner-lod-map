import { describe, expect, it } from 'vitest'
import type { MapElement } from '@/model'
import {
  MAX_ZOOM,
  MIN_ZOOM,
  PX_PER_METER,
  elementBBox,
  fitView,
  resizeView,
  screenToWorld,
  snapToGrid,
  unionBBox,
  worldToScreen,
  zoomAt,
} from './geometry'

const base = { id: 'a', x: 0, y: 0, rotation: 0, locked: false, hiddenFromPlayers: false }
const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 6)

describe('transforms', () => {
  it('round-trips world and screen', () => {
    const view = { x: 120, y: -40, zoom: 1.7 }
    const p = screenToWorld(view, worldToScreen(view, { x: 3.5, y: -2 }))
    close(p.x, 3.5)
    close(p.y, -2)
  })
  it('uses PX_PER_METER * zoom', () => {
    expect(worldToScreen({ x: 10, y: 0, zoom: 2 }, { x: 1, y: 1 })).toEqual({
      x: 10 + PX_PER_METER * 2,
      y: PX_PER_METER * 2,
    })
  })
})

describe('zoomAt', () => {
  it('keeps the world point under the pointer fixed', () => {
    const view = { x: 50, y: 20, zoom: 1 }
    const pointer = { x: 300, y: 200 }
    const before = screenToWorld(view, pointer)
    const next = zoomAt(view, pointer, 1.5)
    const after = screenToWorld(next, pointer)
    close(after.x, before.x)
    close(after.y, before.y)
    close(next.zoom, 1.5)
  })
  it('clamps zoom', () => {
    expect(zoomAt({ x: 0, y: 0, zoom: 7 }, { x: 0, y: 0 }, 100).zoom).toBe(MAX_ZOOM)
    expect(zoomAt({ x: 0, y: 0, zoom: 0.2 }, { x: 0, y: 0 }, 0.01).zoom).toBe(MIN_ZOOM)
  })
  it('returns the same view at the limit', () => {
    const v = { x: 1, y: 2, zoom: MAX_ZOOM }
    expect(zoomAt(v, { x: 5, y: 5 }, 2)).toBe(v)
  })
})

describe('snapToGrid', () => {
  it('snaps to the nearest cell', () => {
    expect(snapToGrid(2.9, 2)).toBe(2)
    expect(snapToGrid(3.1, 2)).toBe(4)
    expect(snapToGrid(5, 0)).toBe(5)
  })
})

describe('elementBBox', () => {
  const style = { stroke: '#ffffff', fill: null, strokeWidth: 0.1 }
  it('rect without rotation', () => {
    const el: MapElement = { ...base, x: 1, y: 2, type: 'rect', width: 4, height: 2, ...style }
    expect(elementBBox(el)).toEqual({ minX: 1, minY: 2, maxX: 5, maxY: 4 })
  })
  it('rect rotated 90deg around its origin', () => {
    const el: MapElement = { ...base, rotation: 90, type: 'rect', width: 4, height: 2, ...style }
    const b = elementBBox(el)
    close(b.minX, -2)
    close(b.maxX, 0)
    close(b.minY, 0)
    close(b.maxY, 4)
  })
  it('ellipse rotated 90deg swaps radii', () => {
    const el: MapElement = { ...base, x: 5, y: 5, rotation: 90, type: 'ellipse', radiusX: 3, radiusY: 1, ...style }
    const b = elementBBox(el)
    close(b.maxX - b.minX, 2)
    close(b.maxY - b.minY, 6)
  })
  it('line and freehand use points relative to x,y', () => {
    const el: MapElement = { ...base, x: 10, y: 10, type: 'line', points: [0, 0, 4, 3], stroke: '#ffffff', strokeWidth: 0.1, dashed: false, closed: false, fill: null }
    expect(elementBBox(el)).toEqual({ minX: 10, minY: 10, maxX: 14, maxY: 13 })
    const fh: MapElement = { ...base, type: 'freehand', points: [-1, -1, 1, 2], stroke: '#ffffff', strokeWidth: 0.1 }
    expect(elementBBox(fh)).toEqual({ minX: -1, minY: -1, maxX: 1, maxY: 2 })
  })
  it('text and image have positive extents', () => {
    const t: MapElement = { ...base, type: 'text', text: 'Hello\nWorld!', fontSize: 1, color: '#ffffff' }
    const tb = elementBBox(t)
    expect(tb.maxX).toBeGreaterThan(tb.minX)
    close(tb.maxY - tb.minY, 2.4)
    const i: MapElement = { ...base, type: 'image', assetId: 'x', width: 3, height: 2 }
    expect(elementBBox(i)).toEqual({ minX: 0, minY: 0, maxX: 3, maxY: 2 })
  })
  it('area geometries', () => {
    const common = { ...base, type: 'area' as const, label: '', kind: 'zone' as const, color: '#ffffff', pattern: 'solid' as const }
    expect(elementBBox({ ...common, geometry: { shape: 'rect', width: 2, height: 3 } })).toEqual({ minX: 0, minY: 0, maxX: 2, maxY: 3 })
    expect(elementBBox({ ...common, x: 1, y: 1, geometry: { shape: 'circle', radius: 2 } })).toEqual({ minX: -1, minY: -1, maxX: 3, maxY: 3 })
    expect(elementBBox({ ...common, geometry: { shape: 'polygon', points: [0, 0, 4, 0, 4, 4] } })).toEqual({ minX: 0, minY: 0, maxX: 4, maxY: 4 })
  })
  it('token, device and accessPoint are centred', () => {
    const token: MapElement = { ...base, type: 'token', size: 1, vision: null, stance: 'standing', eyeHeightM: null, archetypeId: 'a', label: '', side: 'player', notes: '', hp: { current: 1, max: 1 }, reflexes: null, showHpToPlayers: false, color: null }
    const tb = elementBBox(token)
    close((tb.minX + tb.maxX) / 2, 0)
    const dev: MapElement = { ...base, type: 'device', kind: 'camera', label: '', nodeRef: null }
    expect(elementBBox(dev).maxX).toBeGreaterThan(0)
    const ap: MapElement = { ...base, type: 'accessPoint', label: '', rangeM: 6 }
    expect(elementBBox(ap)).toEqual({ minX: -6, minY: -6, maxX: 6, maxY: 6 })
  })
})

describe('fitView', () => {
  const viewport = { width: 800, height: 600 }
  it('empty map centres the origin at zoom 1', () => {
    expect(fitView(null, viewport)).toEqual({ x: 400, y: 300, zoom: 1 })
  })
  it('centres content and keeps it inside the viewport', () => {
    const v = fitView({ minX: 0, minY: 0, maxX: 100, maxY: 50 }, viewport, 50)
    const tl = worldToScreen(v, { x: 0, y: 0 })
    const br = worldToScreen(v, { x: 100, y: 50 })
    expect(tl.x).toBeGreaterThanOrEqual(50 - 1e-6)
    expect(br.x).toBeLessThanOrEqual(750 + 1e-6)
    close((tl.x + br.x) / 2, 400)
    close((tl.y + br.y) / 2, 300)
  })
  it('does not zoom in beyond 1 for tiny content', () => {
    expect(fitView({ minX: 0, minY: 0, maxX: 1, maxY: 1 }, viewport).zoom).toBe(1)
  })
})

describe('unionBBox', () => {
  it('returns null for nothing and merges boxes', () => {
    expect(unionBBox([])).toBeNull()
    expect(
      unionBBox([
        { minX: 0, minY: 0, maxX: 1, maxY: 1 },
        { minX: -1, minY: 2, maxX: 0, maxY: 3 },
      ]),
    ).toEqual({ minX: -1, minY: 0, maxX: 1, maxY: 3 })
  })
})

describe('resizeView', () => {
  it('keeps the world point at the centre fixed', () => {
    const view = { x: 30, y: -10, zoom: 1.5 }
    const a = { width: 800, height: 600 }
    const b = { width: 400, height: 900 }
    const before = screenToWorld(view, { x: 400, y: 300 })
    const after = screenToWorld(resizeView(view, a, b), { x: 200, y: 450 })
    close(after.x, before.x)
    close(after.y, before.y)
  })
})
