import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createProject, createToken } from '@/model'
import type { Project } from '@/model'
import { createMemoryHub } from './memoryTransport'
import { parseMessage, type Message } from './messages'
import { Publisher } from './publisher'

const peer = { id: 'p1', name: 'Kasia', color: '#E4572E', role: 'player' as const }

let project: Project
let frozen = false
let players = true

function setup() {
  const hub = createMemoryHub()
  const gm = hub.connect()
  const player = hub.connect()
  const received: Message[] = []
  player.subscribe((raw) => {
    const m = parseMessage(raw)
    if (m) received.push(m)
  })
  const publisher = new Publisher({
    transport: gm,
    getProject: () => project,
    getSceneId: () => project.activeSceneId,
    isFrozen: () => frozen,
    hasPlayers: () => players,
    debounceMs: 100,
  })
  const states = () => received.filter((m) => m.t === 'state')
  return { publisher, received, states, player }
}

/** The project with an extra rect (a visible change). */
function withRect(p: Project, id: string): Project {
  const copy = structuredClone(p)
  copy.scenes[0].map.layers[0].elements.push({
    id,
    type: 'rect',
    x: 0,
    y: 0,
    rotation: 0,
    locked: false,
    hiddenFromPlayers: false,
    width: 1,
    height: 1,
    stroke: '#ffffff',
    fill: null,
    strokeWidth: 0.1,
  })
  return copy
}

beforeEach(() => {
  vi.useFakeTimers()
  project = createProject('Test')
  frozen = false
  players = true
})
afterEach(() => {
  vi.useRealTimers()
})

describe('Publisher', () => {
  it('debounces bursts into a single state message', () => {
    const { publisher, states } = setup()
    publisher.notify()
    publisher.notify()
    publisher.notify()
    expect(states()).toHaveLength(0)
    vi.advanceTimersByTime(99)
    expect(states()).toHaveLength(0)
    vi.advanceTimersByTime(2)
    expect(states()).toHaveLength(1)
  })

  it('sends only when the filtered state changed', () => {
    const { publisher, states } = setup()
    publisher.notify()
    vi.advanceTimersByTime(150)
    expect(states()).toHaveLength(1)
    // a change the players cannot see (timestamp, a GM-only element) is not sent
    project = { ...project, updatedAt: '2031-01-01T00:00:00.000Z' }
    publisher.notify()
    vi.advanceTimersByTime(150)
    expect(states()).toHaveLength(1)
    project = withRect(project, 'r1')
    publisher.notify()
    vi.advanceTimersByTime(150)
    expect(states()).toHaveLength(2)
  })

  it('sends nothing while nobody is connected', () => {
    players = false
    const { publisher, states } = setup()
    publisher.notify()
    vi.advanceTimersByTime(500)
    expect(states()).toHaveLength(0)
  })

  it('answers hello and requestState at once with the current state', () => {
    const { publisher, states } = setup()
    expect(publisher.handle({ t: 'hello', peer, view: 'map' })).toBe(true)
    expect(states()).toHaveLength(1)
    project = withRect(project, 'r1')
    expect(publisher.handle({ t: 'requestState', peerId: 'p1' })).toBe(true)
    expect(states()).toHaveLength(2)
    expect((states()[1] as Extract<Message, { t: 'state' }>).state.map.elements).toHaveLength(1)
  })

  it('ignores messages that are not hello / requestState (and junk)', () => {
    const { publisher, states } = setup()
    expect(publisher.handle({ t: 'cursor', peerId: 'p1', at: null })).toBe(false)
    expect(publisher.handle('junk')).toBe(false)
    expect(publisher.handle({ t: 'hello', peer: { ...peer, color: 'x' }, view: 'map' })).toBe(false)
    expect(states()).toHaveLength(0)
  })

  it('while frozen publishes no state; a joining player gets the last published picture; unfreezing publishes the current one', () => {
    const { publisher, states, received } = setup()
    publisher.notify()
    vi.advanceTimersByTime(150)
    expect(states()).toHaveLength(1)

    frozen = true
    publisher.setFrozen(true)
    expect(received.filter((m) => m.t === 'freeze')).toEqual([{ t: 'freeze', frozen: true }])
    project = withRect(project, 'r1')
    publisher.notify()
    vi.advanceTimersByTime(500)
    expect(states()).toHaveLength(1)

    publisher.handle({ t: 'requestState', peerId: 'p1' })
    expect(states()).toHaveLength(2)
    expect((states()[1] as Extract<Message, { t: 'state' }>).state.map.elements).toHaveLength(0) // the frozen picture

    frozen = false
    publisher.setFrozen(false)
    const last = states()[states().length - 1] as Extract<Message, { t: 'state' }>
    expect(last.state.map.elements).toHaveLength(1)
    expect(received.filter((m) => m.t === 'freeze').pop()).toEqual({ t: 'freeze', frozen: false })
  })

  it('never puts hidden data on the wire', () => {
    const { publisher, received } = setup()
    const secret = createToken('enemy', { id: 'boss', label: 'Boss', notes: 'SEKRET', hiddenFromPlayers: true })
    project.scenes[0].map.layers[0].elements.push(secret)
    publisher.handle({ t: 'hello', peer, view: 'map' })
    publisher.notify()
    vi.advanceTimersByTime(200)
    expect(JSON.stringify(received)).not.toContain('SEKRET')
    expect(JSON.stringify(received)).not.toContain('boss')
  })

  it('stops after dispose', () => {
    const { publisher, states } = setup()
    publisher.notify()
    publisher.dispose()
    vi.advanceTimersByTime(500)
    expect(states()).toHaveLength(0)
    expect(publisher.handle({ t: 'hello', peer, view: 'map' })).toBe(false)
  })
})
