import { describe, expect, it } from 'vitest'
import type { MapElement } from '@/model'
import {
  baseNodeScale,
  bakeTransform,
  exceedsDragThreshold,
  isSnapBypass,
  isTransformable,
  nudgeDelta,
  rotationSnapAngles,
  snapDragDelta,
  transformerConfig,
} from './interaction'

const base = { rotation: 0, locked: false, hiddenFromPlayers: false }
const rect = { ...base, id: 'r', type: 'rect', x: 1, y: 2, width: 4, height: 2, stroke: '#ffffff', fill: null, strokeWidth: 0.1 } as MapElement
const ellipse = { ...base, id: 'e', type: 'ellipse', x: 5, y: 5, radiusX: 2, radiusY: 1, stroke: '#ffffff', fill: null, strokeWidth: 0.1 } as MapElement
const line = { ...base, id: 'l', type: 'line', x: 0, y: 0, points: [0, 0, 2, 1], stroke: '#ffffff', strokeWidth: 0.1, dashed: false, closed: false, fill: null } as MapElement
const text = { ...base, id: 't', type: 'text', x: 0, y: 0, text: 'Hi', fontSize: 0.5, color: '#ffffff' } as MapElement
const token = { ...base, id: 'k', type: 'token', size: 1, vision: null, x: 3, y: 3, archetypeId: 'mook', label: '', side: 'enemy', notes: '', hp: { current: 1, max: 1 }, reflexes: null, showHpToPlayers: false, color: null } as MapElement
const device = { ...base, id: 'd', type: 'device', x: 0, y: 0, kind: 'camera', label: '', nodeRef: null } as MapElement
const t = (o: Partial<{ x: number; y: number; rotation: number; scaleX: number; scaleY: number }> = {}) => ({
  x: 1,
  y: 2,
  rotation: 0,
  scaleX: 1,
  scaleY: 1,
  ...o,
})

