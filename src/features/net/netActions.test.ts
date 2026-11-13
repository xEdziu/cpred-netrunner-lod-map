import { beforeEach, describe, expect, it } from 'vitest'
import { createCard, createDevice, createProject, projectSchema } from '@/model'
import type { Floor, FloorContent, LibraryCard, Project, Scene } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import {
  addContent,
  addBranch,
  addFloorBelow,
  addFloorIceToEncounter,
  addRootFloor,
  applyDifficultyDv,
  canDelete,
  deleteFloor,
  deleteImpact,
  moveContent,
  moveFloor,
  placeLibraryCard,
  removeContent,
  setDifficulty,
  toggleFloorRevealed,
  updateContent,
} from './netActions'

const project = (): Project => useProjectStore.getState().project as Project
const scene = (): Scene => project().scenes[0]
const floors = (): Floor[] => scene().net.floors
const steps = () => useProjectStore.temporal.getState().pastStates.length
const ids = () => floors().map((f) => f.id)
const parentOf = (id: string) => floors().find((f) => f.id === id)?.parentId

/** The action changes the project in exactly one undo step and keeps it schema-valid. */
function oneStep<T>(fn: () => T): T {
  const before = steps()
  const out = fn()
  expect(steps()).toBe(before + 1)
  expect(projectSchema.safeParse(project()).success).toBe(true)
  return out
}

function noStep(fn: () => void): void {
  const before = steps()
  const projectBefore = project()
  fn()
  expect(steps()).toBe(before)
  expect(project()).toBe(projectBefore)
}

const f = (id: string, parentId: string | null, contents: FloorContent[] = []): Floor => ({ id, parentId, contents })

const libraryCard = (type: LibraryCard['type'], extra: Partial<LibraryCard> = {}): LibraryCard => ({
  ...createCard(type, 'Żmija'),
  imageAssetId: null,
  image: null,
  hidden: false,
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...extra,
})

function setFloors(list: Floor[]): void {
  useProjectStore.getState().updateProject((d) => {
    d.scenes[0].net.floors = list
  })
  useProjectStore.temporal.getState().clear()
}

beforeEach(() => {
  const p = createProject('Test')
  const s = p.scenes[0]
  // r → a → b → (c → d), (e)
  s.net.floors = [f('r', null), f('a', 'r'), f('b', 'a'), f('c', 'b'), f('e', 'b'), f('d', 'c')]
  useProjectStore.setState({ project: p, status: 'ready' })
  useProjectStore.temporal.getState().clear()
})

describe('floors', () => {
  it('creates a root only for an empty architecture', () => {
    noStep(() => expect(addRootFloor()).toBeNull())
    setFloors([])
    const id = oneStep(() => addRootFloor())
    expect(floors()).toEqual([{ id, parentId: null, contents: [] }])
  })

  it('inserts a floor below, between a floor and its former first child', () => {
    const id = oneStep(() => addFloorBelow('b')) as string
    expect(parentOf(id)).toBe('b')
    expect(parentOf('c')).toBe(id)
    expect(parentOf('e')).toBe('b') // the other branch stays put
    const siblings = floors().filter((x) => x.parentId === 'b').map((x) => x.id)
    expect(siblings).toEqual([id, 'e']) // new floor is the first child → trunk continues
  })

  it('appends a leaf below a floor without children', () => {
    const id = oneStep(() => addFloorBelow('d')) as string
    expect(parentOf(id)).toBe('d')
  })

  it('adds a branch as the last child, never in the lobby', () => {
    const id = oneStep(() => addBranch('b')) as string
    expect(floors().filter((x) => x.parentId === 'b').map((x) => x.id)).toEqual(['c', 'e', id])
    noStep(() => expect(addBranch('r')).toBeNull())
    noStep(() => expect(addBranch('a')).toBeNull())
    noStep(() => expect(addBranch('nope')).toBeNull())
  })

  it('moves a floor among its siblings', () => {
    oneStep(() => moveFloor('e', 'up'))
    expect(floors().filter((x) => x.parentId === 'b').map((x) => x.id)).toEqual(['e', 'c'])
    noStep(() => expect(moveFloor('e', 'up')).toBe(false))
    noStep(() => expect(moveFloor('r', 'down')).toBe(false))
    oneStep(() => moveFloor('e', 'down'))
    expect(floors().filter((x) => x.parentId === 'b').map((x) => x.id)).toEqual(['c', 'e'])
  })

  it('toggles the reveal flag', () => {
    oneStep(() => toggleFloorRevealed('a'))
    expect(scene().reveal.floorIds).toEqual(['a'])
    noStep(() => expect(toggleFloorRevealed('a', true)).toBe(false))
    oneStep(() => toggleFloorRevealed('a'))
    expect(scene().reveal.floorIds).toEqual([])
    noStep(() => expect(toggleFloorRevealed('nope')).toBe(false))
  })
})

