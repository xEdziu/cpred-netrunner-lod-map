import { beforeEach, describe, expect, it } from 'vitest'
import { createCard, createDevice, createProject, createToken, projectSchema } from '@/model'
import type { Card, ImageElement, MapElement, Project, Scene } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { useEditorStore } from './editorStore'
import {
  addElement,
  addImageElement,
  addLayer,
  alignElements,
  applyElementPatches,
  copyElements,
  deleteElements,
  deleteLayer,
  duplicateElements,
  moveElements,
  moveLayer,
  moveToLayer,
  pasteElements,
  renameLayer,
  reorderElements,
  reorderList,
  setHidden,
  setLayerLocked,
  setLayerVisible,
  setLocked,
  updateElements,
} from './mapActions'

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

const steps = () => useProjectStore.temporal.getState().pastStates.length
const project = (): Project => useProjectStore.getState().project!
const scene = (): Scene => project().scenes[0]
const layers = () => scene().map.layers
const ids = (layerIndex: number) => layers()[layerIndex].elements.map((e) => e.id)
const valid = () => expect(projectSchema.safeParse(project()).success).toBe(true)

/** The action changes the project exactly once (one undo step) and keeps it schema-valid. */
function oneStep<T>(fn: () => T): T {
  const before = steps()
  const result = fn()
  expect(steps()).toBe(before + 1)
  valid()
  return result
}

function noStep(fn: () => unknown) {
  const before = steps()
  const projectBefore = project()
  fn()
  expect(steps()).toBe(before)
  expect(project()).toBe(projectBefore)
}

beforeEach(() => {
  useEditorStore.getState().reset()
  const p = createProject('Test')
  const s = p.scenes[0]
  s.map.layers[0].id = 'L1'
  s.map.layers[0].elements = [rect('a', 0, 0), rect('b', 10, 0), rect('c', 20, 0)]
  s.map.layers.push({ id: 'L2', name: 'Druga', visible: true, locked: false, elements: [rect('d', 5, 5)] })
  useProjectStore.setState({ project: p, status: 'ready' })
  useProjectStore.temporal.getState().clear()
})

describe('addElement', () => {
  it('appends on top of the layer in one step and returns the id', () => {
    const id = oneStep(() => addElement(scene().id, 'L1', rect('n', 1, 1)))
    expect(id).toBe('n')
    expect(ids(0)).toEqual(['a', 'b', 'c', 'n'])
  })
  it('regenerates a clashing id and refuses unknown layers', () => {
    const id = addElement(scene().id, 'L1', rect('a'))
    expect(id).not.toBe('a')
    expect(ids(0)).toHaveLength(4)
    noStep(() => expect(addElement(scene().id, 'nope', rect('z'))).toBeNull())
  })
})

describe('updateElements / moveElements / patches', () => {
  it('patches several elements in one step', () => {
    oneStep(() => updateElements(['a', 'b'], () => ({ stroke: '#ff0000' })))
    expect(layers()[0].elements.map((e) => (e.type === 'rect' ? e.stroke : ''))).toEqual([
      '#ff0000',
      '#ff0000',
      '#ffffff',
    ])
  })
  it('never lets a patch change id or type', () => {
    updateElements(['a'], () => ({ id: 'zzz', type: 'text' }) as never)
    expect(ids(0)[0]).toBe('a')
    expect(layers()[0].elements[0].type).toBe('rect')
  })
  it('moves by a delta in one step and ignores zero / unknown ids', () => {
    oneStep(() => moveElements(['a', 'd'], 1.5, -2))
    expect(layers()[0].elements[0]).toMatchObject({ x: 1.5, y: -2 })
    expect(layers()[1].elements[0]).toMatchObject({ x: 6.5, y: 3 })
    noStep(() => moveElements(['a'], 0, 0))
    noStep(() => moveElements(['nope'], 1, 1))
  })
  it('applies different patches to several elements as one step', () => {
    oneStep(() => applyElementPatches({ a: { x: 3 }, b: { x: 4, y: 1 } }))
    expect(layers()[0].elements[0].x).toBe(3)
    expect(layers()[0].elements[1]).toMatchObject({ x: 4, y: 1 })
  })
  it('does not create history when nothing changes', () => {
    noStep(() => updateElements(['a'], () => ({ x: 0 })))
  })
  it('setLocked / setHidden', () => {
    oneStep(() => setLocked(['a', 'b'], true))
    oneStep(() => setHidden(['c'], true))
    expect(layers()[0].elements.map((e) => e.locked)).toEqual([true, true, false])
    expect(layers()[0].elements[2].hiddenFromPlayers).toBe(true)
  })
})