describe('drag helpers', () => {
  it('uses a pixel threshold', () => {
    expect(exceedsDragThreshold({ x: 0, y: 0 }, { x: 2, y: 2 })).toBe(false)
    expect(exceedsDragThreshold({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(true)
  })
  it('snaps the grabbed element to the grid and keeps others relative', () => {
    // anchor 1,1 + raw 1.3,2.6 = 2.3,3.6 -> grid 2,4 -> delta 1,3
    const d = snapDragDelta({ x: 1, y: 1 }, { x: 1.3, y: 2.6 }, { enabled: true, cellM: 2 }, false)
    expect(d.x).toBeCloseTo(1)
    expect(d.y).toBeCloseTo(3)
  })
  it('returns the raw delta without snapping or with Alt', () => {
    const raw = { x: 1.3, y: 2.6 }
    expect(snapDragDelta({ x: 1, y: 1 }, raw, { enabled: false, cellM: 2 }, false)).toEqual(raw)
    expect(snapDragDelta({ x: 1, y: 1 }, raw, { enabled: true, cellM: 2 }, true)).toEqual(raw)
    expect(snapDragDelta({ x: 1, y: 1 }, raw, { enabled: true, cellM: 0 }, false)).toEqual(raw)
  })
  it('places freely while Ctrl, Cmd or Alt is held', () => {
    const keys = { altKey: false, ctrlKey: false, metaKey: false }
    expect(isSnapBypass(keys)).toBe(false)
    expect(isSnapBypass({ ...keys, ctrlKey: true })).toBe(true)
    expect(isSnapBypass({ ...keys, metaKey: true })).toBe(true)
    expect(isSnapBypass({ ...keys, altKey: true })).toBe(true)
  })
  it('nudges by 0.5 m or one cell with Shift', () => {
    expect(nudgeDelta('ArrowLeft', false, 2)).toEqual({ x: -0.5, y: 0 })
    expect(nudgeDelta('ArrowDown', true, 2)).toEqual({ x: 0, y: 2 })
    expect(nudgeDelta('ArrowUp', false, 2)).toEqual({ x: 0, y: -0.5 })
    expect(nudgeDelta('ArrowRight', true, 1.5)).toEqual({ x: 1.5, y: 0 })
  })
  it('lists 15 degree rotation snaps', () => {
    const snaps = rotationSnapAngles()
    expect(snaps).toHaveLength(24)
    expect(snaps.slice(0, 3)).toEqual([0, 15, 30])
    expect(snaps.at(-1)).toBe(345)
  })
})

describe('transformer config', () => {
  it('only sized shapes get a Transformer', () => {
    expect(isTransformable('rect')).toBe(true)
    expect(isTransformable('text')).toBe(true)
    expect(isTransformable('token')).toBe(true)
    expect(isTransformable('device')).toBe(false)
    expect(isTransformable('accessPoint')).toBe(false)
  })
  it('keeps the ratio (corners only) for text', () => {
    expect(transformerConfig([rect]).keepRatio).toBe(false)
    expect(transformerConfig([rect]).enabledAnchors).toHaveLength(8)
    const c = transformerConfig([rect, text])
    expect(c.keepRatio).toBe(true)
    expect(c.enabledAnchors).toHaveLength(4)
  })
})

describe('bakeTransform', () => {
  it('bakes scale into rect size and keeps the pose', () => {
    expect(bakeTransform(rect, t({ x: 3, y: 4, rotation: 90, scaleX: 1.5, scaleY: 0.5 }))).toEqual({
      x: 3,
      y: 4,
      rotation: 90,
      width: 6,
      height: 1,
    })
  })
  it('bakes into ellipse radii and never produces non-positive sizes', () => {
    expect(bakeTransform(ellipse, t({ scaleX: 2, scaleY: 3 }))).toMatchObject({ radiusX: 4, radiusY: 3 })
    const tiny = bakeTransform(rect, t({ scaleX: 0.0001, scaleY: -2 })) as { width: number; height: number }
    expect(tiny.width).toBeGreaterThan(0)
    expect(tiny.height).toBe(4) // flips are baked as magnitude
  })
  it('scales line points', () => {
    expect(bakeTransform(line, t({ scaleX: 2, scaleY: 3 }))).toMatchObject({ points: [0, 0, 4, 3] })
  })
  it('scales text font size relative to the resting node scale', () => {
    expect(baseNodeScale('text')).toBe(0.01)
    expect(baseNodeScale('rect')).toBe(1)
    expect(bakeTransform(text, t({ scaleX: 0.02, scaleY: 0.02 }), 0.01)).toMatchObject({ fontSize: 1 })
  })
  it('bakes area geometry', () => {
    const area = { ...base, id: 'a', type: 'area', x: 0, y: 0, label: '', kind: 'zone', color: '#ff0000', pattern: 'solid', geometry: { shape: 'circle', radius: 2 } } as MapElement
    expect(bakeTransform(area, t({ scaleX: 2, scaleY: 2 }))).toMatchObject({ geometry: { shape: 'circle', radius: 4 } })
    const poly = { ...area, geometry: { shape: 'polygon', points: [0, 0, 1, 0, 1, 1] } } as MapElement
    expect(bakeTransform(poly, t({ scaleX: 2, scaleY: 3 }))).toMatchObject({ geometry: { points: [0, 0, 2, 0, 2, 3] } })
  })
  it('normalises rotation and leaves sizeless elements with the pose only', () => {
    expect(bakeTransform(device, t({ rotation: -90, scaleX: 3, scaleY: 3 }))).toEqual({ x: 1, y: 2, rotation: 270 })
  })
  it('bakes the scale of a token into its size', () => {
    expect(bakeTransform(token, t({ scaleX: 3, scaleY: 3 }))).toMatchObject({ size: 3 })
    expect(bakeTransform(token, t({ scaleX: 0.01, scaleY: 0.01 }))).toMatchObject({ size: 0.3 })
  })
})
