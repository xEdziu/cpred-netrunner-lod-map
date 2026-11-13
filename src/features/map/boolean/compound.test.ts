import { beforeEach, describe, expect, it } from 'vitest'
import { createProject, createToken, flattenElements, mapElementSchema, projectSchema, cloneWithNewIds } from '@/model'
import type { CompoundElement, MapElement, Project } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { useEditorStore } from '../editorStore'
import { elementBBox } from '../geometry'
import {
  createCompound,
  deleteElements,
  flattenCompounds,
  groupElements,
  setCompoundOp,
  ungroupElements,
} from '../mapActions'
import { resolveShortcut } from '../shortcuts'
import { occluderSegments } from '../sight/segments'
import { multiPolygonArea } from './clip'
import { compoundGeometry, pointInMultiPolygon, shapeToPolygon } from './compoundGeometry'
import { flattenCompound } from './flatten'

const base = { rotation: 0, locked: false, hiddenFromPlayers: false }
const rect = (id: string, x: number, y: number, w: number, h: number, extra: Partial<MapElement> = {}): MapElement =>
  ({ ...base, id, type: 'rect', x, y, width: w, height: h, stroke: '#112233', fill: '#445566', strokeWidth: 0.2, ...extra }) as MapElement
const circle = (id: string, x: number, y: number, r: number, extra: Partial<MapElement> = {}): MapElement =>
  ({ ...base, id, type: 'ellipse', x, y, radiusX: r, radiusY: r, stroke: '#aabbcc', fill: null, strokeWidth: 0.1, ...extra }) as MapElement
const compound = (children: MapElement[], op: CompoundElement['op'], extra: Partial<CompoundElement> = {}): CompoundElement => ({
  ...base,
  id: 'cmp',
  type: 'compound',
  x: 0,
  y: 0,
  name: '',
  op,
  fill: '#ff0000',
  stroke: '#00ff00',
  strokeWidth: 0.3,
  children,
  ...extra,
})

const CIRCLE_AREA = (r: number) => (Math.PI * r * r * 64 * Math.sin((2 * Math.PI) / 64)) / (2 * Math.PI)

describe('schema', () => {
  it('parses a compound and rejects an empty one', () => {
    const c = compound([rect('a', 0, 0, 2, 2)], 'union')
    expect(mapElementSchema.safeParse(c).success).toBe(true)
    expect(mapElementSchema.safeParse({ ...c, children: [] }).success).toBe(false)
    expect(mapElementSchema.safeParse({ ...c, op: 'nope' }).success).toBe(false)
  })
  it('keeps old line elements valid and accepts holes', () => {
    const line = { ...base, id: 'l', type: 'line', x: 0, y: 0, points: [0, 0, 4, 0, 4, 4], stroke: '#000000', strokeWidth: 0.1, fill: null }
    expect(mapElementSchema.safeParse(line).success).toBe(true)
    expect(mapElementSchema.safeParse({ ...line, closed: true, holes: [[1, 1, 2, 1, 2, 2]] }).success).toBe(true)
  })
  it('rejects non-shape children in project integrity, accepts nested compounds', () => {
    const p = createProject('T')
    const layer = p.scenes[0].map.layers[0]
    layer.elements = [compound([rect('a', 0, 0, 2, 2), createToken('player', { id: 'tok' })], 'union')]
    expect(projectSchema.safeParse(p).success).toBe(false)
    const nested = compound([rect('a', 0, 0, 2, 2), compound([rect('b', 1, 1, 2, 2), circle('c', 0, 0, 1)], 'union', { id: 'inner' })], 'subtract')
    layer.elements = [nested]
    expect(projectSchema.safeParse(p).success).toBe(true)
  })
  it('flags duplicate ids inside compound children', () => {
    const p = createProject('T')
    p.scenes[0].map.layers[0].elements = [compound([rect('a', 0, 0, 2, 2), rect('a', 5, 5, 2, 2)], 'union')]
    expect(projectSchema.safeParse(p).success).toBe(false)
  })
})

