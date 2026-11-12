import { useEffect, useRef, type RefObject } from 'react'
import { createLongPress, type LongPressPoint } from './longPress'

export interface UseLongPressOptions {
  delay?: number
  moveTolerancePx?: number
  /** Called with viewport coordinates of the press. */
  onLongPress: (point: LongPressPoint) => void
  /** Gate evaluated at pointerdown (e.g. only for certain tools). */
  enabled?: () => boolean
}

/**
 * Touch long-press on an element. After it fires the gesture is cancelled for everybody else
 * (a synthetic `pointercancel` is dispatched, the release and the click are swallowed), so it
 * never also starts a marquee, drag or drawing. Register this hook BEFORE other pointer hooks on
 * the same element: it listens in the capture phase and relies on being first.
 */
export function useLongPress(target: RefObject<HTMLElement | null>, options: UseLongPressOptions): void {
  const ref = useRef(options)
  useEffect(() => {
    ref.current = options
  })

  useEffect(() => {
    const el = target.current
    if (!el) return
    let dispatching = false

    const controller = createLongPress({
      delay: options.delay,
      moveTolerancePx: options.moveTolerancePx,
      onLongPress: (point) => {
        // end the running gesture of the other controllers (they all handle pointercancel)
        dispatching = true
        try {
          el.dispatchEvent(
            new PointerEvent('pointercancel', { pointerId: point.pointerId, pointerType: 'touch', bubbles: true }),
          )
        } catch {
          /* PointerEvent unavailable: the swallowed release below still protects the selection */
        }
        dispatching = false
        const swallowClick = (ev: Event) => {
          ev.stopPropagation()
          ev.preventDefault()
        }
        el.addEventListener('click', swallowClick, true)
        window.setTimeout(() => el.removeEventListener('click', swallowClick, true), 400)
        ref.current.onLongPress(point)
      },
    })

    const onDown = (e: PointerEvent) => {
      if (dispatching || e.pointerType !== 'touch') return
      if ((e.target as Element).closest?.('[data-map-ui]')) return
      if (ref.current.enabled && !ref.current.enabled()) {
        controller.reset()
        return
      }
      controller.down({ pointerId: e.pointerId, pointerType: e.pointerType, x: e.clientX, y: e.clientY })
    }
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') controller.move({ pointerId: e.pointerId, x: e.clientX, y: e.clientY })
    }
    const onUp = (e: PointerEvent) => {
      if (dispatching || e.pointerType !== 'touch') return
      if (controller.up(e.pointerId)) e.stopImmediatePropagation()
    }
    const onCancel = (e: PointerEvent) => {
      if (dispatching || e.pointerType !== 'touch') return
      controller.cancel(e.pointerId)
    }

    el.addEventListener('pointerdown', onDown, true)
    el.addEventListener('pointermove', onMove, true)
    el.addEventListener('pointerup', onUp, true)
    el.addEventListener('pointercancel', onCancel, true)
    return () => {
      controller.reset()
      el.removeEventListener('pointerdown', onDown, true)
      el.removeEventListener('pointermove', onMove, true)
      el.removeEventListener('pointerup', onUp, true)
      el.removeEventListener('pointercancel', onCancel, true)
    }
  }, [target, options.delay, options.moveTolerancePx])
}
