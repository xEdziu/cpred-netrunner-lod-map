import { beforeEach, describe, expect, it } from 'vitest'
import {
  createDevice,
  createProject,
  createToken,
  findElementPath,
  flattenElements,
  projectSchema,
  resolveArchetype,
} from '@/model'
import type { GroupElement, ImageElement, MapElement, Project, Scene } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { addTokensToEncounter } from '../encounter/encounterActions'
import { placeToken } from './drawingCommands'
import { useEditorStore } from './editorStore'
import {
  addElement,
  alignElements,
  copyElements,
  deleteElements,
  deleteLayer,
  duplicateElements,
  groupElements,
  moveElements,
  moveToLayer,
  pasteElements,
  renameGroup,
  reorderElements,
  ungroupElements,
  updateElements,
} from './mapActions'
import { groupSelection, selectAll, ungroupSelection } from './mapCommands'
import { resolveShortcut } from './shortcuts'

const rect = (id: string, x = 0, y = 0, extra: Partial<MapElement> = {}): MapElement =>
  ({
    id,
    type: 'rect',
    x,
    y,
    rotation: 0,
    locked: false,
    hiddenFromPlayers: false,
    width: 2,
    height: 2,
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

const image = (id: string, assetId: string): ImageElement =>
  ({ ...rect(id), type: 'image', assetId }) as unknown as ImageElement

const steps = () => useProjectStore.temporal.getState().pastStates.length
const project = (): Project => useProjectStore.getState().project!
const scene = (): Scene => project().scenes[0]
const layers = () => scene().map.layers
const topIds = (layerIndex: number) => layers()[layerIndex].elements.map((e) => e.id)
const valid = () => expect(projectSchema.safeParse(project()).success).toBe(true)
const find = (id: string) => findElementPath(scene(), id)

function oneStep<T>(fn: () => T): T {
  const before = steps()
  const result = fn()
  expect(steps()).toBe(before + 1)
  valid()
  return result
}

function setup(l1: MapElement[], l2: MapElement[] = [rect('d', 5, 5)], assets: Project['assets'] = {}) {
  const p = createProject('Test')
  const s = p.scenes[0]
  s.map.layers[0].id = 'L1'
  s.map.layers[0].elements = l1
  s.map.layers.push({ id: 'L2', name: 'Druga', visible: true, locked: false, elements: l2 })
  p.assets = assets
  useProjectStore.setState({ project: p, status: 'ready' })
  useProjectStore.temporal.getState().clear()
}

beforeEach(() => {
  useEditorStore.getState().reset()
  setup([rect('a', 0, 0), rect('b', 10, 0), rect('c', 20, 0)])
})

describe('groupElements', () => {
  it('groups in one undo step at the common top-left, children relative, in the place of the topmost', () => {
    const id = oneStep(() => groupElements(['a', 'b']))
    expect(id).not.toBeNull()
    expect(topIds(0)).toEqual([id, 'c'])
    const g = find(id!)!.el as GroupElement
    expect(g.type).toBe('group')
    expect(g.name).toBe('')
    expect(g.children.map((c) => c.id)).toEqual(['a', 'b'])
    expect([g.x, g.y]).toEqual([0, 0])
    expect(g.children[1].x).toBe(10)
    useProjectStore.temporal.getState().undo()
    expect(topIds(0)).toEqual(['a', 'b', 'c'])
  })

  it('converts children to coordinates relative to a group that is not at the origin', () => {
    setup([rect('a', 3, 4), rect('b', 8, 9)])
    const id = groupElements(['a', 'b'])!
    const g = find(id)!.el as GroupElement
    expect([g.x, g.y]).toEqual([3, 4])
    expect(g.children.map((c) => [c.x, c.y])).toEqual([
      [0, 0],
      [5, 5],
    ])
    // absolute positions are unchanged
    expect(find('b')!.abs.x).toBeCloseTo(8)
    expect(find('b')!.abs.y).toBeCloseTo(9)
  })

  it('puts elements of different layers on the layer of the topmost one', () => {
    const id = oneStep(() => groupElements(['a', 'd']))!
    expect(topIds(0)).toEqual(['b', 'c'])
    expect(topIds(1)).toEqual([id])
    expect(find('a')!.layer.id).toBe('L2')
  })

  it('refuses fewer than two elements, locked ones and unknown ids (no undo step)', () => {
    const before = steps()
    expect(groupElements(['a'])).toBeNull()
    expect(groupElements(['a', 'nope'])).toBeNull()
    updateElements(['b'], () => ({ locked: true }))
    expect(groupElements(['a', 'b'])).toBeNull()
    expect(steps()).toBe(before + 1) // only the lock
  })

  it('groups groups (nesting) and elements inside a group', () => {
    const g1 = groupElements(['a', 'b'])!
    const g2 = oneStep(() => groupElements([g1, 'c']))!
    expect(find('a')!.path).toEqual([g2, g1])
    expect(find('c')!.path).toEqual([g2])
    valid()
  })
})

describe('ungroupElements', () => {
  it('restores the originals (rotated elements too) within 1e-6 and is one undo step', () => {
    setup([rect('a', 3, 4, { rotation: 30 }), rect('b', 8.5, -2.25, { rotation: 100 })])
    const before = [find('a')!.abs, find('b')!.abs]
    const g = groupElements(['a', 'b'])!
    oneStep(() => expect(ungroupElements([g])).toEqual(['a', 'b']))
    expect(topIds(0)).toEqual(['a', 'b'])
    for (const [i, id] of ['a', 'b'].entries()) {
      const el = find(id)!.el
      expect(el.x).toBeCloseTo(before[i].x, 6)
      expect(el.y).toBeCloseTo(before[i].y, 6)
      expect(el.rotation).toBeCloseTo(before[i].rotation, 6)
    }
  })

  it('bakes a rotated and moved group into its children', () => {
    setup([group('g', [rect('a', 2, 0), rect('b', 0, 3, { rotation: 10 })], { x: 10, y: 20, rotation: 90 })])
    const expected = ['a', 'b'].map((id) => find(id)!.abs)
    ungroupElements(['g'])
    ;['a', 'b'].forEach((id, i) => {
      const el = find(id)!.el
      expect(find(id)!.path).toEqual([])
      expect(el.x).toBeCloseTo(expected[i].x, 6)
      expect(el.y).toBeCloseTo(expected[i].y, 6)
      expect(el.rotation).toBeCloseTo(expected[i].rotation % 360, 6)
    })
    expect(find('a')!.abs.x).toBeCloseTo(10)
    expect(find('a')!.abs.y).toBeCloseTo(22)
    valid()
  })

  it('keeps hidden-from-players groups hidden and ignores locked groups', () => {
    setup([group('g', [rect('a'), rect('b')], { hiddenFromPlayers: true }), group('h', [rect('x'), rect('y')], { locked: true })])
    ungroupElements(['g', 'h'])
    expect(topIds(0)).toEqual(['a', 'b', 'h'])
    expect(find('a')!.el.hiddenFromPlayers).toBe(true)
    expect(ungroupElements(['h'])).toEqual([])
  })

  it('does nothing for non-groups', () => {
    const before = steps()
    expect(ungroupElements(['a'])).toEqual([])
    expect(steps()).toBe(before)
  })
})

describe('commands update the selection', () => {
  it('groupSelection selects the new group, ungroupSelection selects the children', () => {
    useEditorStore.getState().setSelectedIds(['a', 'b'])
    const id = groupSelection()!
    expect(useEditorStore.getState().selectedIds).toEqual([id])
    expect(ungroupSelection()).toEqual(['a', 'b'])
    expect(useEditorStore.getState().selectedIds).toEqual(['a', 'b'])
  })

  it('maps Ctrl+G / Ctrl+Shift+G', () => {
    const key = { key: 'g', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false }
    expect(resolveShortcut(key)).toEqual({ type: 'group' })
    expect(resolveShortcut({ ...key, key: 'G', shiftKey: true })).toEqual({ type: 'ungroup' })
  })
})

describe('moving, aligning and ordering inside groups', () => {
  it('moves a child by a world delta along the axes of a rotated group', () => {
    setup([group('g', [rect('a', 1, 1), rect('b', 5, 5)], { x: 10, y: 10, rotation: 90 })])
    moveElements(['a'], 0, 2) // world down = group-local +x for a 90 degree rotation
    const a = find('a')!
    expect(a.el.x).toBeCloseTo(3)
    expect(a.el.y).toBeCloseTo(1)
    expect(a.abs.y).toBeCloseTo(10 + 3)
  })

  it('moves a selected group and its selected child only once', () => {
    setup([group('g', [rect('a', 1, 1), rect('b', 5, 5)])])
    moveElements(['g', 'a'], 4, 0)
    expect(find('g')!.el.x).toBe(4)
    expect(find('a')!.el.x).toBe(1)
  })

  it('aligns children in world space', () => {
    setup([group('g', [rect('a', 0, 0), rect('b', 6, 3)], { x: 100, y: 0 })])
    oneStep(() => alignElements(['a', 'b'], 'top'))
    expect(find('b')!.el.y).toBe(0)
    expect(find('b')!.abs.x).toBeCloseTo(106)
  })

  it('reorders inside the group only', () => {
    setup([group('g', [rect('a'), rect('b'), rect('c')]), rect('z')])
    oneStep(() => reorderElements(['a'], 'front'))
    const g = find('g')!.el as GroupElement
    expect(g.children.map((c) => c.id)).toEqual(['b', 'c', 'a'])
    expect(topIds(0)).toEqual(['g', 'z'])
  })

  it('renames a group', () => {
    setup([group('g', [rect('a'), rect('b')])])
    oneStep(() => renameGroup('g', '  Budynek '))
    expect((find('g')!.el as GroupElement).name).toBe('Budynek')
    expect(renameGroup('a', 'x')).toBe(false)
  })

  it('moves a nested child to another layer keeping its place on the map', () => {
    setup([group('g', [rect('a', 1, 1), rect('b', 5, 5)], { x: 10, y: 10, rotation: 90 })])
    const abs = find('a')!.abs
    oneStep(() => moveToLayer(['a'], 'L2'))
    const moved = find('a')!
    expect(moved.layer.id).toBe('L2')
    expect(moved.path).toEqual([])
    expect(moved.el.x).toBeCloseTo(abs.x, 6)
    expect(moved.el.y).toBeCloseTo(abs.y, 6)
    expect(moved.el.rotation).toBeCloseTo(abs.rotation, 6)
  })

  it('drops a group that ends up empty when its last child leaves', () => {
    setup([group('g', [rect('a')])])
    moveToLayer(['a'], 'L2')
    expect(topIds(0)).toEqual([])
    valid()
  })
})

describe('integrity with nested elements', () => {
  it('finds a token inside a group for the encounter and drops its entry on delete', () => {
    const token = createToken('enemy', { id: 't', label: 'T' })
    setup([group('g', [rect('a'), group('h', [token, rect('b')])])])
    expect(addTokensToEncounter(['t'])).toBe(1)
    valid()
    expect(scene().encounter.entries).toHaveLength(1)
    oneStep(() => deleteElements(['g']))
    expect(scene().encounter.entries).toHaveLength(0)
    expect(scene().encounter.activeEntryId).toBeNull()
    expect(topIds(0)).toEqual([])
  })

  it('removes the encounter entry when only the nested token is deleted', () => {
    const token = createToken('enemy', { id: 't' })
    setup([group('g', [rect('a'), token])])
    addTokensToEncounter(['t'])
    deleteElements(['t'])
    expect(scene().encounter.entries).toHaveLength(0)
    expect(find('g')).toBeDefined()
    valid()
  })

  it('does not collect an asset that a nested image still uses, collects it after deleting the group', () => {
    const asset = { mime: 'image/png' as const, dataUrl: 'data:image/png;base64,AAAA' }
    setup([group('g', [image('i', 'as1'), rect('a')]), image('j', 'as2')], [], { as1: asset, as2: asset })
    deleteElements(['j']) // as2 unused now, as1 still used by the nested image
    expect(Object.keys(project().assets)).toEqual(['as1'])
    deleteElements(['g'])
    expect(project().assets).toEqual({})
    valid()
  })

  it('collects the assets of a deleted layer that held a group with an image', () => {
    const asset = { mime: 'image/png' as const, dataUrl: 'data:image/png;base64,AAAA' }
    setup([rect('a')], [group('g', [image('i', 'as1'), rect('b')])], { as1: asset })
    deleteLayer('L2')
    expect(project().assets).toEqual({})
    valid()
  })

  it('accepts a device with a node link inside a group and unlinks the duplicate', () => {
    const p = createProject('T')
    const floorId = p.scenes[0].net.floors[0].id
    p.scenes[0].net.floors[0].contents.push({ id: 'node1', type: 'controlNode', dv: 8, name: '' })
    const device = createDevice({ id: 'dev', nodeRef: { floorId, contentId: 'node1' } })
    p.scenes[0].map.layers[0].id = 'L1'
    p.scenes[0].map.layers[0].elements = [group('g', [device, rect('a')])]
    useProjectStore.setState({ project: p, status: 'ready' })
    useProjectStore.temporal.getState().clear()
    valid()
    const [copyId] = oneStep(() => duplicateElements(['g'], { x: 2, y: 2 }))
    const copy = find(copyId)!.el as GroupElement
    const copiedDevice = copy.children[0]
    expect(copiedDevice.type === 'device' && copiedDevice.nodeRef).toBeNull()
    expect(copiedDevice.id).not.toBe('dev')
    expect(find('dev')!.el.type === 'device' && (find('dev')!.el as { nodeRef: unknown }).nodeRef).not.toBeNull()
  })

  it('counts nested tokens when numbering new token labels', () => {
    const name = resolveArchetype(project(), 'mook').name
    setup([group('g', [rect('a'), createToken('enemy', { id: 't', label: `${name} 1` })])])
    const id = placeToken('mook', { x: 0, y: 0 })!
    expect((find(id)!.el as { label: string }).label).toBe(`${name} 2`)
  })
})

describe('duplicate / copy / paste', () => {
  it('duplicates a group deeply with unique ids in one step', () => {
    setup([group('g', [rect('a'), group('h', [rect('b'), rect('c')])]), rect('z')])
    const [copyId] = oneStep(() => duplicateElements(['g'], { x: 2, y: 3 }))
    expect(topIds(0)).toEqual(['g', copyId, 'z'])
    const ids = flattenElements(scene()).map((x) => x.el.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(find(copyId)!.el.x).toBe(2)
    expect(find(copyId)!.el.y).toBe(3)
  })

  it('duplicates a child inside its group', () => {
    setup([group('g', [rect('a', 0, 0), rect('b', 4, 0)])])
    const [copyId] = oneStep(() => duplicateElements(['a'], { x: 1, y: 1 }))
    expect(find(copyId)!.path).toEqual(['g'])
    expect((find('g')!.el as GroupElement).children.map((c) => c.id)).toEqual(['a', copyId, 'b'])
  })

  it('copies in world coordinates and pastes a group with new ids', () => {
    setup([group('g', [rect('a', 1, 0), rect('b', 4, 0)], { x: 10, y: 0, rotation: 90 })])
    expect(copyElements(['g'])).toBe(1)
    const created = oneStep(() => pasteElements({ x: 50, y: 50 }))
    expect(created).toHaveLength(1)
    const pasted = find(created[0])!.el as GroupElement
    expect(pasted.type).toBe('group')
    const ids = flattenElements(scene()).map((x) => x.el.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('pastes into the entered group, converting to its frame', () => {
    setup([group('g', [rect('a', 0, 0), rect('b', 4, 0)], { x: 10, y: 10, rotation: 90 })])
    useEditorStore.getState().setGroupScope(['g'])
    useEditorStore.getState().setClipboard({ elements: [rect('n', 20, 10)], pasteCount: 0 })
    const [id] = oneStep(() => pasteElements({ x: 20, y: 10 }))
    const found = find(id)!
    expect(found.path).toEqual(['g'])
    // clipboard centre lands on the requested world point (rect is 2x2 -> origin at 19, 9)
    expect(found.abs.x).toBeCloseTo(19, 6)
    expect(found.abs.y).toBeCloseTo(9, 6)
  })

  it('copies a nested child as its absolute self', () => {
    setup([group('g', [rect('a', 2, 0), rect('b', 4, 0)], { x: 10, y: 20 })])
    copyElements(['a'])
    const clip = useEditorStore.getState().clipboard!
    expect(clip.elements[0].x).toBeCloseTo(12)
    expect(clip.elements[0].y).toBeCloseTo(20)
  })
})

describe('select all and additions inside a group scope', () => {
  it('selects only the children of the entered group', () => {
    setup([group('g', [rect('a'), rect('b')]), rect('z')])
    expect(selectAll()).toEqual(['g', 'z', 'd'])
    useEditorStore.getState().setGroupScope(['g'])
    expect(selectAll()).toEqual(['a', 'b'])
  })

  it('adds a new element into the group with relative coordinates', () => {
    setup([group('g', [rect('a'), rect('b')], { x: 10, y: 10 })])
    const id = oneStep(() => addElement(scene().id, 'L1', rect('n', 15, 16), 'top', 'g'))!
    expect(find(id)!.path).toEqual(['g'])
    expect(find(id)!.el.x).toBeCloseTo(5)
    expect(find(id)!.el.y).toBeCloseTo(6)
    expect(addElement(scene().id, 'L2', rect('m'), 'top', 'g')).toBeNull() // group is on another layer
  })
})