describe('geometry', () => {
  it('union area of two overlapping rects', () => {
    const c = compound([rect('a', 0, 0, 4, 4), rect('b', 2, 2, 4, 4)], 'union')
    expect(multiPolygonArea(compoundGeometry(c))).toBeCloseTo(16 + 16 - 4, 6)
  })
  it('subtract cuts a notch (corner circle from rect)', () => {
    const c = compound([rect('a', 0, 0, 10, 10), circle('b', 10, 10, 3)], 'subtract')
    const area = multiPolygonArea(compoundGeometry(c))
    // a quarter of the circle lies inside the rect
    expect(area).toBeCloseTo(100 - CIRCLE_AREA(3) / 4, 3)
    expect(pointInMultiPolygon(compoundGeometry(c), 9.5, 9.5)).toBe(false)
    expect(pointInMultiPolygon(compoundGeometry(c), 2, 2)).toBe(true)
  })
  it('intersect and exclude', () => {
    const kids = [rect('a', 0, 0, 4, 4), rect('b', 2, 2, 4, 4)]
    expect(multiPolygonArea(compoundGeometry(compound(kids, 'intersect')))).toBeCloseTo(4, 6)
    expect(multiPolygonArea(compoundGeometry(compound(kids, 'exclude')))).toBeCloseTo(24, 6)
  })
  it('creates a hole when a small shape sits inside a big one', () => {
    const mp = compoundGeometry(compound([rect('a', 0, 0, 10, 10), rect('b', 3, 3, 2, 2)], 'subtract'))
    expect(mp).toHaveLength(1)
    expect(mp[0]).toHaveLength(2)
    expect(pointInMultiPolygon(mp, 4, 4)).toBe(false)
    expect(pointInMultiPolygon(mp, 1, 1)).toBe(true)
    expect(multiPolygonArea(mp)).toBeCloseTo(96, 6)
  })
  it('nested compound and rotated children inside a rotated compound', () => {
    const inner = compound([rect('b', 0, 0, 2, 2), rect('c', 1, 0, 2, 2)], 'union', { id: 'inner', x: 10, y: 0 })
    const outer = compound([rect('a', 0, 0, 1, 1), inner], 'union', { rotation: 90, x: 5, y: 5 })
    expect(multiPolygonArea(compoundGeometry(outer))).toBeCloseTo(1 + 6, 6)
    // a 90 degree rotated rect of 2x1 gets height 2 / width 1 in the plane
    const rotated = shapeToPolygon(rect('r', 0, 0, 2, 1, { rotation: 90 }))
    const xs = rotated[0][0].map((p) => p[0])
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(1, 6)
    // compound bbox follows its rotation
    const box = elementBBox(compound([rect('a', 0, 0, 4, 2)], 'union', { rotation: 90, x: 10, y: 10 }))
    expect(box.maxX - box.minX).toBeCloseTo(2, 6)
    expect(box.maxY - box.minY).toBeCloseTo(4, 6)
  })
  it('empty result is allowed', () => {
    const c = compound([rect('a', 0, 0, 2, 2), rect('b', 10, 10, 2, 2)], 'intersect')
    expect(compoundGeometry(c)).toEqual([])
    expect(flattenCompound(c)).toBeNull()
  })
  it('ignores open lines', () => {
    const open = { ...base, id: 'l', type: 'line', x: 0, y: 0, points: [0, 0, 4, 0, 4, 4], stroke: '#000000', strokeWidth: 0.1, closed: false, dashed: false, fill: null } as MapElement
    expect(shapeToPolygon(open)).toEqual([])
  })
})

describe('flatten', () => {
  it('single part becomes one closed line with the compound style', () => {
    const c = compound([rect('a', 0, 0, 4, 4), rect('b', 2, 2, 4, 4)], 'union', { occluder: { heightM: 2 }, x: 3, y: 4 })
    const flat = flattenCompound(c)
    expect(flat?.type).toBe('line')
    if (flat?.type !== 'line') return
    expect(flat).toMatchObject({ closed: true, fill: '#ff0000', stroke: '#00ff00', strokeWidth: 0.3, x: 3, y: 4, occluder: { heightM: 2 } })
    expect(flat.holes).toBeUndefined()
    expect(mapElementSchema.safeParse(flat).success).toBe(true)
  })
  it('keeps holes', () => {
    const flat = flattenCompound(compound([rect('a', 0, 0, 10, 10), rect('b', 3, 3, 2, 2)], 'subtract'))
    expect(flat?.type === 'line' && flat.holes?.length).toBe(1)
  })
  it('several parts become a group of lines', () => {
    const flat = flattenCompound(compound([rect('a', 0, 0, 2, 2), rect('b', 10, 10, 2, 2)], 'union', { name: 'Wieża' }))
    expect(flat?.type).toBe('group')
    if (flat?.type !== 'group') return
    expect(flat.name).toBe('Wieża')
    expect(flat.children).toHaveLength(2)
  })
})

describe('sight and clone', () => {
  it('occluder compound contributes result edges incl. holes; children never block', () => {
    const c = compound([rect('a', 0, 0, 10, 10, { occluder: { heightM: null } }), rect('b', 3, 3, 2, 2)], 'subtract', { occluder: { heightM: null } })
    const segs = occluderSegments({ layers: [{ id: 'L', name: 'L', visible: true, locked: false, elements: [c] }] })
    expect(segs).toHaveLength(8) // outer 4 + hole 4
    const noOcc = { ...c, occluder: null }
    expect(occluderSegments({ layers: [{ id: 'L', name: 'L', visible: true, locked: false, elements: [noOcc] }] })).toHaveLength(0)
  })
  it('clone gives every nested element a new id', () => {
    const c = compound([rect('a', 0, 0, 2, 2), compound([rect('b', 1, 1, 2, 2)], 'union', { id: 'inner' })], 'union')
    const copy = cloneWithNewIds(c)
    const ids = new Set<string>()
    const walk = (el: MapElement): void => {
      ids.add(el.id)
      if (el.type === 'compound' || el.type === 'group') el.children.forEach(walk)
    }
    walk(copy)
    expect(ids.size).toBe(4)
    for (const old of ['cmp', 'a', 'inner', 'b']) expect(ids.has(old)).toBe(false)
  })
})

