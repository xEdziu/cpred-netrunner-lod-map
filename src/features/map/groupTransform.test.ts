import { beforeEach, describe, expect, it } from 'vitest'
import { createProject, createToken, createDevice } from '@/model'
import type { GroupElement, MapElement, TacticalMap } from '@/model'
import { useEditorStore } from './editorStore'
import { elementBBox } from './geometry'
import { bakeTransform, isTransformable, scaleElement, transformerConfig } from './interaction'
import {
  elementsInBox,
  findElement,
  marqueeSelection,
  pickInsertTarget,
  scopeFrame,
  scopeGroup,
  selectableIds,
  validScope,
} from './selection'
import { groupScopeLabel } from './groupLabel'

const rect = (id: string, x: number, y: number, w = 2, h = 2, extra: Partial<MapElement> = {}): MapElement =>
  ({
    id,
    type: 'rect',
    x,
    y,
    rotation: 0,
    locked: false,
    hiddenFromPlayers: false,
    width: w,
    height: h,
    stroke: '#ffffff',
    fill: null,
    strokeWidth: 0.1,
    ...extra,
  }) as MapElement

const group = (id: string, children: MapElement[], extra: Partial<GroupElement> = {}): GroupElement => ({
  id,
  type: 'group',
  x: 0,
  y: 0,
  rotation: 0,
  locked: false,
  hiddenFromPlayers: false,
  name: '',
  children,
  ...extra,
})

function mapOf(elements: MapElement[]): TacticalMap {
  const map = structuredClone(createProject('T').scenes[0].map)
  map.layers[0].id = 'L1'
  map.layers[0].elements = elements
  return map
}

describe('group bounding box', () => {
  it('is the union of the descendants in world space', () => {
    const g = group('g', [rect('a', 0, 0, 2, 2), rect('b', 4, 6, 2, 2)], { x: 10, y: 20 })
    expect(elementBBox(g)).toEqual({ minX: 10, minY: 20, maxX: 16, maxY: 28 })
  })

  it('follows the group rotation', () => {
    const g = group('g', [rect('a', 0, 0, 4, 2)], { x: 10, y: 10, rotation: 90 })
    const box = elementBBox(g)
    expect(box.minX).toBeCloseTo(8)
    expect(box.maxX).toBeCloseTo(10)
    expect(box.minY).toBeCloseTo(10)
    expect(box.maxY).toBeCloseTo(14)
  })

  it('takes a parent frame for elements inside a group', () => {
    const child = rect('a', 1, 1, 2, 2)
    const box = elementBBox(child, { x: 10, y: 0, rotation: 0 })
    expect(box).toEqual({ minX: 11, minY: 1, maxX: 13, maxY: 3 })
  })
})

describe('transformer on groups', () => {
  it('treats groups as transformable and always keeps their ratio (corner anchors only)', () => {
    expect(isTransformable('group')).toBe(true)
    const shapesOnly = transformerConfig([group('g', [rect('a', 0, 0), rect('b', 3, 3)])])
    expect(shapesOnly.keepRatio).toBe(true)
    expect(shapesOnly.enabledAnchors).toHaveLength(4)
    expect(transformerConfig([rect('a', 0, 0), group('h', [createToken('enemy'), rect('b', 1, 1)])]).keepRatio).toBe(true)
  })

  it('bakes move and rotation into the group itself and leaves the children alone', () => {
    const g = group('g', [rect('a', 1, 1), rect('b', 4, 4)])
    const patch = bakeTransform(g, { x: 7, y: 8, rotation: 400, scaleX: 1, scaleY: 1 }) as GroupElement
    expect([patch.x, patch.y, patch.rotation]).toEqual([7, 8, 40])
    expect(patch.children.map((c) => [c.x, c.y])).toEqual([
      [1, 1],
      [4, 4],
    ])
  })

  it('bakes a resize recursively into the children (positions and sizes)', () => {
    const inner = group('h', [rect('c', 2, 2, 1, 1)], { x: 4, y: 4 })
    const g = group('g', [rect('a', 2, 4, 2, 2), inner])
    const patch = bakeTransform(g, { x: 0, y: 0, rotation: 0, scaleX: 2, scaleY: 0.5 }) as GroupElement
    const [a, h] = patch.children
    expect(a).toMatchObject({ x: 4, y: 2, width: 4, height: 1 })
    expect(h).toMatchObject({ x: 8, y: 2 })
    expect((h as GroupElement).children[0]).toMatchObject({ x: 4, y: 1, width: 2, height: 0.5 })
    // the input is not mutated
    expect(g.children[0]).toMatchObject({ x: 2, y: 4, width: 2 })
  })

  it('scales shapes, text, areas and tokens sensibly', () => {
    const token = createToken('enemy', { x: 2, y: 2, size: 1.6 })
    const scaled = scaleElement(token, 2, 3) as typeof token
    expect(scaled.x).toBe(4)
    expect(scaled.y).toBe(6)
    expect(scaled.size).toBe(3.2) // uniform factor min(sx, sy)
    const device = scaleElement(createDevice({ x: 1, y: 1 }), 2, 2)
    expect([device.x, device.y]).toEqual([2, 2])
    const line = scaleElement(
      { ...(rect('l', 0, 0) as object), type: 'line', points: [0, 0, 2, 4], dashed: false, closed: false } as unknown as MapElement,
      2,
      0.5,
    )
    expect(line.type === 'line' && line.points).toEqual([0, 0, 4, 2])
    const text = scaleElement(
      { id: 't', type: 'text', x: 1, y: 1, rotation: 0, locked: false, hiddenFromPlayers: false, text: 'x', fontSize: 1, color: '#fff' } as MapElement,
      2,
      2,
    )
    expect(text.type === 'text' && text.fontSize).toBe(2)
    expect(scaleElement(rect('r', 1, 1), 1, 1)).toEqual(rect('r', 1, 1))
  })
})