describe('deleteFloor', () => {
  function wire() {
    const card = createCard('blackIce', 'LOD')
    const node: FloorContent = { id: 'node', type: 'controlNode', dv: 8, name: 'Kamery' }
    const lod: FloorContent = { id: 'lod', type: 'blackIce', cardId: card.id }
    useProjectStore.getState().updateProject((draft) => {
      draft.cards.push(card)
      const s = draft.scenes[0]
      s.net.floors.find((x) => x.id === 'c')?.contents.push(node, lod)
      s.net.floors.find((x) => x.id === 'e')?.contents.push({ id: 'pw', type: 'password', dv: 8 })
      s.reveal.floorIds = ['c', 'd', 'e']
      s.encounter.entries.push({
        id: 'en1',
        ref: { kind: 'netContent', floorId: 'c', contentId: 'lod' },
        initiative: 5,
        rez: { current: 10, max: 10 },
      })
      s.encounter.activeEntryId = 'en1'
      s.map.layers[0].elements.push(createDevice({ id: 'dev', nodeRef: { floorId: 'c', contentId: 'node' } }))
    })
    useProjectStore.temporal.getState().clear()
  }
  const device = () => {
    const el = scene().map.layers[0].elements.find((e) => e.id === 'dev')
    return el?.type === 'device' ? el : undefined
  }

  it('removes the subtree and cleans reveal, encounter and device links', () => {
    wire()
    oneStep(() => deleteFloor('c', 'subtree'))
    expect(ids()).toEqual(['r', 'a', 'b', 'e'])
    expect(scene().reveal.floorIds).toEqual(['e'])
    expect(scene().encounter.entries).toEqual([])
    expect(scene().encounter.activeEntryId).toBeNull()
    expect(device()?.nodeRef).toBeNull()
    expect(project().cards).toHaveLength(1) // cards are kept
  })

  it('lifts the children to the parent and takes their place among the siblings', () => {
    wire()
    oneStep(() => deleteFloor('c', 'lift'))
    expect(ids().sort()).toEqual(['a', 'b', 'd', 'e', 'r'])
    expect(parentOf('d')).toBe('b')
    expect(floors().filter((x) => x.parentId === 'b').map((x) => x.id)).toEqual(['d', 'e'])
    expect(scene().reveal.floorIds).toEqual(['d', 'e'])
    expect(scene().encounter.entries).toEqual([])
    expect(device()?.nodeRef).toBeNull()
  })

  it('hands the root over when lifting a root with one child, refuses with several', () => {
    oneStep(() => deleteFloor('r', 'lift'))
    expect(parentOf('a')).toBeNull()
    expect(floors().filter((x) => x.parentId === null)).toHaveLength(1)
    setFloors([f('r', null), f('a', 'r'), f('b', 'r')])
    expect(canDelete(scene(), 'r', 'lift')).toBe(false)
    noStep(() => expect(deleteFloor('r', 'lift')).toBe(false))
    oneStep(() => deleteFloor('r', 'subtree'))
    expect(floors()).toEqual([])
  })

  it('reports what a deletion would take along', () => {
    wire()
    expect(deleteImpact(scene(), 'c', 'subtree')).toEqual({ floors: 2, contents: 2, devices: 1, encounterEntries: 1 })
    expect(deleteImpact(scene(), 'c', 'lift')).toEqual({ floors: 1, contents: 2, devices: 1, encounterEntries: 1 })
    expect(deleteImpact(scene(), 'e', 'subtree')).toEqual({ floors: 1, contents: 1, devices: 0, encounterEntries: 0 })
  })

  it('ignores an unknown floor', () => {
    noStep(() => expect(deleteFloor('nope', 'subtree')).toBe(false))
  })
})

