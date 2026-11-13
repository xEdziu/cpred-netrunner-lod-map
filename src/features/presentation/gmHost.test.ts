import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createProject, createToken } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { getGmHost, startGmHost } from './gmHost'
import { createMemoryHub } from './memoryTransport'
import { parseMessage, type Message } from './messages'
import { usePresenceStore } from './presenceStore'
import { usePresentationStore } from './presentationStore'

const peer = { id: 'p1', name: 'Kasia', color: '#E4572E', role: 'player' as const }

beforeEach(() => {
  vi.useFakeTimers()
  const p = createProject('Test')
  p.scenes[0].map.layers[0].elements = [createToken('enemy', { id: 'foe', label: 'Strażnik', notes: 'SEKRET' })]
  useProjectStore.setState({ project: p, status: 'ready' })
  usePresentationStore.getState().reset()
  usePresenceStore.getState().reset()
})
afterEach(() => {
  vi.useRealTimers()
})

function connect() {
  const hub = createMemoryHub()
  const gmWire = hub.connect()
  const playerWire = hub.connect()
  const received: Message[] = []
  playerWire.subscribe((raw) => {
    const m = parseMessage(raw)
    if (m) received.push(m)
  })
  const stop = startGmHost(gmWire)
  return { playerWire, received, stop, states: () => received.filter((m) => m.t === 'state') }
}

describe('GM host', () => {
  it('answers a joining player with the filtered state and lists it as connected', () => {
    const { playerWire, received, stop, states } = connect()
    playerWire.send({ t: 'hello', peer, view: 'map' })
    expect(states()).toHaveLength(1)
    expect(received.some((m) => m.t === 'presence' && m.peer.id === 'gm')).toBe(true)
    expect(Object.keys(usePresenceStore.getState().peers)).toEqual(['p1'])
    expect(JSON.stringify(received)).not.toContain('SEKRET')
    stop()
  })

  it('publishes project edits (debounced) and honours freeze', () => {
    const { playerWire, stop, states } = connect()
    playerWire.send({ t: 'hello', peer, view: 'map' })
    const edit = (label: string) =>
      useProjectStore.getState().updateProject((draft) => {
        draft.scenes[0].map.layers[0].elements.push(createToken('player', { id: label, label }))
      })
    edit('one')
    vi.advanceTimersByTime(150)
    expect(states()).toHaveLength(2)

    usePresentationStore.getState().setFrozen(true)
    edit('two')
    vi.advanceTimersByTime(500)
    expect(states()).toHaveLength(2)

    usePresentationStore.getState().setFrozen(false)
    expect(states()).toHaveLength(3)
    stop()
  })

  it('ignores junk and other GM windows, and cleans up on stop', () => {
    const { playerWire, stop, states } = connect()
    playerWire.send('junk')
    playerWire.send({ t: 'hello', peer: { ...peer, role: 'gm' }, view: 'map' })
    expect(states()).toHaveLength(0)
    expect(usePresenceStore.getState().peers).toEqual({})
    expect(getGmHost()).not.toBeNull()
    stop()
    expect(getGmHost()).toBeNull()
  })

  it('does nothing without a transport', () => {
    const stop = startGmHost(null)
    expect(getGmHost()).toBeNull()
    stop()
  })
})
