import { useCallback, useEffect, useRef, type RefObject } from 'react'
import type Konva from 'konva'
import type { Scene } from '@/model'
import { useEditorStore } from '../editorStore'
import { screenToWorld, type Point, type View } from '../geometry'
import { baseNodeScale, bakeTransform, exceedsDragThreshold, snapDragDelta, type ElementPatch } from '../interaction'
import { applyElementPatches, moveElements } from '../mapActions'
import { boxFromPoints, findElement, marqueeSelection, selectableIds } from '../selection'

interface Options {
  containerRef: RefObject<HTMLDivElement | null>
  stageRef: RefObject<Konva.Stage | null>
  elementsLayerRef: RefObject<Konva.Layer | null>
  selectionLayerRef: RefObject<Konva.Layer | null>
  transformerRef: RefObject<Konva.Transformer | null>
  marqueeRef: RefObject<Konva.Rect | null>
  getView: () => View
  getScene: () => Scene
}

interface DragSession {
  kind: 'drag'
  pointerId: number
  startScreen: Point
  startWorld: Point
  anchorId: string
  ids: string[]
  starts: Map<string, Point>
  nodes: Konva.Node[]
  /** Selection collapses to the pressed element on release without movement. */
  collapseTo: string | null
  moved: boolean
  delta: Point
}

interface MarqueeSession {
  kind: 'marquee'
  pointerId: number
  startScreen: Point
  startWorld: Point
  additive: boolean
  base: string[]
  moved: boolean
}

type Session = DragSession | MarqueeSession

interface TransformSnapshot {
  node: Konva.Node
  x: number
  y: number
  rotation: number
  scaleX: number
  scaleY: number
}

const HIGHLIGHT_PREFIX = 'hl-'

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)
}

/**
 * Select-tool pointer handling on the canvas container: click / toggle select, marquee on empty
 * ground, drag-to-move (grid snap, Alt = free) and the Transformer commit. Nothing is written to
 * the project while a gesture is running; each gesture ends in exactly one store update.
 */