describe('contents', () => {
  it('adds typed items with the difficulty DV by default', () => {
    setDifficulty('advanced')
    const pw = addContent('a', 'password')
    const file = addContent('a', 'file', { name: 'Raport', dv: 6 })
    const note = addContent('a', 'note', { text: 'Uwaga' })
    expect(floors().find((x) => x.id === 'a')?.contents).toEqual([
      { id: pw, type: 'password', dv: 12 },
      { id: file, type: 'file', dv: 6, name: 'Raport', note: '' },
      { id: note, type: 'note', text: 'Uwaga' },
    ])
    expect(projectSchema.safeParse(project()).success).toBe(true)
  })

  it('is one undo step per item and refuses unknown floors and card-less ICE', () => {
    oneStep(() => addContent('a', 'controlNode'))
    noStep(() => expect(addContent('nope', 'password')).toBeNull())
    noStep(() => expect(addContent('a', 'blackIce')).toBeNull())
    noStep(() => expect(addContent('a', 'demon', { cardId: 'missing' })).toBeNull())
  })

  it('adds ICE for a project card of the right type only', () => {
    const ice = createCard('blackIce', 'Kraken')
    useProjectStore.getState().updateProject((d) => void d.cards.push(ice))
    noStep(() => expect(addContent('a', 'demon', { cardId: ice.id })).toBeNull())
    const id = oneStep(() => addContent('a', 'blackIce', { cardId: ice.id }))
    expect(id).not.toBeNull()
  })

  it('updates fields by type and clamps the DV', () => {
    const pw = addContent('a', 'password') as string
    const file = addContent('a', 'file') as string
    useProjectStore.temporal.getState().clear()
    oneStep(() => updateContent('a', pw, { dv: 99 }))
    expect(floors()[1].contents[0]).toMatchObject({ dv: 30 })
    oneStep(() => updateContent('a', file, { name: 'N', note: 'M', dv: 10 }))
    expect(floors()[1].contents[1]).toMatchObject({ name: 'N', note: 'M', dv: 10 })
    noStep(() => expect(updateContent('a', pw, { name: 'ignored' })).toBe(false))
    noStep(() => expect(updateContent('a', 'nope', { dv: 1 })).toBe(false))
  })

  it('removes an item together with its combat entry and device link', () => {
    const card = createCard('demon', 'Ifryt')
    useProjectStore.getState().updateProject((d) => {
      d.cards.push(card)
      d.scenes[0].net.floors[1].contents.push({ id: 'dm', type: 'demon', cardId: card.id }, { id: 'nd', type: 'controlNode', dv: 8, name: '' })
      d.scenes[0].encounter.entries.push({
        id: 'en',
        ref: { kind: 'netContent', floorId: 'a', contentId: 'dm' },
        initiative: 3,
        rez: { current: 1, max: 1 },
      })
      d.scenes[0].map.layers[0].elements.push(createDevice({ id: 'dev', nodeRef: { floorId: 'a', contentId: 'nd' } }))
    })
    useProjectStore.temporal.getState().clear()
    oneStep(() => removeContent('a', 'dm'))
    expect(scene().encounter.entries).toEqual([])
    oneStep(() => removeContent('a', 'nd'))
    const dev = scene().map.layers[0].elements.find((e) => e.id === 'dev')
    expect(dev?.type === 'device' && dev.nodeRef).toBeNull()
    noStep(() => expect(removeContent('a', 'dm')).toBe(false))
  })

  it('reorders within a floor and moves to another floor, carrying the links', () => {
    useProjectStore.getState().updateProject((d) => {
      d.scenes[0].net.floors[1].contents.push(
        { id: 'x', type: 'controlNode', dv: 8, name: '' },
        { id: 'y', type: 'password', dv: 8 },
      )
      d.scenes[0].map.layers[0].elements.push(createDevice({ id: 'dev', nodeRef: { floorId: 'a', contentId: 'x' } }))
    })
    useProjectStore.temporal.getState().clear()
    oneStep(() => moveContent('a', 'x', { direction: 'down' }))
    expect(floors()[1].contents.map((c) => c.id)).toEqual(['y', 'x'])
    noStep(() => expect(moveContent('a', 'x', { direction: 'down' })).toBe(false))
    oneStep(() => moveContent('a', 'x', { floorId: 'e' }))
    expect(floors().find((x) => x.id === 'e')?.contents.map((c) => c.id)).toEqual(['x'])
    const dev = scene().map.layers[0].elements.find((e) => e.id === 'dev')
    expect(dev?.type === 'device' && dev.nodeRef).toEqual({ floorId: 'e', contentId: 'x' })
    noStep(() => expect(moveContent('e', 'x', { floorId: 'e' })).toBe(false))
  })
})

