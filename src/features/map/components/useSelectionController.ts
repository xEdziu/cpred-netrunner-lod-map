import { useCallback, useEffect, useRef, type RefObject } from 'react'
import type Konva from 'konva'
import { isContainer, toLocalDelta, type Scene } from '@/model'
import { useEditorStore } from '../editorStore'
import { editBBox, screenToWorld, type Point, type View } from '../geometry'
import { baseNodeScale, bakeTransform, exceedsDragThreshold, isSnapBypass, snapDragDelta, type ElementPatch } from '../interaction'
import { applyElementPatches, moveElements } from '../mapActions'
import {
  allElements,
  boxFromPoints,
  findElement,
  marqueeSelection,
  scopeGroup,
  selectableIds,
} from '../selection'
import { indexNodesById, resolveElementHit, type ElementHit } from './konvaHit'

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
  /** World position of the grabbed element (grid snapping lands this on a grid corner). */
  anchorWorld: Point
  ids: string[]
  /** Konva node positions (relative to the parent group) at the start. */
  starts: Map<string, Point>
  /** Rotation of the frame each element lives in (world deltas are rotated into it). */
  rotations: Map<string, number>
  /** Start positions of the outline highlights (devices, access points). */
  hlStarts: Map<string, Point>
  nodes: Konva.Node[]
  /** Selection collapses to the pressed element on release without movement. */
  collapseTo: string | null
  /** Additive press on an already selected element: deselect it on release without movement. */
  deselectOnClick: boolean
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
const DOUBLE_CLICK_MS = 350
const DOUBLE_CLICK_PX = 10

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)
}

/**
 * Select-tool pointer handling on the canvas container: click / toggle select, marquee on empty
 * ground, drag-to-move (grid snap, Ctrl/Alt = free) and the Transformer commit. Nothing is written to
 * the project while a gesture is running; each gesture ends in exactly one store update.
 */
