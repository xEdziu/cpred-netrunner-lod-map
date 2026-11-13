import { useEffect, useRef, type RefObject } from 'react'
import { screenToWorld, type Point, type View } from '../map/geometry'
import type { Peer } from './messages'
import type { PresenceSender } from './presenceSender'
import { usePresenceStore } from './presenceStore'

interface Options {
  containerRef: RefObject<HTMLElement | null>
  getView: () => View
  /** Outgoing side (null while there is no transport: the laser still draws locally). */
  getSender: () => PresenceSender | null
  self: Peer
  sceneId: string
  /** Laser switched on by a button (touch): drag to draw. */
  isLaserToggled: () => boolean
  /** Is this key press the laser key (held = laser follows the pointer)? */
  isLaserKey: (e: KeyboardEvent) => boolean
  /** Clicks / drags do not belong to the laser while this is false (e.g. a GM drawing tool). */
  enabled?: () => boolean
}

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))

/**
 * Sends this window's pointer to the others (cursor in world metres, ~20/s) and draws the laser:
 * hold the laser key and move, or switch the laser on and drag. The laser is also echoed locally.
 * Register it before the other pointer hooks of the canvas: while the laser draws it swallows the
 * pointer so nothing is selected / panned.
 */
export function usePointerPresence(options: Options): void {
  const ref = useRef(options)
  useEffect(() => {
    ref.current = options
  })

  useEffect(() => {
    const container = options.containerRef.current
    if (!container) return
    const el: HTMLElement = container
    let keyHeld = false
    let drawing = false
    let down = false

    const world = (e: PointerEvent): Point => {
      const r = el.getBoundingClientRect()
      return screenToWorld(ref.current.getView(), { x: e.clientX - r.left, y: e.clientY - r.top })
    }
    const laserActive = () => keyHeld || ref.current.isLaserToggled()

    const echo = (points: number[], reset: boolean) => {
      const { self, sceneId } = ref.current
      const store = usePresenceStore.getState()
      if (!store.peers[self.id]) store.apply({ t: 'presence', peer: self, view: 'map', sceneId }, Date.now())
      store.apply({ t: 'laser', peerId: self.id, points, reset }, Date.now())
    }
    const laserTo = (p: Point) => {
      echo([p.x, p.y], !drawing)
      drawing = true
      ref.current.getSender()?.laserPoint(p.x, p.y)
    }
    const endLaser = () => {
      if (!drawing) return
      drawing = false
      ref.current.getSender()?.laserEnd()
    }

    const onPointerDown = (e: PointerEvent) => {
      if ((e.target as Element).closest?.('[data-map-ui]')) return
      down = true
      if (ref.current.enabled?.() === false || !laserActive() || (e.pointerType !== 'touch' && e.button !== 0)) return
      e.stopImmediatePropagation()
      e.preventDefault()
      el.setPointerCapture?.(e.pointerId)
      laserTo(world(e))
    }
    const onPointerMove = (e: PointerEvent) => {
      const enabled = ref.current.enabled?.() !== false
      if (enabled && laserActive() && (keyHeld || down)) {
        e.stopImmediatePropagation()
        laserTo(world(e))
      } else endLaser()
      // the pointer is shared while it hovers (mouse / pen); a finger only shows up through the laser
      if (e.pointerType !== 'touch') ref.current.getSender()?.cursor(world(e))
    }
    const onPointerUp = () => {
      down = false
      endLaser()
    }
    const onLeave = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') ref.current.getSender()?.cursor(null)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || isTyping(e.target) || !ref.current.isLaserKey(e)) return
      keyHeld = true
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'KeyL' && e.key !== 'Shift') return
      keyHeld = false
      endLaser()
    }
    const onBlur = () => {
      keyHeld = false
      down = false
      endLaser()
    }

    el.addEventListener('pointerdown', onPointerDown, true)
    el.addEventListener('pointermove', onPointerMove, true)
    el.addEventListener('pointerup', onPointerUp, true)
    el.addEventListener('pointercancel', onPointerUp, true)
    el.addEventListener('pointerleave', onLeave)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      endLaser()
      el.removeEventListener('pointerdown', onPointerDown, true)
      el.removeEventListener('pointermove', onPointerMove, true)
      el.removeEventListener('pointerup', onPointerUp, true)
      el.removeEventListener('pointercancel', onPointerUp, true)
      el.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [options.containerRef])
}