describe('difficulty', () => {
  it('changes the level without touching existing DV, and applies it on request', () => {
    addContent('a', 'password')
    addContent('b', 'file', { dv: 6 })
    useProjectStore.temporal.getState().clear()
    oneStep(() => setDifficulty('uncommon'))
    expect(floors()[1].contents[0]).toMatchObject({ dv: 8 })
    noStep(() => expect(setDifficulty('uncommon')).toBe(false))
    oneStep(() => applyDifficultyDv())
    expect(floors()[1].contents[0]).toMatchObject({ dv: 10 })
    expect(floors()[2].contents[0]).toMatchObject({ dv: 10 })
    noStep(() => expect(applyDifficultyDv()).toBe(false))
  })
})

describe('placeLibraryCard', () => {
  const image = { mime: 'image/png' as const, dataUrl: 'data:image/png;base64,AAAA' }

  it('copies the card and its image into the project once', () => {
    const card = libraryCard('blackIce', { image, hidden: true })
    const first = oneStep(() => placeLibraryCard('a', card))
    const second = oneStep(() => placeLibraryCard('b', card))
    expect(first.ok && second.ok).toBe(true)
    expect(project().cards).toHaveLength(1)
    const copy = project().cards[0]
    expect(copy).toMatchObject({ id: card.id, type: 'blackIce', name: 'Żmija' })
    expect(copy).not.toHaveProperty('image')
    expect(copy).not.toHaveProperty('hidden')
    expect(Object.keys(project().assets)).toHaveLength(1)
    expect(project().assets[copy.imageAssetId as string].dataUrl).toBe(image.dataUrl)
    expect(floors().find((x) => x.id === 'a')?.contents[0]).toMatchObject({ type: 'blackIce', cardId: card.id })
  })

  it('shares an identical image between different cards', () => {
    placeLibraryCard('a', libraryCard('blackIce', { image }))
    placeLibraryCard('a', libraryCard('demon', { image }))
    expect(project().cards).toHaveLength(2)
    expect(Object.keys(project().assets)).toHaveLength(1)
  })

  it('keeps a card without an image imageless and places demons', () => {
    const result = oneStep(() => placeLibraryCard('a', libraryCard('demon')))
    expect(result.ok).toBe(true)
    expect(project().cards[0].imageAssetId).toBeNull()
  })

  it('rejects programs and other card types, and unknown floors', () => {
    for (const type of ['program', 'floor', 'custom'] as const) {
      noStep(() => {
        const result = placeLibraryCard('a', libraryCard(type))
        expect(result).toEqual({ ok: false, reason: 'Na piętrze można umieścić tylko Czarny LOD albo Demona' })
      })
    }
    noStep(() => expect(placeLibraryCard('nope', libraryCard('blackIce')).ok).toBe(false))
  })
})

describe('addFloorIceToEncounter', () => {
  it('adds every LOD of the floor not yet fighting, each above the previous, in one step', () => {
    const a = createCard('blackIce', 'A')
    const b = createCard('demon', 'B')
    a.stats.rez = 15
    useProjectStore.getState().updateProject((d) => {
      d.cards.push(a, b)
      d.scenes[0].net.floors[1].contents.push(
        { id: 'i1', type: 'blackIce', cardId: a.id },
        { id: 'i2', type: 'demon', cardId: b.id },
        { id: 'n', type: 'note', text: '' },
      )
      d.scenes[0].encounter.entries.push({
        id: 'old',
        ref: { kind: 'netContent', floorId: 'a', contentId: 'i2' },
        initiative: 4,
        rez: { current: 1, max: 1 },
      })
    })
    useProjectStore.temporal.getState().clear()
    expect(oneStep(() => addFloorIceToEncounter('a'))).toBe(1)
    const entries = scene().encounter.entries
    expect(entries.map((e) => e.id)).toHaveLength(2)
    expect(entries[0].ref).toEqual({ kind: 'netContent', floorId: 'a', contentId: 'i1' })
    expect(entries[0]).toMatchObject({ initiative: 5, rez: { current: 15, max: 15 } })
    noStep(() => expect(addFloorIceToEncounter('a')).toBe(0))
  })
})
