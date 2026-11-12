import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLongPress } from './longPress'

const touch = (pointerId: number, x = 100, y = 100) => ({ pointerId, x, y, pointerType: 'touch' })

describe('createLongPress', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('fires after the delay at the press point and vibrates', () => {
    const vibrate = vi.fn()
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })
    const onLongPress = vi.fn()
    const lp = createLongPress({ onLongPress })
    lp.down(touch(1, 10, 20))
    vi.advanceTimersByTime(499)
    expect(onLongPress).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(onLongPress).toHaveBeenCalledWith({ pointerId: 1, x: 10, y: 20 })
    expect(vibrate).toHaveBeenCalledWith(10)
    // the release of a fired press is swallowed exactly once
    expect(lp.up(1)).toBe(true)
    expect(lp.up(1)).toBe(false)
  })

  it('ignores mouse pointers', () => {
    const onLongPress = vi.fn()
    createLongPress({ onLongPress }).down({ pointerId: 1, x: 0, y: 0, pointerType: 'mouse' })
    vi.advanceTimersByTime(1000)
    expect(onLongPress).not.toHaveBeenCalled()
  })

  it('is cancelled by movement beyond the tolerance but not by jitter', () => {
    const onLongPress = vi.fn()
    const lp = createLongPress({ onLongPress })
    lp.down(touch(1))
    lp.move({ pointerId: 1, x: 105, y: 104 }) // 6.4 px
    vi.advanceTimersByTime(500)
    expect(onLongPress).toHaveBeenCalledTimes(1)

    const lp2 = createLongPress({ onLongPress })
    lp2.down(touch(2))
    lp2.move({ pointerId: 2, x: 109, y: 100 }) // 9 px
    vi.advanceTimersByTime(1000)
    expect(onLongPress).toHaveBeenCalledTimes(1)
  })

  it('is cancelled by release and by pointercancel before the delay', () => {
    const onLongPress = vi.fn()
    const lp = createLongPress({ onLongPress })
    lp.down(touch(1))
    vi.advanceTimersByTime(300)
    expect(lp.up(1)).toBe(false)
    lp.down(touch(2))
    lp.cancel(2)
    vi.advanceTimersByTime(1000)
    expect(onLongPress).not.toHaveBeenCalled()
  })

  it('a second finger cancels it and blocks until all fingers are up', () => {
    const onLongPress = vi.fn()
    const lp = createLongPress({ onLongPress })
    lp.down(touch(1))
    lp.down(touch(2, 200, 200))
    vi.advanceTimersByTime(1000)
    expect(onLongPress).not.toHaveBeenCalled()
    lp.up(2)
    lp.down(touch(3)) // finger 1 is still down: still a multi-touch gesture
    vi.advanceTimersByTime(1000)
    expect(onLongPress).not.toHaveBeenCalled()
    lp.up(1)
    lp.up(3)
    lp.down(touch(4))
    vi.advanceTimersByTime(500)
    expect(onLongPress).toHaveBeenCalledTimes(1)
  })

  it('reset drops a pending press', () => {
    const onLongPress = vi.fn()
    const lp = createLongPress({ onLongPress })
    lp.down(touch(1))
    lp.reset()
    vi.advanceTimersByTime(1000)
    expect(onLongPress).not.toHaveBeenCalled()
  })
})
