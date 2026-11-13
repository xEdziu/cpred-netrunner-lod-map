import { useEffect, useRef, type RefObject } from 'react'
import { clampZoom, screenToWorld, viewScale, zoomAt, type Point, type View } from '../map/geometry'

interface Options {
  containerRef: RefObject<HTMLElement | null>
  getView: () => View
  applyView: (view: View) => void
}

const WHEEL_ZOOM_SPEED = 0.0015
const PINCH_WHEEL_SPEED = 0.01
const LINE_HEIGHT_PX = 33

/**
 * The player's camera: one finger / left mouse button drags, two fingers pinch and pan, the wheel
 * zooms around the pointer. (The editor's usePanZoom needs a Hand tool; the player has none.)
 */
export function usePlayerPanZoom(options: Options): void {
  const ref = useRef(options)
  useEffect(() => {
    ref.current = options
  })

  useEffect(() => {
    const container = options.containerRef.current
    if (!container) return
    const el: HTMLElement = container
    const touches = new Map<number, Point>()
    let pan: { id: number; start: Point; view: View } | null = null
    let pinch: { dist: number; centre: Point; view: View } | null = null

    const local = (e: { clientX: number; clientY: number }): Point => {
      const r = el.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }
    const pair = (): [Point, Point] | null => {
      if (touches.size < 2) return null
      const [a, b] = [...touches.values()]
      return [a, b]
    }
    const startPinch = () => {
      const p = pair()
      if (!p) return
      const [a, b] = p
      pan = null
      pinch = {
        dist: Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1),
        centre: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        view: ref.current.getView(),
      }
    }

    const onDown = (e: PointerEvent) => {
      if ((e.target as Element).closest?.('[data-map-ui]')) return
      if (e.pointerType === 'touch') {
        touches.set(e.pointerId, local(e))
        if (touches.size === 2) {
          startPinch()
          return
        }
        if (touches.size > 2) return
      } else if (e.button !== 0 && e.button !== 1) return
      if (pan || pinch) return
      el.setPointerCapture?.(e.pointerId)
      pan = { id: e.pointerId, start: local(e), view: ref.current.getView() }
      el.style.cursor = 'grabbing'
    }
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch' && touches.has(e.pointerId)) touches.set(e.pointerId, local(e))
      if (pinch) {
        const p = pair()
        if (!p) return
        const [a, b] = p
        const dist = Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1)
        const centre = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
        const zoom = clampZoom(pinch.view.zoom * (dist / pinch.dist))
        const anchor = screenToWorld(pinch.view, pinch.centre)
        const scale = viewScale({ ...pinch.view, zoom })
        ref.current.applyView({ zoom, x: centre.x - anchor.x * scale, y: centre.y - anchor.y * scale })
        return
      }
      if (pan && pan.id === e.pointerId) {
        const p = local(e)
        ref.current.applyView({ ...pan.view, x: pan.view.x + p.x - pan.start.x, y: pan.view.y + p.y - pan.start.y })
      }
    }
    const onEnd = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        touches.delete(e.pointerId)
        if (pinch && touches.size < 2) {
          pinch = null
          // the finger left over continues as a pan from where it is
          const rest = [...touches.entries()][0]
          if (rest) pan = { id: rest[0], start: rest[1], view: ref.current.getView() }
        }
      }
      if (pan && pan.id === e.pointerId) {
        pan = null
        el.style.cursor = ''
      }
    }
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const unit = e.deltaMode === 1 ? LINE_HEIGHT_PX : e.deltaMode === 2 ? 400 : 1
      const speed = e.ctrlKey ? PINCH_WHEEL_SPEED : WHEEL_ZOOM_SPEED
      ref.current.applyView(zoomAt(ref.current.getView(), local(e), Math.exp(-e.deltaY * unit * speed)))
    }

    el.addEventListener('pointerdown', onDown, true)
    el.addEventListener('pointermove', onMove, true)
    el.addEventListener('pointerup', onEnd, true)
    el.addEventListener('pointercancel', onEnd, true)
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      el.removeEventListener('pointerdown', onDown, true)
      el.removeEventListener('pointermove', onMove, true)
      el.removeEventListener('pointerup', onEnd, true)
      el.removeEventListener('pointercancel', onEnd, true)
      el.removeEventListener('wheel', onWheel)
      el.style.cursor = ''
    }
  }, [options.containerRef])
}
