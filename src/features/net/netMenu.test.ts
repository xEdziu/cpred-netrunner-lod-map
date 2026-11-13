import { describe, expect, it, vi } from 'vitest'
import { createCard, createProject } from '@/model'
import type { FloorContent, LibraryCard, Scene } from '@/model'
import { isAction, isSubmenu, type ActionItem, type MenuItem, type SubmenuItem } from '@/components/context-menu'
import { buildNetMenu, type NetMenuActions, type NetMenuContext } from './netMenu'

const lib = (type: LibraryCard['type'], name: string): LibraryCard => ({
  ...createCard(type, name),
  imageAssetId: null,
  image: null,
  hidden: false,
  updatedAt: '2026-01-01T00:00:00.000Z',
})

function sceneWith(contents: FloorContent[] = []): Scene {
  const scene = createProject('T').scenes[0]
  scene.net.floors = [
    { id: 'r', parentId: null, contents: [] },
    { id: 'a', parentId: 'r', contents: [] },
    { id: 'b', parentId: 'a', contents },
    { id: 'c', parentId: 'b', contents: [] },
  ]
  return scene
}

const noop = (): NetMenuActions => {
  const cache: Record<string, ReturnType<typeof vi.fn>> = {}
  return new Proxy({} as NetMenuActions, {
    get: (_t, key: string) => (cache[key] ??= vi.fn()),
  })
}

const labelsOf = (items: MenuItem[]): string[] =>
  items.filter((i) => 'label' in i).map((i) => (i as { label: string }).label)
const find = (items: MenuItem[], id: string): MenuItem | undefined => items.find((i) => 'id' in i && i.id === id)

function ctx(scene: Scene, extra: Partial<NetMenuContext> = {}): NetMenuContext {
  return { scene, libraryCards: [lib('blackIce', 'Kraken'), lib('demon', 'Ifryt')], actions: noop(), ...extra }
}

describe('floor menu', () => {
  it('offers the floor actions in order', () => {
    const items = buildNetMenu({ kind: 'floor', floorId: 'b' }, ctx(sceneWith()))
    expect(labelsOf(items)).toEqual([
      'Dodaj piętro poniżej',
      'Dodaj odgałęzienie',
      'Dodaj zawartość',
      'Odsłoń graczom',
      'Dodaj LOD-y z piętra do walki',
      'Przesuń w górę',
      'Przesuń w dół',
      'Przelosuj zawartość piętra',
      'Wygeneruj architekturę…',
      'Usuń piętro…',
    ])
  })

  it('disables the branch in the lobby and says why', () => {
    const items = buildNetMenu({ kind: 'floor', floorId: 'r' }, ctx(sceneWith()))
    const branch = find(items, 'add-branch') as ActionItem
    expect(branch.disabled).toBe(true)
    expect(branch.label).toMatch(/Lobby/)
  })

  it('lists library ICE and demons in submenus and places the picked card', () => {
    const actions = noop()
    const items = buildNetMenu({ kind: 'floor', floorId: 'b' }, ctx(sceneWith(), { actions }))
    const add = find(items, 'add-content') as SubmenuItem
    expect(labelsOf(add.items)).toEqual(['Hasło', 'Plik', 'Węzeł kontrolny', 'Notatka', 'Czarny LOD', 'Demon'])
    const ice = add.items.find((i) => isSubmenu(i) && i.id === 'add-blackIce') as SubmenuItem
    expect(labelsOf(ice.items)).toEqual(['Kraken'])
    ;(ice.items[0] as ActionItem).onSelect()
    expect(actions.placeCard).toHaveBeenCalledWith('b', expect.objectContaining({ name: 'Kraken' }))
  })

  it('shows a disabled placeholder when the library has no cards', () => {
    const items = buildNetMenu({ kind: 'floor', floorId: 'b' }, ctx(sceneWith(), { libraryCards: [] }))
    const add = find(items, 'add-content') as SubmenuItem
    const demon = add.items.find((i) => isSubmenu(i) && i.id === 'add-demon') as SubmenuItem
    expect(demon.items).toEqual([expect.objectContaining({ label: 'Brak kart w bibliotece', disabled: true })])
  })

  it('toggles the reveal label and the sibling moves', () => {
    const scene = sceneWith()
    scene.reveal.floorIds = ['c']
    scene.net.floors.push({ id: 'd', parentId: 'b', contents: [] })
    const items = buildNetMenu({ kind: 'floor', floorId: 'c' }, ctx(scene))
    expect((find(items, 'reveal') as ActionItem).label).toBe('Ukryj przed graczami')
    expect((find(items, 'move-up') as ActionItem).disabled).toBe(true)
    expect((find(items, 'move-down') as ActionItem).disabled).toBe(false)
  })
})