describe('deleteElements', () => {
  it('removes elements in one step', () => {
    expect(oneStep(() => deleteElements(['a', 'd']))).toBe(2)
    expect(ids(0)).toEqual(['b', 'c'])
    expect(ids(1)).toEqual([])
    noStep(() => deleteElements(['nope']))
  })
  it('removes encounter entries of deleted tokens and repairs the active entry', () => {
    useProjectStore.getState().updateProject((p) => {
      const s = p.scenes[0]
      s.map.layers[0].elements.push(createToken('enemy', { id: 't1' }), createToken('enemy', { id: 't2' }))
      s.encounter.entries = [
        { id: 'e1', ref: { kind: 'token', tokenId: 't1' }, initiative: 12, rez: null },
        { id: 'e2', ref: { kind: 'token', tokenId: 't2' }, initiative: 8, rez: null },
      ]
      s.encounter.activeEntryId = 'e1'
    })
    valid()
    useProjectStore.temporal.getState().clear()
    oneStep(() => deleteElements(['t1']))
    expect(scene().encounter.entries.map((e) => e.id)).toEqual(['e2'])
    expect(scene().encounter.activeEntryId).toBe('e2')
    oneStep(() => deleteElements(['t2']))
    expect(scene().encounter.entries).toEqual([])
    expect(scene().encounter.activeEntryId).toBeNull()
  })
})

describe('duplicateElements', () => {
  it('clones above the originals with new ids and an offset', () => {
    const created = oneStep(() => duplicateElements(['a', 'c'], { x: 2, y: 2 }))
    expect(created).toHaveLength(2)
    expect(ids(0)).toEqual(['a', created[0], 'b', 'c', created[1]])
    expect(layers()[0].elements[1]).toMatchObject({ x: 2, y: 2 })
  })
  it('unlinks duplicated devices from the NET node', () => {
    useProjectStore.getState().updateProject((p) => {
      const s = p.scenes[0]
      s.net.floors[0].contents.push({ id: 'cn', type: 'controlNode', dv: 8, name: 'Węzeł' })
      s.map.layers[0].elements.push(
        createDevice({ id: 'dev', nodeRef: { floorId: s.net.floors[0].id, contentId: 'cn' } }),
      )
    })
    valid()
    const [copyId] = oneStep(() => duplicateElements(['dev'], { x: 1, y: 1 }))
    const copy = layers()[0].elements.find((e) => e.id === copyId)
    expect(copy).toMatchObject({ type: 'device', nodeRef: null })
    expect(layers()[0].elements.find((e) => e.id === 'dev')).toMatchObject({ nodeRef: { contentId: 'cn' } })
  })
})

describe('reorder', () => {
  it('reorderList moves selections to front/back/forward/backward', () => {
    const l = ['a', 'b', 'c', 'd'].map((id) => ({ id }))
    const order = (mode: Parameters<typeof reorderList>[2], sel: string[]) =>
      reorderList(l, new Set(sel), mode).map((x) => x.id).join('')
    expect(order('front', ['b'])).toBe('acdb')
    expect(order('back', ['c'])).toBe('cabd')
    expect(order('forward', ['b'])).toBe('acbd')
    expect(order('backward', ['c'])).toBe('acbd')
    expect(order('forward', ['a', 'b'])).toBe('cabd')
    expect(order('forward', ['d'])).toBe('abcd')
    expect(reorderList(l, new Set(['d']), 'front')).toBe(l)
    expect(reorderList(l, new Set(['a']), 'backward')).toBe(l)
  })
  it('reorders within each layer in one step', () => {
    oneStep(() => reorderElements(['a'], 'front'))
    expect(ids(0)).toEqual(['b', 'c', 'a'])
    oneStep(() => reorderElements(['a'], 'backward'))
    expect(ids(0)).toEqual(['b', 'a', 'c'])
    oneStep(() => reorderElements(['a'], 'back'))
    expect(ids(0)).toEqual(['a', 'b', 'c'])
    noStep(() => reorderElements(['a'], 'back'))
    noStep(() => reorderElements(['c'], 'forward'))
  })
})

