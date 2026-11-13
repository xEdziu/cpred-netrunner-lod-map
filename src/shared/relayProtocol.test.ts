// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { clientMessageSchema, newRelaySecret, serverMessageSchema } from './relayProtocol.ts'

const room = newRelaySecret()
const gmKey = newRelaySecret()

describe('relayProtocol', () => {
  it('generates 22-char base64url secrets', () => {
    expect(room).toMatch(/^[A-Za-z0-9_-]{22}$/)
    expect(newRelaySecret()).not.toBe(room)
  })

  it('accepts valid client messages', () => {
    expect(clientMessageSchema.safeParse({ t: 'join', room, role: 'gm', gmKey }).success).toBe(true)
    expect(clientMessageSchema.safeParse({ t: 'join', room, role: 'player' }).success).toBe(true)
    expect(clientMessageSchema.safeParse({ t: 'msg', payload: { a: 1 } }).success).toBe(true)
    expect(clientMessageSchema.safeParse({ t: 'msg', to: 'abc', payload: 0 }).success).toBe(true)
  })

  it('rejects junk', () => {
    const bad: unknown[] = [
      null,
      'join',
      {},
      { t: 'join', room: 'short', role: 'player' },
      { t: 'join', room: 'a'.repeat(65), role: 'player' },
      { t: 'join', room: `${room.slice(1)}!`, role: 'player' },
      { t: 'join', room, role: 'gm' }, // gm needs a key
      { t: 'join', room, role: 'admin' },
      { t: 'join', room, role: 'player', extra: 1 },
      { t: 'msg' }, // payload missing
      { t: 'msg', to: '', payload: 1 },
      { t: 'msg', to: 'x'.repeat(65), payload: 1 },
      { t: 'msg', payload: 1, extra: true },
      { t: 'nope' },
    ]
    for (const m of bad) expect(clientMessageSchema.safeParse(m).success, JSON.stringify(m)).toBe(false)
  })

  it('validates server messages', () => {
    expect(serverMessageSchema.safeParse({ t: 'joined', clientId: 'a', role: 'player' }).success).toBe(true)
    expect(serverMessageSchema.safeParse({ t: 'msg', from: 'a', payload: [] }).success).toBe(true)
    expect(serverMessageSchema.safeParse({ t: 'gm-left' }).success).toBe(true)
    expect(serverMessageSchema.safeParse({ t: 'error', code: 'nope' }).success).toBe(false)
  })
})
