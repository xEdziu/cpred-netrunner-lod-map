import { beforeEach, describe, expect, it } from 'vitest'
import { linkNotice } from './linkMessages'
import { buildPlayerLink, lanBase, normalizeBase, roomFromHash } from './playerLink'
import { loadRelayRoom, rotateRelayRoom } from './relayRoom'

beforeEach(() => window.localStorage.clear())

describe('player link', () => {
  it('puts the room in the fragment', () => {
    expect(buildPlayerLink('http://192.168.1.2:8080/', 'abc')).toBe('http://192.168.1.2:8080/player#room=abc')
  })
  it('keeps https for the tunnel', () => {
    expect(buildPlayerLink('https://x.trycloudflare.com', 'r')).toBe('https://x.trycloudflare.com/player#room=r')
  })
  it('normalizes typed bases', () => {
    expect(normalizeBase('192.168.1.5:8080')).toBe('http://192.168.1.5:8080')
    expect(normalizeBase('javascript:alert(1)')).toBeNull()
    expect(normalizeBase('')).toBeNull()
  })
  it('chooses the LAN base: override > LAN origin > reported address > origin', () => {
    const lanUrls = ['http://10.0.0.2:8080']
    expect(lanBase({ origin: 'http://localhost:5173', lanUrls, override: '10.9.9.9:1' })).toBe('http://10.9.9.9:1')
    expect(lanBase({ origin: 'http://192.168.1.7:5173', lanUrls })).toBe('http://192.168.1.7:5173')
    expect(lanBase({ origin: 'http://localhost:5173', lanUrls })).toBe('http://10.0.0.2:8080')
    expect(lanBase({ origin: 'http://localhost:5173', lanUrls: [] })).toBe('http://localhost:5173')
  })
  it('reads the room from the fragment', () => {
    const room = 'A'.repeat(22)
    expect(roomFromHash(`#room=${room}`)).toBe(room)
    expect(roomFromHash('#room=x')).toBeNull()
  })
})

describe('relay room storage', () => {
  it('is stable per project, distinct between projects, and rotates', () => {
    const a = loadRelayRoom('p1')
    expect(loadRelayRoom('p1')).toEqual(a)
    expect(loadRelayRoom('p2').room).not.toBe(a.room)
    expect(window.localStorage.getItem('cpred-netmap:relay:p1')).toContain(a.room)
    const b = rotateRelayRoom('p1')
    expect(b.room).not.toBe(a.room)
    expect(b.gmKey).not.toBe(a.gmKey)
    expect(loadRelayRoom('p1')).toEqual(b)
  })
})

describe('link notice', () => {
  const base = { status: 'open' as const, error: null, wasOpen: true, gmLeft: false }
  it('speaks Polish about every state', () => {
    expect(linkNotice(base)).toBeNull()
    expect(linkNotice({ ...base, gmLeft: true })).toBe('MG się rozłączył – czekam…')
    expect(linkNotice({ ...base, status: 'connecting', wasOpen: false })).toBe('Łączenie z sesją…')
    expect(linkNotice({ ...base, status: 'closed' })).toBe('Połączenie przerwane – ponawiam…')
    expect(linkNotice({ ...base, status: 'closed', error: 'room-not-found' })).toBe('Nie ma takiej sesji. Poproś MG o nowy link.')
  })
})