describe('shortcuts', () => {
  const key = (k: string, code: string) => ({ key: k, code, ctrlKey: true, metaKey: false, altKey: true, shiftKey: false })
  it('maps Ctrl+Alt+U/S/I/X (also with AltGr characters)', () => {
    expect(resolveShortcut(key('u', 'KeyU'))).toEqual({ type: 'combine', op: 'union' })
    expect(resolveShortcut(key('ś', 'KeyS'))).toEqual({ type: 'combine', op: 'subtract' })
    expect(resolveShortcut(key('i', 'KeyI'))).toEqual({ type: 'combine', op: 'intersect' })
    expect(resolveShortcut(key('ź', 'KeyX'))).toEqual({ type: 'combine', op: 'exclude' })
  })
})

describe('actions', () => {
  const steps = () => useProjectStore.temporal.getState().pastStates.length
  const project = (): Project => useProjectStore.getState().project!
  const elements = () => project().scenes[0].map.layers[0].elements
  const valid = () => expect(projectSchema.safeParse(project()).success).toBe(true)

  beforeEach(() => {
    useEditorStore.getState().reset()
    const p = createProject('T')
    p.scenes[0].map.layers[0].id = 'L1'
    p.scenes[0].map.layers[0].elements = [
      rect('wall', 0, 0, 10, 10, { fill: '#123456', stroke: '#654321', strokeWidth: 0.5, occluder: { heightM: null } }),
      circle('tower', 10, 10, 3),
      createToken('player', { id: 'tok' }),
    ]
    useProjectStore.setState({ project: p, status: 'ready' })
    useProjectStore.temporal.getState().clear()
  })

  it('creates a compound in one undo step, ignoring non-shapes, styled like the bottom shape', () => {
    const before = steps()
    const id = createCompound(['wall', 'tower', 'tok'], 'union')
    expect(steps()).toBe(before + 1)
    valid()
    const c = elements().find((e) => e.id === id)
    expect(c?.type).toBe('compound')
    if (c?.type !== 'compound') return
    expect(c).toMatchObject({ op: 'union', fill: '#123456', stroke: '#654321', strokeWidth: 0.5, occluder: { heightM: null } })
    expect(c.children.map((x) => x.id)).toEqual(['wall', 'tower'])
    expect(elements().map((e) => e.id)).toEqual([id, 'tok'])
    expect(createCompound(['tok'], 'union')).toBeNull()
  })

  it('switches the operation in one step', () => {
    const id = createCompound(['wall', 'tower'], 'union')!
    const before = steps()
    expect(setCompoundOp([id], 'subtract')).toBe(true)
    expect(steps()).toBe(before + 1)
    expect(setCompoundOp([id], 'subtract')).toBe(false)
    valid()
  })

  it('flattens in one step', () => {
    const id = createCompound(['wall', 'tower'], 'subtract')!
    const before = steps()
    const created = flattenCompounds([id])
    expect(steps()).toBe(before + 1)
    expect(created).toHaveLength(1)
    expect(elements()[0].type).toBe('line')
    valid()
  })

  it('rozłącz restores children with styles and absolute positions', () => {
    const p = project()
    const wall = p.scenes[0].map.layers[0].elements[0]
    const tower = p.scenes[0].map.layers[0].elements[1]
    const id = createCompound(['wall', 'tower'], 'union')!
    const before = steps()
    const freed = ungroupElements([id])
    expect(steps()).toBe(before + 1)
    expect(freed).toEqual(['wall', 'tower'])
    valid()
    const [w, t] = elements()
    for (const [after, orig] of [[w, wall], [t, tower]] as const) {
      expect(after.x).toBeCloseTo(orig.x, 6)
      expect(after.y).toBeCloseTo(orig.y, 6)
      expect(after).toMatchObject({ stroke: (orig as { stroke: string }).stroke, fill: (orig as { fill: unknown }).fill })
    }
  })

  it('does not group inside a compound and keeps a compound of one child on delete', () => {
    const id = createCompound(['wall', 'tower'], 'union')!
    expect(groupElements(['wall', 'tower'])).toBeNull()
    deleteElements(['tower'])
    const c = elements().find((e) => e.id === id)
    expect(c?.type === 'compound' && c.children.length).toBe(1)
    valid()
    expect(flattenElements(project().scenes[0].map).some((x) => x.el.id === 'wall')).toBe(true)
  })
})