export function useSelectionController(options: Options): {
  onTransformStart: () => void
  onTransform: () => void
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
    /** Last press on an element (double click / double tap on a group enters it). */
    let lastPress: { time: number; pos: Point; id: string } | null = null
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

    /**
     * Element under the pointer at the level of the group scope, 'transformer' for its handles,
     * 'outside' for an element beyond the entered group, none for empty ground / locked elements.
     */
    const hitTest = (pos: Point): ElementHit | 'transformer' => {
      const o = ref.current
      const stage = o.stageRef.current
      if (!stage) return { kind: 'none' }
      const shape = stage.getIntersection(pos)
      if (!shape) return { kind: 'none' }
      if (shape.getParent()?.className === 'Transformer') return 'transformer'
      const scope = useEditorStore.getState().groupScope
      const hit = resolveElementHit(shape, stage, o.elementsLayerRef.current, scope)
      if (hit.kind === 'element' && !selectableIds(o.getScene().map, scope).has(hit.id)) return { kind: 'none' }
      return hit
    }

    const cancelSession = () => {
      const s = session
      session = null
      if (s?.kind === 'drag' && s.moved) {
        useEditorStore.getState().setLivePatches(null)
        const o = ref.current
        const highlights = nodesById(o.selectionLayerRef.current, HIGHLIGHT_PREFIX)
        s.ids.forEach((id, i) => {
          const start = s.starts.get(id)
          if (!start) return
          s.nodes[i]?.position(start)
          const hl = s.hlStarts.get(id)
          if (hl) highlights.get(id)?.position(hl)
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
        useEditorStore.getState().setLivePatches(null)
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
      let hit = hitTest(pos)
      if (hit === 'transformer') return
      const additive = e.shiftKey || e.ctrlKey || e.metaKey
      const view = o.getView()
      const startWorld = screenToWorld(view, pos)

      // a press on something outside the entered group leaves it (one level), then picks as usual
      if (hit.kind === 'outside') {
        useEditorStore.getState().exitGroup()
        const again = hitTest(pos)
        if (again === 'transformer') return
        hit = again.kind === 'outside' ? { kind: 'none' } : again
      }
      const editor = useEditorStore.getState()

      if (hit.kind === 'none') {
        // empty ground away from the edited group also leaves it
        const entered = scopeGroup(o.getScene().map, editor.groupScope)
        if (entered) {
          const box = editBBox(entered.group, entered.parent)
          const inside =
            startWorld.x >= box.minX && startWorld.x <= box.maxX && startWorld.y >= box.minY && startWorld.y <= box.maxY
          if (!inside) editor.exitGroup()
        }
        if (!additive) useEditorStore.getState().clearSelection()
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

      const hitId = hit.id
      const now = Date.now()
      const prev = lastPress
      lastPress = { time: now, pos, id: hitId }
      if (
        !additive &&
        prev &&
        prev.id === hitId &&
        now - prev.time < DOUBLE_CLICK_MS &&
        Math.hypot(pos.x - prev.pos.x, pos.y - prev.pos.y) < DOUBLE_CLICK_PX &&
        (() => { const t = findElement(o.getScene().map, hitId)?.el; return !!t && isContainer(t) })()
      ) {
        // double click / double tap on a group: edit its contents
        lastPress = null
        editor.enterGroup(hitId)
        return
      }

      let collapseTo: string | null = null
      let deselectOnClick = false
      if (additive) {
        // Ctrl/Shift on an already selected element: a click deselects it, a drag moves the
        // selection (Ctrl-drag = free placement), so the toggle waits for the pointer up
        if (editor.selectedIds.includes(hitId)) deselectOnClick = true
        else editor.toggleSelected(hitId)
      } else if (!editor.selectedIds.includes(hitId)) {
        editor.setSelectedIds([hitId])
      } else if (editor.selectedIds.length > 1) {
        collapseTo = hitId
      }

      const scene = o.getScene()
      const scope = useEditorStore.getState().groupScope
      const ok = selectableIds(scene.map, scope)
      const ids = useEditorStore.getState().selectedIds.filter((id) => ok.has(id))
      const nodes = indexNodesById(o.elementsLayerRef.current)
      const usable = ids.filter((id) => nodes.has(id))
      const located = new Map(allElements(scene.map).map((x) => [x.el.id, x]))
      const highlights = nodesById(o.selectionLayerRef.current, HIGHLIGHT_PREFIX)
      const grabbed = nodes.get(hitId)
      session = {
        kind: 'drag',
        pointerId: e.pointerId,
        startScreen: pos,
        startWorld,
        anchorId: hitId,
        anchorWorld: located.get(hitId)?.abs ?? { x: grabbed?.x() ?? 0, y: grabbed?.y() ?? 0 },
        ids: usable,
        starts: new Map(usable.map((id) => [id, { x: nodes.get(id)!.x(), y: nodes.get(id)!.y() }])),
        rotations: new Map(usable.map((id) => [id, located.get(id)?.parent.rotation ?? 0])),
        hlStarts: new Map(
          usable.flatMap((id) => {
            const hl = highlights.get(id)
            return hl ? [[id, { x: hl.x(), y: hl.y() }] as [string, Point]] : []
          }),
        ),
        nodes: usable.map((id) => nodes.get(id)!),
        collapseTo,
        deselectOnClick,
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
        const next = marqueeSelection(o.getScene().map, box, s.base, s.additive, useEditorStore.getState().groupScope)
        const current = useEditorStore.getState().selectedIds
        if (next.length !== current.length || next.some((id, i) => id !== current[i])) {
          useEditorStore.getState().setSelectedIds(next)
        }
        return
      }
      const grid = o.getScene().map.grid
      s.delta = snapDragDelta(
        s.anchorWorld,
        { x: world.x - s.startWorld.x, y: world.y - s.startWorld.y },
        { enabled: grid.snap, cellM: grid.metersPerCell },
        isSnapBypass(e),
      )
      const highlights = nodesById(o.selectionLayerRef.current, HIGHLIGHT_PREFIX)
      const live: Record<string, ElementPatch> = {}
      s.ids.forEach((id, i) => {
        const start = s.starts.get(id)!
        // the delta is in world space; a node inside a rotated group moves along its group axes
        const d = toLocalDelta(s.rotations.get(id) ?? 0, s.delta.x, s.delta.y)
        s.nodes[i].position({ x: start.x + d.x, y: start.y + d.y })
        live[id] = { x: start.x + d.x, y: start.y + d.y }
        const hl = s.hlStarts.get(id)
        if (hl) highlights.get(id)?.position({ x: hl.x + s.delta.x, y: hl.y + s.delta.y })
      })
      // line of sight follows the drag (nothing is written to the project yet)
      useEditorStore.getState().setLivePatches(live)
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
        useEditorStore.getState().setLivePatches(null)
      } else if (s.deselectOnClick) {
        useEditorStore.getState().toggleSelected(s.anchorId)
      } else if (s.collapseTo) {
        useEditorStore.getState().setSelectedIds([s.collapseTo])
      }
    }

    /** Pointer returned to the start cell: nodes already sit at their start positions. */
    const cancelSessionNodes = (s: DragSession) => {
      const highlights = nodesById(ref.current.selectionLayerRef.current, HIGHLIGHT_PREFIX)
      s.ids.forEach((id, i) => {
        s.nodes[i]?.position(s.starts.get(id)!)
        const hl = s.hlStarts.get(id)
        if (hl) highlights.get(id)?.position(hl)
      })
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

  /** While the Transformer runs: the baked pose of every node goes to the editor store for live line of sight. */
  const onTransform = useCallback(() => {
    const snap = snapshotRef.current
    if (!snap) return
    const map = ref.current.getScene().map
    const live: Record<string, ElementPatch> = {}
    for (const { node } of snap) {
      const found = findElement(map, node.id())
      if (!found) continue
      live[found.el.id] = bakeTransform(
        found.el,
        { x: node.x(), y: node.y(), rotation: node.rotation(), scaleX: node.scaleX(), scaleY: node.scaleY() },
        baseNodeScale(found.el.type),
      )
    }
    useEditorStore.getState().setLivePatches(live)
  }, [])

  /** Bakes the node scales into the model and commits all nodes in one update. */
  const onTransformEnd = useCallback(() => {
    const snap = snapshotRef.current
    snapshotRef.current = null
    useEditorStore.getState().setLivePatches(null)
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

  return { onTransformStart, onTransform, onTransformEnd }
}