describe('moveToLayer', () => {
  it('moves elements to the top of another layer in one step', () => {
    oneStep(() => moveToLayer(['a', 'c'], 'L2'))
    expect(ids(0)).toEqual(['b'])
    expect(ids(1)).toEqual(['d', 'a', 'c'])
    noStep(() => moveToLayer(['a'], 'L2'))
    noStep(() => moveToLayer(['b'], 'nope'))
  })
})

describe('alignElements', () => {
  it('aligns edges and centres of 2+ elements', () => {
    oneStep(() => alignElements(['a', 'b', 'c'], 'left'))
    expect(layers()[0].elements.map((e) => e.x)).toEqual([0, 0, 0])
    alignElements(['a', 'b', 'c'], 'right')
    expect(layers()[0].elements.map((e) => e.x)).toEqual([0, 0, 0]) // all 2 m wide, already flush
    updateElements(['b'], () => ({ width: 4 }) as never)
    oneStep(() => alignElements(['a', 'b'], 'center'))
    expect(layers()[0].elements[0].x).toBe(1)
    oneStep(() => alignElements(['a', 'd'], 'bottom'))
    expect(layers()[0].elements[0].y).toBe(5)
  })
  it('needs at least two elements', () => {
    noStep(() => alignElements(['a'], 'left'))
  })
})

describe('clipboard', () => {
  it('copies into the editor store without touching the project', () => {
    noStep(() => expect(copyElements(['a', 'd'])).toBe(2))
    expect(useEditorStore.getState().clipboard?.elements.map((e) => e.id)).toEqual(['a', 'd'])
  })
  it('pastes into the active layer with new ids, shifting one cell per paste', () => {
    copyElements(['b'])
    useEditorStore.getState().setActiveLayerId('L2')
    const first = oneStep(() => pasteElements())
    expect(first).toHaveLength(1)
    expect(first[0]).not.toBe('b')
    expect(layers()[1].elements[1]).toMatchObject({ x: 12, y: 2 })
    const second = pasteElements()
    expect(layers()[1].elements.find((e) => e.id === second[0])).toMatchObject({ x: 14, y: 4 })
    valid()
  })
  it('pastes centred on a point and falls back to an editable layer', () => {
    copyElements(['a']) // 2 x 2 at 0,0
    setLayerLocked('L2', true)
    useEditorStore.getState().setActiveLayerId('L2') // locked: goes to topmost editable layer
    const [id] = pasteElements({ x: 10, y: 10 })
    expect(ids(0)).toContain(id)
    expect(layers()[0].elements.find((e) => e.id === id)).toMatchObject({ x: 9, y: 9 })
  })
  it('does nothing with an empty clipboard or when every layer is locked', () => {
    noStep(() => expect(pasteElements()).toEqual([]))
    copyElements(['a'])
    setLayerLocked('L1', true)
    setLayerLocked('L2', true)
    noStep(() => expect(pasteElements()).toEqual([]))
  })
})

describe('layers', () => {
  it('addLayer puts a new layer on top', () => {
    const id = oneStep(() => addLayer())
    expect(layers().at(-1)).toMatchObject({ id, name: 'Warstwa 3', visible: true, locked: false })
  })
  it('renameLayer trims and rejects empty names', () => {
    oneStep(() => renameLayer('L1', '  Tło  '))
    expect(layers()[0].name).toBe('Tło')
    noStep(() => expect(renameLayer('L1', '   ')).toBe(false))
    noStep(() => renameLayer('L1', 'Tło'))
  })
  it('deleteLayer removes the layer with its tokens and refuses the last layer', () => {
    useProjectStore.getState().updateProject((p) => {
      const s = p.scenes[0]
      s.map.layers[1].elements.push(createToken('enemy', { id: 'tk' }))
      s.encounter.entries = [{ id: 'e', ref: { kind: 'token', tokenId: 'tk' }, initiative: 1, rez: null }]
      s.encounter.activeEntryId = 'e'
    })
    valid()
    useProjectStore.temporal.getState().clear()
    oneStep(() => deleteLayer('L2'))
    expect(layers().map((l) => l.id)).toEqual(['L1'])
    expect(scene().encounter.entries).toEqual([])
    expect(scene().encounter.activeEntryId).toBeNull()
    noStep(() => expect(deleteLayer('L1')).toBe(false))
  })
  it('moveLayer swaps neighbours and stops at the ends', () => {
    oneStep(() => moveLayer('L1', 'up'))
    expect(layers().map((l) => l.id)).toEqual(['L2', 'L1'])
    noStep(() => moveLayer('L1', 'up'))
    oneStep(() => moveLayer('L1', 'down'))
    noStep(() => moveLayer('L1', 'down'))
  })
  it('toggles visibility and lock', () => {
    oneStep(() => setLayerVisible('L1', false))
    oneStep(() => setLayerLocked('L2', true))
    expect(layers().map((l) => [l.visible, l.locked])).toEqual([
      [false, false],
      [true, true],
    ])
    noStep(() => setLayerVisible('L1', false))
  })
})

