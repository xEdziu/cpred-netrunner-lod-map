import { describe, expect, it, vi } from 'vitest'
import { newRelaySecret } from '../../shared/relayProtocol'
import { choosePlayerTransport } from './playerTransport'
import { combineTransports, type Transport } from './transport'

function fake(addressable: boolean) {
  const sent: [unknown, string | undefined][] = []
  const listeners = new Set<(raw: unknown, meta?: { from?: string }) => void>()
  const t: Transport = {
    addressable,
    send: (m, to) => void sent.push([m, to]),
    subscribe: (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    close: vi.fn(),
  }
  return { t, sent, emit: (raw: unknown, from?: string) => listeners.forEach((l) => l(raw, { from })) }
}

describe('combineTransports', () => {
  it('broadcasts to all, sends targeted messages only to addressable ones, merges inbound', () => {
    const local = fake(false)
    const relay = fake(true)
    const both = combineTransports(local.t, relay.t)
    both.send('a')
    both.send('b', 'client-1')
    expect(local.sent).toEqual([['a', undefined]])
    expect(relay.sent).toEqual([
      ['a', undefined],
      ['b', 'client-1'],
    ])
    const got: [unknown, string | undefined][] = []
    const off = both.subscribe((r, m) => got.push([r, m?.from]))
    local.emit(1)
    relay.emit(2, 'c')
    expect(got).toEqual([
      [1, undefined],
      [2, 'c'],
    ])
    off()
    local.emit(3)
    expect(got).toHaveLength(2)
    both.close()
    expect(local.t.close).toHaveBeenCalled()
    expect(relay.t.close).toHaveBeenCalled()
  })
})

describe('choosePlayerTransport', () => {
  const room = newRelaySecret()
  const local = fake(false).t
  const remote = fake(true).t
  const deps = (hash: string) => ({ hash, wsUrl: 'ws://h/ws', relay: vi.fn(() => remote as never), local: vi.fn(() => local) })

  it('uses the relay when #room= is present', () => {
    const d = deps(`#room=${room}`)
    expect(choosePlayerTransport(d)).toBe(remote)
    expect(d.relay).toHaveBeenCalledWith({ url: 'ws://h/ws', room, role: 'player' })
    expect(d.local).not.toHaveBeenCalled()
  })
  it('uses BroadcastChannel otherwise (or for a malformed code)', () => {
    for (const h of ['', '#', '#room=short', '#other=1']) {
      const d = deps(h)
      expect(choosePlayerTransport(d)).toBe(local)
      expect(d.relay).not.toHaveBeenCalled()
    }
  })
})
