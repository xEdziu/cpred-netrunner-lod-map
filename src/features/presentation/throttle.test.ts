import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PresenceSender } from './presenceSender'
import { createMemoryHub } from './memoryTransport'
import { RELAY_LIMITS } from '@/shared/relayProtocol'
import { POINTER_THROTTLE_MS, throttle } from './throttle'

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('throttle', () => {
  it('runs the first call at once and collapses the rest into one trailing call with the latest arguments', () => {
    const fn = vi.fn()
    const t = throttle(fn, 50)
    t(1)
    t(2)
    t(3)
    expect(fn).toHaveBeenCalledTimes(1)
    expect(fn).toHaveBeenLastCalledWith(1)
    vi.advanceTimersByTime(50)
    expect(fn).toHaveBeenCalledTimes(2)
    expect(fn).toHaveBeenLastCalledWith(3)
    vi.advanceTimersByTime(500)
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('flush runs the pending call, cancel drops it', () => {
    const fn = vi.fn()
    const t = throttle(fn, 50)
    t('a')
    t('b')
    t.flush()
    expect(fn).toHaveBeenLastCalledWith('b')
    t('c')
    t('d')
    t.cancel()
    vi.advanceTimersByTime(200)
    expect(fn).not.toHaveBeenCalledWith('d')
  })
})

describe('PresenceSender', () => {
  const peer = { id: 'p1', name: 'Kasia', color: '#E4572E', role: 'player' as const }

  it('sends pointers at about 20 per second, not once per event', () => {
    const hub = createMemoryHub()
    const wire = hub.connect()
    const sender = new PresenceSender(wire, peer)
    for (let i = 0; i < 100; i++) {
      sender.cursor({ x: i, y: 0 })
      vi.advanceTimersByTime(5) // 200 events per second
    }
    vi.advanceTimersByTime(100)
    const cursors = wire.sent.filter((m) => (m as { t: string }).t === 'cursor')
    expect(cursors.length).toBeGreaterThan(5)
    expect(cursors.length).toBeLessThanOrEqual(11) // 500 ms / 50 ms (+ the leading call)
    expect(cursors[cursors.length - 1]).toMatchObject({ at: { x: 99, y: 0 } })
  })

  it('batches laser points, marks the first batch of a stroke as reset and starts a new stroke after laserEnd', () => {
    const hub = createMemoryHub()
    const wire = hub.connect()
    const sender = new PresenceSender(wire, peer)
    for (let i = 0; i < 10; i++) sender.laserPoint(i, i)
    sender.laserEnd()
    const lasers = wire.sent.filter((m) => (m as { t: string }).t === 'laser') as { points: number[]; reset: boolean }[]
    expect(lasers[0].reset).toBe(true)
    expect(lasers.slice(1).every((m) => !m.reset)).toBe(true)
    expect(lasers.flatMap((m) => m.points)).toEqual(Array.from({ length: 10 }, (_, i) => [i, i]).flat())
    sender.laserPoint(50, 50)
    sender.laserEnd()
    const again = wire.sent.filter((m) => (m as { t: string }).t === 'laser').pop() as { reset: boolean }
    expect(again.reset).toBe(true)
  })
})

describe('presence rate', () => {
  it('stays under the relay limit with cursor, viewport and laser streaming at once', () => {
    const perSecond = 3 * (1000 / POINTER_THROTTLE_MS) + 1 // + heartbeat
    expect(perSecond).toBeLessThan(RELAY_LIMITS.playerMsgPerSec)
  })
})
