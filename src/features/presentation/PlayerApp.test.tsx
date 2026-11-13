import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createCard, createFloor, createProject, createToken } from '@/model'
import { createMemoryHub } from './memoryTransport'
import { parseMessage } from './messages'
import { buildPlayerState } from './playerState'
import PlayerApp from './PlayerApp'
import { isPlayerPath } from './route'

// Konva cannot render in jsdom.
vi.mock('./PlayerMapView', () => ({
  PlayerMapView: ({ state }: { state: { sceneName: string; map: { elements: unknown[] } } }) => (
    <div data-testid="map">
      {state.sceneName}:{state.map.elements.length}
    </div>
  ),
}))

beforeEach(() => {
  window.localStorage.clear()
})

function gmState() {
  const project = createProject('Test')
  const scene = project.scenes[0]
  scene.name = 'Magazyn'
  scene.map.layers[0].elements = [createToken('player', { id: 'pl', label: 'Ja', hp: { current: 5, max: 9 } }), createToken('enemy', { id: 'foe', label: 'Strażnik' })]
  const ice = createCard('blackIce', 'Kraken')
  ice.stats.rez = 15
  project.cards = [ice]
  const root = { ...createFloor(null), id: 'f1', contents: [{ id: 'i1', type: 'blackIce' as const, cardId: ice.id }, { id: 'p1', type: 'password' as const, dv: 8 }] }
  scene.net.floors = [root]
  scene.reveal.floorIds = ['f1']
  scene.encounter.entries = [
    { id: 'e1', ref: { kind: 'token', tokenId: 'pl' }, initiative: 14, rez: null },
    { id: 'e2', ref: { kind: 'token', tokenId: 'foe' }, initiative: 9, rez: null },
  ]
  scene.encounter.activeEntryId = 'e1'
  const state = buildPlayerState(project, scene.id)
  if (!state) throw new Error('no state')
  return state
}

describe('route', () => {
  it('recognises /player only', () => {
    expect(isPlayerPath('/player')).toBe(true)
    expect(isPlayerPath('/player/')).toBe(true)
    expect(isPlayerPath('/')).toBe(false)
    expect(isPlayerPath('/players')).toBe(false)
    expect(isPlayerPath('/player/x')).toBe(false)
  })
})

