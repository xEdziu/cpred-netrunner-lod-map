import { afterEach, describe, expect, it, vi } from 'vitest'
import { newId, uuidFromRandomBytes } from './id'

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

afterEach(() => vi.unstubAllGlobals())

describe('newId', () => {
  it('formats random bytes as a version 4 uuid', () => {
    expect(uuidFromRandomBytes(new Uint8Array(16).fill(0xff))).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff')
    expect(uuidFromRandomBytes(new Uint8Array(16))).toMatch(UUID_V4)
  })
  it('works without crypto.randomUUID (plain http on a LAN address)', () => {
    const real = globalThis.crypto
    vi.stubGlobal('crypto', { getRandomValues: (a: Uint8Array<ArrayBuffer>) => real.getRandomValues(a) })
    const a = newId()
    const b = newId()
    expect(a).toMatch(UUID_V4)
    expect(a).not.toBe(b)
  })
})
