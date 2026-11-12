export interface LongPressPoint {
  pointerId: number
  x: number
  y: number
}

export interface LongPressOptions {
  /** Milliseconds the finger has to rest. */
  delay?: number
  /** Movement (px) that cancels the press. */
  moveTolerancePx?: number
  onLongPress: (point: LongPressPoint) => void
}

export interface LongPressController {
  /** Touch pointers only (others are ignored). */
  down: (e: LongPressPoint & { pointerType: string }) => void
  move: (e: LongPressPoint) => void
  /** Returns true when this release ends a press that already fired (swallow the click). */
  up: (pointerId: number) => boolean
  cancel: (pointerId: number) => boolean
  /** Drops everything (unmount, blur). */
  reset: () => void
}

/**
 * Pure timing state machine: single touch only, cancelled by movement, a second finger or release.
 * Framework-free so it can be tested with fake timers.
 */
export function createLongPress(options: LongPressOptions): LongPressController {
  const delay = options.delay ?? 500
  const tolerance = options.moveTolerancePx ?? 8
  const touches = new Set<number>()
  let pending: LongPressPoint | null = null
  let firedFor: number | null = null
  let blocked = false
  let timer: ReturnType<typeof setTimeout> | null = null

  const clearTimer = () => {
    if (timer !== null) clearTimeout(timer)
    timer = null
    pending = null
  }

  const end = (pointerId: number): boolean => {
    touches.delete(pointerId)
    if (pending?.pointerId === pointerId) clearTimer()
    const swallow = firedFor === pointerId
    if (swallow) firedFor = null
    if (touches.size === 0) {
      blocked = false
      firedFor = null
    }
    return swallow
  }

  return {
    down(e) {
      if (e.pointerType !== 'touch') return
      touches.add(e.pointerId)
      if (touches.size > 1) {
        blocked = true // pinch / two-finger gesture: no long press until all fingers are up
        clearTimer()
        return
      }
      if (blocked) return
      firedFor = null
      const start = { pointerId: e.pointerId, x: e.x, y: e.y }
      pending = start
      timer = setTimeout(() => {
        timer = null
        pending = null
        firedFor = start.pointerId
        if (typeof navigator !== 'undefined') navigator.vibrate?.(10)
        options.onLongPress(start)
      }, delay)
    },
    move(e) {
      if (!pending || pending.pointerId !== e.pointerId) return
      if (Math.hypot(e.x - pending.x, e.y - pending.y) > tolerance) clearTimer()
    },
    up: end,
    cancel: end,
    reset() {
      clearTimer()
      touches.clear()
      firedFor = null
      blocked = false
    },
  }
}
