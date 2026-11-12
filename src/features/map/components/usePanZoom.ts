import { useEffect, useRef, type RefObject } from 'react'
import { clampZoom, screenToWorld, viewScale, zoomAt, type Point, type View } from '../geometry'
import { DRAWING_TOOLS, type Tool } from '../editorStore'

interface PanZoomOptions {
  containerRef: RefObject<HTMLDivElement | null>
  tool: Tool
  getView: () => View
  /** Imperatively applies a view (no store write). */
  applyView: (view: View) => void
  /** Throttled/trailing write of the current view into the editor store. */
  scheduleCommit: () => void
  /** Immediate write of the current view into the editor store. */
  flushCommit: () => void
}

const WHEEL_ZOOM_SPEED = 0.0015
const PINCH_WHEEL_SPEED = 0.01
const LINE_HEIGHT_PX = 33

function setCursor(el: HTMLElement, cursor: string): void {
  el.style.cursor = cursor
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)
}

/**
 * Pan (middle mouse, Space+drag, Hand tool, two-finger drag), wheel zoom around the pointer
 * (ctrl+wheel = trackpad pinch) and touch pinch. Listens on the container in the capture phase,
 * so a handled gesture never reaches Konva.
 */
export function usePanZoom(options: PanZoomOptions): void {
  const ref = useRef(options)
  const cursorRef = useRef<() => void>(() => {})
  useEffect(() => {
    ref.current = options
  })
  useEffect(() => {
    cursorRef.current()
  }, [options.tool])

  useEffect(() => {
    const el = options.containerRef.current
    if (!el) return
    const container: HTMLDivElement = el

    const touches = new Map<number, Point>()
    let pan: { id: number; start: Point; view: View } | null = null
    let pinch: { dist: number; centre: Point; view: View } | null = null
    let spaceDown = false

    const local = (e: { clientX: number; clientY: number }): Point => {
      const r = container.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }
    const updateCursor = () => {
      const handTool = ref.current.tool === 'hand'
      const drawing = DRAWING_TOOLS.includes(ref.current.tool)
      setCursor(
        container,
        pan ? 'grabbing' : handTool || spaceDown ? 'grab' : drawing ? (ref.current.tool === 'text' ? 'text' : 'crosshair') : '',
      )
    }
    const touchPair = (): [Point, Point] | null => {
      if (touches.size < 2) return null
      const [a, b] = [...touches.values()]
      return [a, b]
    }
    const startPinch = () => {
      const pair = touchPair()
      if (!pair) return
      const [a, b] = pair
      pan = null
      pinch = {
        dist: Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1),
        centre: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        view: ref.current.getView(),
      }
      updateCursor()
    }

    const onPointerDown = (e: PointerEvent) => {
      if ((e.target as Element).closest?.('[data-map-ui]')) return
      const o = ref.current
      if (e.pointerType === 'touch') {
        touches.set(e.pointerId, local(e))
        if (touches.size === 2) {
          startPinch()
          e.stopPropagation()
          return
        }
        if (touches.size > 2 || pinch) {
          e.stopPropagation()
          return
        }
      }
      const wantsPan =
        e.button === 1 || (e.button === 0 && (spaceDown || o.tool === 'hand'))
      if (!wantsPan || pan) return
      e.preventDefault()
      e.stopPropagation()
      container.setPointerCapture(e.pointerId)
      pan = { id: e.pointerId, start: local(e), view: o.getView() }
      updateCursor()
    }

    const onPointerMove = (e: PointerEvent) => {
      const o = ref.current
      if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
        touches.set(e.pointerId, local(e))
        if (pinch) {
          const pair = touchPair()
          if (!pair) return
          const [a, b] = pair
          const dist = Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1)
          const centre = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
          const zoom = clampZoom(pinch.view.zoom * (dist / pinch.dist))
          const anchor = screenToWorld(pinch.view, pinch.centre)
          const scale = viewScale({ ...pinch.view, zoom })
          o.applyView({ zoom, x: centre.x - anchor.x * scale, y: centre.y - anchor.y * scale })
          o.scheduleCommit()
          e.stopPropagation()
          return
        }
      }
      if (pan && pan.id === e.pointerId) {
        const p = local(e)
        o.applyView({
          ...pan.view,
          x: pan.view.x + p.x - pan.start.x,
          y: pan.view.y + p.y - pan.start.y,
        })
        e.stopPropagation()
      }
    }

    const onPointerEnd = (e: PointerEvent) => {
      const o = ref.current
      if (e.pointerType === 'touch') {
        touches.delete(e.pointerId)
        if (pinch && touches.size < 2) {
          pinch = null
          o.flushCommit()
          e.stopPropagation()
        }
      }
      if (pan && pan.id === e.pointerId) {
        pan = null
        o.flushCommit()
        updateCursor()
        e.stopPropagation()
      }
    }

    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const o = ref.current
      const unit = e.deltaMode === 1 ? LINE_HEIGHT_PX : e.deltaMode === 2 ? 400 : 1
      const speed = e.ctrlKey ? PINCH_WHEEL_SPEED : WHEEL_ZOOM_SPEED
      const factor = Math.exp(-e.deltaY * unit * speed)
      o.applyView(zoomAt(o.getView(), local(e), factor))
      o.scheduleCommit()
    }

    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 1) e.preventDefault() // no browser autoscroll
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || isTypingTarget(e.target)) return
      if (e.target === document.body || container.contains(e.target as Node)) e.preventDefault()
      if (!spaceDown) {
        spaceDown = true
        updateCursor()
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return
      spaceDown = false
      updateCursor()
    }
    const onBlur = () => {
      spaceDown = false
      updateCursor()
    }

    container.addEventListener('pointerdown', onPointerDown, true)
    container.addEventListener('pointermove', onPointerMove, true)
    container.addEventListener('pointerup', onPointerEnd, true)
    container.addEventListener('pointercancel', onPointerEnd, true)
    container.addEventListener('mousedown', onMouseDown, true)
    container.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    cursorRef.current = updateCursor
    updateCursor()

    return () => {
      container.removeEventListener('pointerdown', onPointerDown, true)
      container.removeEventListener('pointermove', onPointerMove, true)
      container.removeEventListener('pointerup', onPointerEnd, true)
      container.removeEventListener('pointercancel', onPointerEnd, true)
      container.removeEventListener('mousedown', onMouseDown, true)
      container.removeEventListener('wheel', onWheel)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
      setCursor(container, '')
    }
  }, [options.containerRef])
}