export function useSelectionController(options: Options): {
  onTransformStart: () => void
  onTransformEnd: () => void
} {
  const ref = useRef(options)
  useEffect(() => {
    ref.current = options
  })
  const snapshotRef = useRef<TransformSnapshot[] | null>(null)

  useEffect(() => {
    const container = options.containerRef.current
    if (!container) return
    const el: HTMLDivElement = container

    let session: Session | null = null
    let spaceDown = false
    const touches = new Set<number>()

    const local = (e: { clientX: number; clientY: number }): Point => {
      const r = el.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }

    const nodesById = (layer: Konva.Layer | null, prefix = ''): Map<string, Konva.Node> => {
      const map = new Map<string, Konva.Node>()
      layer?.getChildren().forEach((n) => {
        const id = n.id()
        if (prefix ? id.startsWith(prefix) : id) map.set(prefix ? id.slice(prefix.length) : id, n)
      })
      return map
    }

    const redraw = () => {
      const o = ref.current
      o.transformerRef.current?.forceUpdate()
      o.elementsLayerRef.current?.batchDraw()
      o.selectionLayerRef.current?.batchDraw()
    }

    const hideMarquee = () => {
      const rect = ref.current.marqueeRef.current
      if (rect?.visible()) {
        rect.visible(false)
        rect.getLayer()?.batchDraw()
      }
    }

    /** Id of the selectable element under the pointer, 'transformer' for its handles, or null. */
    const hitTest = (pos: Point): string | null | 'transformer' => {
      const o = ref.current
      const stage = o.stageRef.current
      if (!stage) return null
      const shape = stage.getIntersection(pos)
      if (!shape) return null
      if (shape.getParent()?.className === 'Transformer') return 'transformer'
      const ok = selectableIds(o.getScene().map)
      let node: Konva.Node | null = shape
      while (node && node !== stage) {
        if (node.name() === 'element' && node.getParent() === o.elementsLayerRef.current) {
          return ok.has(node.id()) ? node.id() : null
        }
        node = node.getParent()
      }
      return null
    }

    const cancelSession = () => {
      const s = session
      session = null
      if (s?.kind === 'drag' && s.moved) {
        const o = ref.current
        const highlights = nodesById(o.selectionLayerRef.current, HIGHLIGHT_PREFIX)
        s.ids.forEach((id, i) => {
          const start = s.starts.get(id)
          if (!start) return
          s.nodes[i]?.position(start)
          highlights.get(id)?.position({ x: start.x, y: start.y })
        })
        redraw()
      }
      hideMarquee()
    }

    const cancelAll = () => {
      cancelSession()
      const snap = snapshotRef.current
      if (snap) {
        snapshotRef.current = null
        const tr = ref.current.transformerRef.current
        tr?.stopTransform()
        for (const s of snap) {
          s.node.setAttrs({ x: s.x, y: s.y, rotation: s.rotation, scaleX: s.scaleX, scaleY: s.scaleY })
        }
        redraw()
      }
    }

    const onPointerDown = (e: PointerEvent) => {
      const o = ref.current
      if (e.pointerType === 'touch') {
        touches.add(e.pointerId)
        if (touches.size > 1) {
          // a second finger means pinch / two-finger pan: drop whatever we started
          cancelAll()
          return
        }
      }
      if ((e.target as Element).closest?.('[data-map-ui]')) return
      if (session || snapshotRef.current) return
      if (useEditorStore.getState().tool !== 'select' || spaceDown) return
      if (e.pointerType !== 'touch' && e.button !== 0) return
      const tr = o.transformerRef.current
      if (tr?.isTransforming()) return

      const pos = local(e)
      const hit = hitTest(pos)
      if (hit === 'transformer') return
      const editor = useEditorStore.getState()
      const additive = e.shiftKey || e.ctrlKey || e.metaKey
      const view = o.getView()
      const startWorld = screenToWorld(view, pos)

      if (hit === null) {
        if (!additive) editor.clearSelection()
        session = {
          kind: 'marquee',
          pointerId: e.pointerId,
          startScreen: pos,
          startWorld,
          additive,
          base: useEditorStore.getState().selectedIds,
          moved: false,
        }
        el.setPointerCapture?.(e.pointerId)
        return
      }

      let collapseTo: string | null = null
      if (additive) {
        editor.toggleSelected(hit)
        if (!useEditorStore.getState().selectedIds.includes(hit)) return // toggled off: nothing to drag
      } else if (!editor.selectedIds.includes(hit)) {
        editor.setSelectedIds([hit])
      } else if (editor.selectedIds.length > 1) {
        collapseTo = hit
      }

      const scene = o.getScene()
      const ok = selectableIds(scene.map)
      const ids = useEditorStore.getState().selectedIds.filter((id) => ok.has(id))
      const nodes = nodesById(o.elementsLayerRef.current)
      const usable = ids.filter((id) => nodes.has(id))
      session = {
        kind: 'drag',
        pointerId: e.pointerId,
        startScreen: pos,
        startWorld,
        anchorId: hit,
        ids: usable,
        starts: new Map(usable.map((id) => [id, { x: nodes.get(id)!.x(), y: nodes.get(id)!.y() }])),
        nodes: usable.map((id) => nodes.get(id)!),
        collapseTo,
        moved: false,
        delta: { x: 0, y: 0 },
      }
      el.setPointerCapture?.(e.pointerId)
    }

    const onPointerMove = (e: PointerEvent) => {
      const s = session
      if (!s || e.pointerId !== s.pointerId) return
      const o = ref.current
      const pos = local(e)
      if (!s.moved) {
        if (!exceedsDragThreshold(s.startScreen, pos)) return
        s.moved = true
      }
      const world = screenToWorld(o.getView(), pos)
      if (s.kind === 'marquee') {
        const box = boxFromPoints(s.startWorld, world)
        const rect = o.marqueeRef.current
        if (rect) {
          rect.setAttrs({ x: box.minX, y: box.minY, width: box.maxX - box.minX, height: box.maxY - box.minY, visible: true })
          rect.getLayer()?.batchDraw()
        }
        const next = marqueeSelection(o.getScene().map, box, s.base, s.additive)
        const current = useEditorStore.getState().selectedIds
        if (next.length !== current.length || next.some((id, i) => id !== current[i])) {
          useEditorStore.getState().setSelectedIds(next)
        }
        return
      }
      const grid = o.getScene().map.grid
      const anchor = s.starts.get(s.anchorId) ?? { x: 0, y: 0 }
      s.delta = snapDragDelta(
        anchor,
        { x: world.x - s.startWorld.x, y: world.y - s.startWorld.y },
        { enabled: grid.snap, cellM: grid.metersPerCell },
        e.altKey,
      )
      const highlights = nodesById(o.selectionLayerRef.current, HIGHLIGHT_PREFIX)
      s.ids.forEach((id, i) => {
        const start = s.starts.get(id)!
        const p = { x: start.x + s.delta.x, y: start.y + s.delta.y }
        s.nodes[i].position(p)
        highlights.get(id)?.position(p)
      })
      redraw()
    }

    const onPointerEnd = (e: PointerEvent) => {
      if (e.pointerType === 'touch') touches.delete(e.pointerId)
      const s = session
      if (!s || e.pointerId !== s.pointerId) return
      if (e.type === 'pointercancel') {
        cancelSession()
        return
      }
      session = null
      if (s.kind === 'marquee') {
        hideMarquee()
        return
      }
      if (s.moved) {
        if (s.delta.x !== 0 || s.delta.y !== 0) moveElements(s.ids, s.delta.x, s.delta.y)
        else cancelSessionNodes(s)
      } else if (s.collapseTo) {
        useEditorStore.getState().setSelectedIds([s.collapseTo])
      }
    }

    /** Pointer returned to the start cell: nodes already sit at their start positions. */
    const cancelSessionNodes = (s: DragSession) => {
      s.ids.forEach((id, i) => s.nodes[i]?.position(s.starts.get(id)!))
      redraw()
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isTypingTarget(e.target)) spaceDown = true
      if (e.key === 'Escape' && (session || snapshotRef.current)) {
        e.preventDefault()
        cancelAll()
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') spaceDown = false
    }
    const onBlur = () => {
      spaceDown = false
      cancelAll()
    }

    el.addEventListener('pointerdown', onPointerDown, true)
    el.addEventListener('pointermove', onPointerMove, true)
    el.addEventListener('pointerup', onPointerEnd, true)
    el.addEventListener('pointercancel', onPointerEnd, true)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      cancelAll()
      el.removeEventListener('pointerdown', onPointerDown, true)
      el.removeEventListener('pointermove', onPointerMove, true)
      el.removeEventListener('pointerup', onPointerEnd, true)
      el.removeEventListener('pointercancel', onPointerEnd, true)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [options.containerRef])

  const onTransformStart = useCallback(() => {
    const tr = ref.current.transformerRef.current
    if (!tr) return
    snapshotRef.current = tr.nodes().map((node) => ({
      node,
      x: node.x(),
      y: node.y(),
      rotation: node.rotation(),
      scaleX: node.scaleX(),
      scaleY: node.scaleY(),
    }))
  }, [])

  /** Bakes the node scales into the model and commits all nodes in one update. */
  const onTransformEnd = useCallback(() => {
    const snap = snapshotRef.current
    snapshotRef.current = null
    if (!snap) return // cancelled
    const { getScene, transformerRef } = ref.current
    const map = getScene().map
    const patches: Record<string, ElementPatch> = {}
    for (const { node } of snap) {
      const found = findElement(map, node.id())
      if (!found) continue
      const base = baseNodeScale(found.el.type)
      patches[found.el.id] = bakeTransform(
        found.el,
        { x: node.x(), y: node.y(), rotation: node.rotation(), scaleX: node.scaleX(), scaleY: node.scaleY() },
        base,
      )
      // React props still carry the old size; the node must not keep a stale scale
      node.scale({ x: base, y: base })
    }
    transformerRef.current?.forceUpdate()
    applyElementPatches(patches)
  }, [])

  return { onTransformStart, onTransformEnd }
}