describe('undo', () => {
  it('one undo reverts a whole action', () => {
    duplicateElements(['a', 'b', 'c'], { x: 1, y: 1 })
    expect(ids(0)).toHaveLength(6)
    useProjectStore.temporal.getState().undo()
    expect(ids(0)).toEqual(['a', 'b', 'c'])
  })
})

const PNG = { mime: 'image/png' as const, dataUrl: 'data:image/png;base64,AAAA' }
const image = (id: string, assetId: string): ImageElement => ({
  id,
  type: 'image',
  x: 0,
  y: 0,
  rotation: 0,
  locked: false,
  hiddenFromPlayers: false,
  assetId,
  width: 4,
  height: 3,
})

describe('addImageElement', () => {
  it('stores the asset and the element in ONE step', () => {
    const id = oneStep(() => addImageElement(scene().id, 'L1', PNG, image('img', 'as1')))
    expect(id).toBe('img')
    expect(project().assets['as1']).toEqual(PNG)
    expect(ids(0)).toContain('img')
  })
  it('reuses an identical asset instead of storing it twice', () => {
    addImageElement(scene().id, 'L1', PNG, image('i1', 'as1'))
    addImageElement(scene().id, 'L1', PNG, image('i2', 'as2'))
    expect(Object.keys(project().assets)).toEqual(['as1'])
    const second = layers()[0].elements.find((e) => e.id === 'i2')
    expect(second?.type === 'image' && second.assetId).toBe('as1')
    valid()
  })
  it('refuses an unknown layer without adding the asset', () => {
    noStep(() => addImageElement(scene().id, 'nope', PNG, image('img', 'as1')))
    expect(project().assets).toEqual({})
  })
})

describe('asset garbage collection', () => {
  const other = { mime: 'image/png' as const, dataUrl: 'data:image/png;base64,BBBB' }
  beforeEach(() => {
    addImageElement(scene().id, 'L1', PNG, image('i1', 'as1'))
    addImageElement(scene().id, 'L2', other, image('i2', 'as2'))
    useProjectStore.temporal.getState().clear()
  })
  it('drops the asset of a deleted image in the same step', () => {
    oneStep(() => deleteElements(['i1']))
    expect(Object.keys(project().assets)).toEqual(['as2'])
  })
  it('keeps the asset while another element references it', () => {
    useProjectStore.getState().updateProject((p) => {
      p.scenes[0].map.layers[0].elements.push(image('i3', 'as1'))
    })
    oneStep(() => deleteElements(['i1']))
    expect(Object.keys(project().assets).sort()).toEqual(['as1', 'as2'])
  })
  it('keeps the asset while a card uses it', () => {
    useProjectStore.getState().updateProject((p) => {
      p.cards.push({ ...createCard('custom', 'Karta'), imageAssetId: 'as1' } as Card)
    })
    oneStep(() => deleteElements(['i1']))
    expect(project().assets['as1']).toBeDefined()
  })
  it('collects assets of a deleted layer too', () => {
    oneStep(() => deleteLayer('L2'))
    expect(Object.keys(project().assets)).toEqual(['as1'])
  })
  it('restores the asset on undo', () => {
    deleteElements(['i1'])
    useProjectStore.temporal.getState().undo()
    expect(project().assets['as1']).toBeDefined()
    valid()
  })
})