describe('selection scope', () => {
  const map = () =>
    mapOf([
      group('g', [rect('a', 0, 0), group('h', [rect('x', 0, 0), rect('y', 5, 0)], { x: 10, y: 0 })], { x: 0, y: 0 }),
      rect('z', 50, 50),
    ])

  it('finds elements at any depth with path and absolute transform', () => {
    const found = findElement(map(), 'y')!
    expect(found.path).toEqual(['g', 'h'])
    expect(found.abs.x).toBe(15)
  })

  it('makes only the elements at the level of the scope selectable', () => {
    expect([...selectableIds(map())]).toEqual(['g', 'z'])
    expect([...selectableIds(map(), ['g'])]).toEqual(['a', 'h'])
    expect([...selectableIds(map(), ['g', 'h'])]).toEqual(['x', 'y'])
  })

  it('treats descendants of a locked group as not selectable', () => {
    const m = map()
    m.layers[0].elements[0].locked = true
    expect(selectableIds(m, ['g']).size).toBe(0)
  })

  it('marquee picks by absolute box at the scope level', () => {
    const m = map()
    // y sits at world x 15..17
    expect(elementsInBox(m, { minX: 14, minY: -1, maxX: 18, maxY: 3 }, ['g', 'h'])).toEqual(['y'])
    expect(elementsInBox(m, { minX: 14, minY: -1, maxX: 18, maxY: 3 })).toEqual(['g'])
    expect(marqueeSelection(m, { minX: 14, minY: -1, maxX: 18, maxY: 3 }, ['z'], true)).toEqual(['z', 'g'])
  })

  it('validates a scope: stale, non-group, locked and hidden-layer entries cut it off', () => {
    const m = map()
    expect(validScope(m, ['g', 'h'])).toEqual(['g', 'h'])
    expect(validScope(m, ['h'])).toEqual([]) // not at layer level
    expect(validScope(m, ['g', 'gone'])).toEqual(['g'])
    expect(validScope(m, ['z'])).toEqual([])
    m.layers[0].elements[0].locked = true
    expect(validScope(m, ['g', 'h'])).toEqual([])
    const hidden = map()
    hidden.layers[0].visible = false
    expect(validScope(hidden, ['g'])).toEqual([])
  })

  it('exposes the frame of the scope and the insert target', () => {
    const m = map()
    expect(scopeFrame(m, [])).toEqual({ x: 0, y: 0, rotation: 0 })
    expect(scopeFrame(m, ['g', 'h']).x).toBe(10)
    expect(scopeGroup(m, ['g'])?.group.id).toBe('g')
    expect(pickInsertTarget(m, 'L1', ['g'])).toEqual({ layerId: 'L1', parentId: 'g' })
    expect(pickInsertTarget(m, 'L1', [])).toEqual({ layerId: 'L1', parentId: null })
    expect(pickInsertTarget(m, 'L1', ['nope'])).toEqual({ layerId: 'L1', parentId: null })
  })

  it('labels the scope for the breadcrumb', () => {
    const m = mapOf([group('g', [group('h', [rect('x', 0, 0), rect('y', 1, 1)], { name: 'Drzwi' }), rect('a', 5, 5)], { name: 'Budynek' })])
    expect(groupScopeLabel(m, ['g', 'h'])).toBe('Grupa: Budynek › Drzwi')
    expect(groupScopeLabel(mapOf([group('g', [rect('a', 0, 0)])]), ['g'])).toBe('Grupa: bez nazwy')
  })
})

describe('editor scope state', () => {
  beforeEach(() => useEditorStore.getState().reset())

  it('enters a group clearing the selection and leaves it selecting the group', () => {
    const s = useEditorStore.getState()
    s.setSelectedIds(['g'])
    s.enterGroup('g')
    expect(useEditorStore.getState().groupScope).toEqual(['g'])
    expect(useEditorStore.getState().selectedIds).toEqual([])
    useEditorStore.getState().enterGroup('h')
    useEditorStore.getState().exitGroup()
    expect(useEditorStore.getState().groupScope).toEqual(['g'])
    expect(useEditorStore.getState().selectedIds).toEqual(['h'])
    useEditorStore.getState().exitGroup()
    useEditorStore.getState().exitGroup()
    expect(useEditorStore.getState().groupScope).toEqual([])
  })

  it('setGroupScope is a no-op for an equal scope (keeps the selection)', () => {
    const s = useEditorStore.getState()
    s.setGroupScope(['g'])
    s.setSelectedIds(['a'])
    useEditorStore.getState().setGroupScope(['g'])
    expect(useEditorStore.getState().selectedIds).toEqual(['a'])
    useEditorStore.getState().setGroupScope([])
    expect(useEditorStore.getState().selectedIds).toEqual([])
  })
})
