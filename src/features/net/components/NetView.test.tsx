import { IDBFactory } from 'fake-indexeddb'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { createProject } from '@/model'
import type { Floor, FloorContent, Project } from '@/model'
import { closeDb } from '@/storage/db'
import { useCyberdeckStore } from '@/store/cyberdeckStore'
import { useProjectStore } from '@/store/projectStore'
import { useNetEditorStore } from '../netEditorStore'
import { NetView } from './NetView'

const f = (id: string, parentId: string | null, contents: FloorContent[] = []): Floor => ({ id, parentId, contents })

function load(floors: Floor[], tweak?: (p: Project) => void): void {
  const p = createProject('Test')
  p.scenes[0].net.floors = floors
  tweak?.(p)
  useProjectStore.setState({ project: p, status: 'ready' })
  useProjectStore.temporal.getState().clear()
}

const renderView = () =>
  render(
    <TooltipProvider>
      <NetView />
    </TooltipProvider>,
  )

/** A wide, fine-pointer screen: the side panel is a column, not a sheet. */
function stubDesktop(): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: query.includes('min-width'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  })
}

afterEach(() => {
  Reflect.deleteProperty(window, 'matchMedia')
})

beforeEach(() => {
  stubDesktop()
  closeDb()
  globalThis.indexedDB = new IDBFactory()
  useCyberdeckStore.setState({ cards: [], status: 'loading', invalid: [], loadError: null })
  useNetEditorStore.getState().reset()
})