describe('content menu', () => {
  const ice: FloorContent = { id: 'i', type: 'blackIce', cardId: 'x' }
  const pw: FloorContent = { id: 'p', type: 'password', dv: 8 }

  it('offers combat only for ICE and demons', () => {
    const scene = sceneWith([ice, pw])
    const forIce = buildNetMenu({ kind: 'content', floorId: 'b', contentId: 'i' }, ctx(scene))
    const forPw = buildNetMenu({ kind: 'content', floorId: 'b', contentId: 'p' }, ctx(scene))
    expect(labelsOf(forIce)).toEqual(['Edytuj', 'Dodaj do walki', 'Przenieś na piętro', 'Usuń'])
    expect(labelsOf(forPw)).toEqual(['Edytuj', 'Przenieś na piętro', 'Usuń'])
  })

  it('disables „Dodaj do walki” once the ICE is fighting and lists the other floors to move to', () => {
    const scene = sceneWith([ice])
    scene.encounter.entries.push({
      id: 'e',
      ref: { kind: 'netContent', floorId: 'b', contentId: 'i' },
      initiative: 1,
      rez: { current: 1, max: 1 },
    })
    const items = buildNetMenu({ kind: 'content', floorId: 'b', contentId: 'i' }, ctx(scene))
    expect(find(items, 'to-fight')).toMatchObject({ disabled: true, label: 'Już w walce' })
    const move = items.find((i) => isSubmenu(i) && i.id === 'move-to') as SubmenuItem
    expect(labelsOf(move.items)).toEqual(['Piętro 1', 'Piętro 2', 'Piętro 4'])
    expect(items.filter(isAction).some((i) => i.id === 'remove' && i.destructive)).toBe(true)
  })
})

describe('control node menu', () => {
  const nodeContent: FloorContent = { id: 'n', type: 'controlNode', dv: 8, name: '' }
  const dev = (id: string, nodeRef: { floorId: string; contentId: string } | null, label = '') => ({
    id,
    type: 'device' as const,
    x: 0,
    y: 0,
    rotation: 0,
    locked: false,
    hiddenFromPlayers: false,
    kind: 'camera' as const,
    label,
    nodeRef,
  })

  it('has no link entries for other content', () => {
    const scene = sceneWith([{ id: 'p', type: 'password', dv: 8 }])
    const items = buildNetMenu({ kind: 'content', floorId: 'b', contentId: 'p' }, ctx(scene))
    expect(items.some((i) => 'id' in i && i.id === 'link-device')).toBe(false)
  })

  it('lists devices to link (marking links elsewhere) and the linked ones to show / unlink', () => {
    const scene = sceneWith([nodeContent])
    scene.net.floors[2].contents.push({ id: 'm', type: 'controlNode', dv: 6, name: '' })
    scene.map.layers[0].elements = [
      dev('d1', { floorId: 'b', contentId: 'n' }, 'Kamera A'),
      dev('d2', null, 'Wieża'),
      dev('d3', { floorId: 'b', contentId: 'm' }, 'Drzwi B'),
    ]
    const actions = noop()
    const items = buildNetMenu({ kind: 'content', floorId: 'b', contentId: 'n' }, ctx(scene, { actions }))
    const link = find(items, 'link-device') as SubmenuItem
    expect(labelsOf(link.items)).toEqual(['Wieża', 'Drzwi B (teraz: Piętro 3)'])
    ;(link.items[1] as ActionItem).onSelect()
    expect(actions.linkDevice).toHaveBeenCalledWith('d3', 'b', 'n')
    const show = find(items, 'show-device') as SubmenuItem
    expect(labelsOf(show.items)).toEqual(['Kamera A'])
    ;(show.items[0] as ActionItem).onSelect()
    expect(actions.showDevice).toHaveBeenCalledWith('d1')
    ;(find(items, 'unlink-all') as ActionItem).onSelect()
    expect(actions.unlinkAllDevices).toHaveBeenCalledWith('n')
  })

  it('disables linking without devices and hides show / unlink', () => {
    const scene = sceneWith([nodeContent])
    const items = buildNetMenu({ kind: 'content', floorId: 'b', contentId: 'n' }, ctx(scene))
    expect(find(items, 'link-device')).toMatchObject({ disabled: true })
    expect(find(items, 'show-device')).toBeUndefined()
    expect(find(items, 'unlink-all')).toBeUndefined()
  })
})