describe('PlayerApp', () => {
  it('goes join screen -> waiting -> map, and the tabs show the net and the fight', async () => {
    const user = userEvent.setup()
    const hub = createMemoryHub()
    const gm = hub.connect()
    const fromPlayer: unknown[] = []
    gm.subscribe((raw) => fromPlayer.push(raw))

    render(<PlayerApp makeTransport={() => hub.connect()} />)

    // join
    expect(screen.getByRole('heading', { name: 'Dołącz do sesji' })).toBeInTheDocument()
    const join = screen.getByRole('button', { name: 'Dołącz' })
    expect(join).toBeDisabled()
    await user.type(screen.getByLabelText('Twoje imię'), 'Kasia')
    await user.click(screen.getByRole('radio', { name: 'Zieleń' }))
    await user.click(join)

    // waiting; the player announced itself and asked for the state
    expect(screen.getByText('Czekam na MG…')).toBeInTheDocument()
    const messages = fromPlayer.map(parseMessage)
    expect(messages.some((m) => m?.t === 'hello' && m.peer.name === 'Kasia' && m.peer.color === '#6BBF59')).toBe(true)
    expect(messages.some((m) => m?.t === 'requestState')).toBe(true)
    // the profile is remembered
    expect(JSON.parse(window.localStorage.getItem('cpred-netmap-player') ?? '{}')).toEqual({ name: 'Kasia', color: '#6BBF59' })
    // the player never sends anything but presence messages
    expect(messages.every((m) => m && ['hello', 'presence', 'requestState', 'bye', 'cursor', 'viewport', 'laser'].includes(m.t))).toBe(true)

    // junk is ignored, a valid state shows the map
    act(() => gm.send({ t: 'state', state: { v: 1 } }))
    expect(screen.getByText('Czekam na MG…')).toBeInTheDocument()
    act(() => gm.send({ t: 'state', state: gmState() }))
    expect(await screen.findByTestId('map')).toHaveTextContent('Magazyn:2')

    // net tab: the revealed floor with its contents and the ICE stats
    await user.click(screen.getByRole('tab', { name: 'Sieć' }))
    expect(screen.getByTestId('player-floor')).toBeInTheDocument()
    expect(screen.getByText('Kraken')).toBeInTheDocument()
    expect(screen.getByText(/Hasło · PT 8/)).toBeInTheDocument()

    // combat tab: round, order, HP only where allowed
    await user.click(screen.getByRole('tab', { name: 'Walka' }))
    expect(screen.getByText('Runda 1')).toBeInTheDocument()
    expect(screen.getByText('Ja')).toBeInTheDocument()
    expect(screen.getByText('5 / 9')).toBeInTheDocument()
    expect(screen.getByText('Strażnik')).toBeInTheDocument()

    // freeze badge
    act(() => gm.send({ t: 'freeze', frozen: true }))
    expect(screen.getByText('Widok wstrzymany przez MG')).toBeInTheDocument()
    act(() => gm.send({ t: 'freeze', frozen: false }))
    expect(screen.queryByText('Widok wstrzymany przez MG')).not.toBeInTheDocument()
  })

  it('joins straight away with a remembered profile and announces the view it is in', async () => {
    window.localStorage.setItem('cpred-netmap-player', JSON.stringify({ name: 'Marek', color: '#F28C28' }))
    const user = userEvent.setup()
    const hub = createMemoryHub()
    const gm = hub.connect()
    const seen: ReturnType<typeof parseMessage>[] = []
    gm.subscribe((raw) => seen.push(parseMessage(raw)))
    render(<PlayerApp makeTransport={() => hub.connect()} />)
    expect(screen.getByText('Czekam na MG…')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Sieć' }))
    expect(seen.some((m) => m?.t === 'presence' && m.view === 'net' && m.peer.name === 'Marek')).toBe(true)
  })

  it('lets the player change a remembered name and colour', async () => {
    window.localStorage.setItem('cpred-netmap-player', JSON.stringify({ name: 'Marek', color: '#F28C28' }))
    const user = userEvent.setup()
    render(<PlayerApp makeTransport={() => null} />)
    await user.click(screen.getByRole('button', { name: /Zmień imię i kolor/ }))
    expect(screen.getByRole('heading', { name: 'Zmień imię i kolor' })).toBeInTheDocument()
    expect(screen.getByLabelText('Twoje imię')).toHaveValue('Marek')

    // cancel keeps the old profile
    await user.click(screen.getByRole('button', { name: 'Anuluj' }))
    expect(screen.getByRole('button', { name: /teraz: Marek/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Zmień imię i kolor/ }))
    await user.clear(screen.getByLabelText('Twoje imię'))
    await user.type(screen.getByLabelText('Twoje imię'), 'Zuza')
    await user.click(screen.getByRole('button', { name: 'Zapisz' }))
    expect(screen.getByRole('button', { name: /teraz: Zuza/ })).toBeInTheDocument()
    expect(JSON.parse(window.localStorage.getItem('cpred-netmap-player') ?? '{}').name).toBe('Zuza')
  })

  it('tells the player when there is no wire', async () => {
    window.localStorage.setItem('cpred-netmap-player', JSON.stringify({ name: 'Marek', color: '#F28C28' }))
    render(<PlayerApp makeTransport={() => null} />)
    expect(await screen.findByText('Brak łączności')).toBeInTheDocument()
  })

  it('works when localStorage is blocked', async () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    render(<PlayerApp makeTransport={() => null} />)
    expect(screen.getByRole('heading', { name: 'Dołącz do sesji' })).toBeInTheDocument()
    spy.mockRestore()
  })
})
