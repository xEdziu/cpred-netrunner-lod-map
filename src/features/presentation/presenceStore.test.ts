import { beforeEach, describe, expect, it } from 'vitest'
import { LASER_TTL_MS, PEER_TIMEOUT_MS, cursorVisible, playersOf, usePresenceStore } from './presenceStore'

const peer = (id: string, role: 'gm' | 'player' = 'player') => ({ id, name: id.toUpperCase(), color: '#E4572E', role })
const store = () => usePresenceStore.getState()

beforeEach(() => store().reset())

describe('presence store', () => {
  it('learns peers from hello / presence and reports first sight', () => {
    expect(store().apply({ t: 'hello', peer: peer('a'), view: 'map' }, 1000)).toBe(true)
    expect(store().apply({ t: 'presence', peer: peer('a'), view: 'net', sceneId: 's' }, 2000)).toBe(false)
    expect(store().peers.a).toMatchObject({ view: 'net', sceneId: 's', lastSeen: 2000 })
    expect(playersOf(store().peers).map((p) => p.id)).toEqual(['a'])
  })

  it('ignores pointers of unknown peers and tracks cursor and viewport of known ones', () => {
    store().apply({ t: 'cursor', peerId: 'ghost', at: { x: 1, y: 1 } }, 1)
    expect(store().peers.ghost).toBeUndefined()
    store().apply({ t: 'presence', peer: peer('a'), view: 'map', sceneId: 's' }, 1000)
    store().apply({ t: 'cursor', peerId: 'a', at: { x: 3, y: 4 } }, 1100)
    store().apply({ t: 'viewport', peerId: 'a', box: { minX: 0, minY: 0, maxX: 9, maxY: 9 } }, 1200)
    const a = store().peers.a
    expect(a.cursor).toEqual({ x: 3, y: 4, at: 1100 })
    expect(a.viewport).toEqual({ minX: 0, minY: 0, maxX: 9, maxY: 9 })
    expect(cursorVisible(a, 'me', 's', 1500)).toBe(true)
    expect(cursorVisible(a, 'a', 's', 1500)).toBe(false) // own cursor
    expect(cursorVisible(a, 'me', 'other', 1500)).toBe(false) // another scene
    expect(cursorVisible({ ...a, view: 'net' }, 'me', 's', 1500)).toBe(false) // not on the map
    store().apply({ t: 'cursor', peerId: 'a', at: null }, 1300)
    expect(store().peers.a.cursor).toBeNull()
  })

  it('builds laser strokes and fades them out', () => {
    store().apply({ t: 'presence', peer: peer('a'), view: 'map', sceneId: 's' }, 1000)
    store().apply({ t: 'laser', peerId: 'a', points: [0, 0, 1, 1], reset: true }, 1000)
    store().apply({ t: 'laser', peerId: 'a', points: [2, 2], reset: false }, 1100)
    store().apply({ t: 'laser', peerId: 'a', points: [9, 9], reset: true }, 1200)
    expect(store().lasers.a.strokes.map((s) => s.length)).toEqual([3, 1])
    store().prune(1000 + LASER_TTL_MS + 50)
    expect(store().lasers.a.strokes.map((s) => s.length)).toEqual([1, 1]) // the oldest points are gone
    store().prune(1200 + LASER_TTL_MS + 50)
    expect(store().lasers.a).toBeUndefined()
  })

  it('drops silent peers and forgets on bye', () => {
    store().apply({ t: 'presence', peer: peer('a'), view: 'map', sceneId: null }, 1000)
    store().apply({ t: 'presence', peer: peer('b'), view: 'map', sceneId: null }, 1000 + PEER_TIMEOUT_MS)
    store().prune(1000 + PEER_TIMEOUT_MS + 1)
    expect(Object.keys(store().peers)).toEqual(['b'])
    store().apply({ t: 'bye', peerId: 'b' }, 1)
    expect(store().peers).toEqual({})
  })
})
