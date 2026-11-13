/**
 * ~12 messages per second for each pointer stream. A player sends three of them (cursor, viewport,
 * laser), so the worst case (~38/s plus the heartbeat) stays under the relay's per-player limit.
 */
export const POINTER_THROTTLE_MS = 80

export interface Throttled<A extends unknown[]> {
  (...args: A): void
  /** Runs the pending call now (if any). */
  flush(): void
  cancel(): void
}

/**
 * Leading + trailing throttle: the first call runs at once, calls within `ms` collapse into one
 * trailing call with the latest arguments.
 */
export function throttle<A extends unknown[]>(fn: (...args: A) => void, ms: number): Throttled<A> {
  let timer: ReturnType<typeof setTimeout> | null = null
  let pending: A | null = null
  const fire = () => {
    timer = null
    if (!pending) return
    const args = pending
    pending = null
    fn(...args)
    timer = setTimeout(fire, ms)
  }
  const throttled = ((...args: A) => {
    if (timer === null) {
      fn(...args)
      timer = setTimeout(fire, ms)
    } else {
      pending = args
    }
  }) as Throttled<A>
  throttled.flush = () => {
    if (timer !== null) clearTimeout(timer)
    timer = null
    if (pending) {
      const args = pending
      pending = null
      fn(...args)
    }
  }
  throttled.cancel = () => {
    if (timer !== null) clearTimeout(timer)
    timer = null
    pending = null
  }
  return throttled
}