describe('NetView', () => {
  it('shows the empty state and creates the lobby', async () => {
    const user = userEvent.setup()
    load([])
    renderView()
    expect(screen.getByText('Pusta architektura')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Dodaj Lobby/ }))
    expect(await screen.findByRole('group', { name: 'Piętro 1' })).toBeInTheDocument()
    expect(screen.queryByText('Pusta architektura')).not.toBeInTheDocument()
    expect(useProjectStore.temporal.getState().pastStates).toHaveLength(1)
  })

  it('renders a tree with branch labels, lobby tags and connectors', () => {
    load([f('a', null), f('b', 'a'), f('c', 'b'), f('d', 'b')])
    renderView()
    for (const label of ['Piętro 1', 'Piętro 2', 'Piętro 3', 'Piętro 3B']) {
      expect(screen.getByRole('group', { name: label })).toBeInTheDocument()
    }
    expect(screen.getAllByText('Lobby')).toHaveLength(2)
    expect(screen.getAllByTestId('net-connector')).toHaveLength(3)
    expect(screen.getByTestId('floor-count')).toHaveTextContent('4 piętra')
  })

  it('shows contents with their summary, ICE rows on the ice fill', () => {
    load([f('a', null, [{ id: 'p', type: 'password', dv: 8 }, { id: 'i', type: 'blackIce', cardId: 'k' }])], (p) => {
      p.cards.push({
        id: 'k',
        type: 'blackIce',
        name: 'Kraken',
        subtype: '',
        stats: { per: 6, spd: 2, atk: 8, def: 4, rez: 30, interface: null, netActions: null, combatValue: null },
        effect: '',
        price: '1000 ed',
        imageAssetId: null,
        source: 'book',
      })
    })
    renderView()
    expect(screen.getByRole('button', { name: /Hasło · PT 8/ })).toBeInTheDocument()
    const ice = screen.getByRole('button', { name: /Kraken/ })
    expect(ice.className).toContain('bg-ice')
  })

  it('selects a floor on click and edits its contents in the panel', async () => {
    const user = userEvent.setup()
    load([f('a', null), f('b', 'a'), f('c', 'b')])
    renderView()
    expect(screen.getByTestId('floor-panel-empty')).toBeInTheDocument()
    await user.click(within(screen.getByRole('group', { name: 'Piętro 2' })).getAllByRole('button')[0])
    const panel = await screen.findByTestId('floor-panel')
    expect(within(panel).getByRole('heading', { name: /Piętro 2/ })).toBeInTheDocument()
    await user.click(within(panel).getByRole('button', { name: 'Hasło' }))
    expect(await within(screen.getByRole('group', { name: 'Piętro 2' })).findByText('Hasło · PT 8')).toBeInTheDocument()
    await user.click(within(panel).getByRole('checkbox', { name: 'Odsłonięte graczom' }))
    await waitFor(() => expect(useProjectStore.getState().project?.scenes[0].reveal.floorIds).toEqual(['b']))
  })

  it('counts the hints on the tab and lists them', async () => {
    const user = userEvent.setup()
    load([f('a', null), f('b', 'a')])
    renderView()
    const badge = screen.getByTestId('hints-badge')
    expect(Number(badge.textContent)).toBeGreaterThan(0)
    await user.click(screen.getByRole('tab', { name: /Uwagi/ }))
    expect(await screen.findByText(/Za mało pięter/)).toBeInTheDocument()
  })

  it('deletes a floor through the confirmation dialog', async () => {
    const user = userEvent.setup()
    load([f('a', null), f('b', 'a'), f('c', 'b')])
    renderView()
    const card = screen.getByRole('group', { name: 'Piętro 2' })
    within(card).getAllByRole('button')[0].focus()
    await user.keyboard('{Delete}')
    const dialog = await screen.findByRole('dialog', { name: /Usuń piętro 2/ })
    await user.click(within(dialog).getByRole('radio', { name: /Tylko to piętro/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Usuń' }))
    await waitFor(() => expect(useProjectStore.getState().project?.scenes[0].net.floors).toHaveLength(2))
    expect(screen.queryByRole('group', { name: 'Piętro 3' })).not.toBeInTheDocument()
  })
  it('generates an architecture: preview, log, confirm replacement, one undo step', async () => {
    const user = userEvent.setup()
    load([f('a', null), f('b', 'a'), f('c', 'b')])
    renderView()
    await user.click(screen.getByRole('button', { name: /Generuj…/ }))
    const dialog = await screen.findByRole('dialog', { name: /Generator architektury/ })
    expect(within(dialog).getByRole('button', { name: 'Zastosuj' })).toBeDisabled()
    const seed = within(dialog).getByLabelText('Seed')
    await user.clear(seed)
    await user.type(seed, 'test-seed')
    await user.selectOptions(within(dialog).getByLabelText('Poziom trudności generatora'), 'advanced')
    await user.click(within(dialog).getByRole('button', { name: /Losuj/ }))
    const preview = await within(dialog).findByTestId('generate-preview')
    expect(within(preview).getAllByRole('listitem').length).toBeGreaterThanOrEqual(3)
    expect(within(dialog).getByText(/Krok 3: dopasuj/)).toBeInTheDocument()
    expect(within(dialog).getByTestId('generate-log').textContent).toMatch(/3k6 = /)
    await user.click(within(dialog).getByRole('button', { name: 'Zastosuj' }))
    const confirm = await screen.findByRole('alertdialog')
    expect(within(confirm).getByText(/Zastąpić obecną architekturę \(3 piętra\)/)).toBeInTheDocument()
    await user.click(within(confirm).getByRole('button', { name: 'Zastąp' }))
    await waitFor(() => expect(useProjectStore.getState().project?.scenes[0].net.difficulty).toBe('advanced'))
    expect(useProjectStore.temporal.getState().pastStates).toHaveLength(1)
    expect(useProjectStore.getState().project?.scenes[0].net.floors.length).toBeGreaterThanOrEqual(3)
    expect(screen.queryByRole('dialog', { name: /Generator architektury/ })).not.toBeInTheDocument()
  })

  it('applies directly on an empty architecture (no confirmation)', async () => {
    const user = userEvent.setup()
    load([])
    renderView()
    await user.click(screen.getAllByRole('button', { name: /Generuj…/ })[0])
    const dialog = await screen.findByRole('dialog', { name: /Generator architektury/ })
    await user.click(within(dialog).getByRole('button', { name: /Losuj/ }))
    await user.click(await within(dialog).findByRole('button', { name: 'Zastosuj' }))
    await waitFor(() => expect(useProjectStore.getState().project?.scenes[0].net.floors.length).toBeGreaterThanOrEqual(3))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })
})

describe('NetView: links with map devices', () => {
  const node: FloorContent = { id: 'n1', type: 'controlNode', dv: 8, name: 'Brama' }
  const dev = (id: string, label: string, nodeRef: { floorId: string; contentId: string } | null) => ({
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
  /** Selection made before the view mounts (the view binds the scene on mount, which clears a foreign one). */
  const selectNode = () => {
    const p = useProjectStore.getState().project as Project
    useNetEditorStore.getState().bindScene(`${p.id}/${p.scenes[0].id}`)
    useNetEditorStore.getState().selectFloor('a', 'n1')
  }
  const withDevices = (p: Project) => {
    p.scenes[0].map.layers[0].elements = [
      dev('d1', 'Kamera A', { floorId: 'a', contentId: 'n1' }),
      dev('d2', 'Wieża', null),
    ]
  }

  it('shows a link count badge on the control node row', () => {
    load([f('a', null, [node]), f('b', 'a'), f('c', 'b')], withDevices)
    renderView()
    expect(screen.getByTestId('node-link-badge')).toHaveTextContent('1')
  })

  it('lists linked devices in the panel, unlinks one and links another', async () => {
    const user = userEvent.setup()
    load([f('a', null, [node]), f('b', 'a'), f('c', 'b')], withDevices)
    selectNode()
    renderView()
    const links = await screen.findByTestId('node-links')
    expect(within(links).getByText('Kamera A')).toBeInTheDocument()
    await user.selectOptions(within(links).getByLabelText('Powiąż urządzenie'), 'd2')
    const els = () => useProjectStore.getState().project?.scenes[0].map.layers[0].elements ?? []
    expect(els().map((e) => (e.type === 'device' ? e.nodeRef?.contentId ?? null : 'x'))).toEqual(['n1', 'n1'])
    expect(useProjectStore.temporal.getState().pastStates).toHaveLength(1)
    await user.click(within(links).getByRole('button', { name: 'Odłącz: Kamera A' }))
    expect(els().map((e) => (e.type === 'device' ? e.nodeRef?.contentId ?? null : 'x'))).toEqual([null, 'n1'])
    expect(screen.queryByTestId('node-link-badge')).toBeInTheDocument()
  })

  it('without devices on the map the panel says so and there is no badge', async () => {
    load([f('a', null, [node]), f('b', 'a'), f('c', 'b')])
    selectNode()
    renderView()
    expect(await screen.findByText('Brak urządzeń na mapie.')).toBeInTheDocument()
    expect(screen.queryByTestId('node-link-badge')).not.toBeInTheDocument()
  })
})
