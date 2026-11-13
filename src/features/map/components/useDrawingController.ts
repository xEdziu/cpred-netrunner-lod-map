import { useEffect, useRef, type RefObject } from 'react'
import type Konva from 'konva'
import type { Scene } from '@/model'
import {
  buildEllipse,
  buildFreehand,
  buildLine,
  buildRect,
  buildWall,
  closeThresholdM,
  defaultInk,
  DEFAULT_TEXT_SIZE_M,
  flatten,
  isNearFirstPoint,
  isTinyDrag,
  resolveBox,
  boxFromDrag,
  snapPoint,
} from '../drawing'
import { buildAreaCircle, buildAreaPolygon, buildAreaRect, circleCentre, circleRadiusFromDrag } from '../areas'
import { commitNewElement, placeAccessPoint, placeDevice, placeToken, requireEditableLayer } from '../drawingCommands'
import { FOG_TOOLS, useEditorStore, type Tool } from '../editorStore'
import { screenToWorld, viewScale, type Point, type View } from '../geometry'
import { exceedsDragThreshold, isSnapBypass } from '../interaction'
import { findElement, selectableIds } from '../selection'
import { addFogRegion, type FogRegionKind } from '../../presentation/fogActions'
import { pointsToRing, rectRing } from '../../presentation/fogGeometry'
import { isTypingTarget } from '../shortcuts'
import { resolveElementHit } from './konvaHit'

interface Options {
  containerRef: RefObject<HTMLDivElement | null>
  stageRef: RefObject<Konva.Stage | null>
  elementsLayerRef: RefObject<Konva.Layer | null>
  getView: () => View
  getScene: () => Scene
  /** Changing scene drops any unfinished drawing. */
  sceneId: string
  coarsePointer: boolean
}

type Press =
  | { kind: 'box'; shape: 'rect' | 'ellipse'; area: boolean; fog: FogRegionKind | null; pointerId: number; startScreen: Point; startWorld: Point }
  | { kind: 'radius'; pointerId: number; centre: Point }
  | { kind: 'place'; tool: PlaceTool; pointerId: number; startScreen: Point }
  | { kind: 'pen'; pointerId: number; points: Point[] }
  | { kind: 'polygon'; pointerId: number }
  | { kind: 'text'; pointerId: number; startScreen: Point }

type PlaceTool = 'token' | 'device' | 'accessPoint'
/** Fog tools draw players' reveal / hide areas: no map layer is involved. */
const fogKind = (tool: Tool): FogRegionKind | null => (tool === 'reveal' ? 'reveal' : tool === 'hide' ? 'hide' : null)
const isPlaceTool = (tool: Tool): tool is PlaceTool => tool === 'token' || tool === 'device' || tool === 'accessPoint'

const DOUBLE_CLICK_MS = 350
const DOUBLE_CLICK_PX = 10
const PEN_MIN_STEP_M = 0.02

/**
 * Pointer handling of the drawing tools (rect, ellipse, line/polygon, pen, text) and the
 * double-click that opens an existing text for editing. Drafts live in the editor store and are
 * rendered by the selection layer; the project is written once, on commit.
 */
export function useDrawingController(options: Options): void {
  const ref = useRef(options)
  useEffect(() => {
    ref.current = options
  })

  useEffect(() => {
    const container = options.containerRef.current
    if (!container) return
    const el: HTMLDivElement = container

    let press: Press | null = null
    /** Polygon points placed so far (world, snapped). */
    let polygon: Point[] = []
    let spaceDown = false
    let lastTap: { time: number; pos: Point } | null = null
    const touches = new Set<number>()

    const editor = () => useEditorStore.getState()

    const local = (e: { clientX: number; clientY: number }): Point => {
      const r = el.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }
    const worldOf = (screen: Point): Point => screenToWorld(ref.current.getView(), screen)
    const gridSnap = () => {
      const g = ref.current.getScene().map.grid
      return { enabled: g.snap, cellM: g.metersPerCell }
    }
    const background = () => ref.current.getScene().map.background

    const clearDraft = () => {
      if (editor().draft) editor().setDraft(null)
    }

    const cancelAll = () => {
      const had = press !== null || polygon.length > 0
      press = null
      polygon = []
      if (had || editor().draft) clearDraft()
    }

    const showPolygon = (cursor: Point | null, raw: Point | null) => {
      if (polygon.length === 0) {
        clearDraft()
        return
      }
      const view = ref.current.getView()
      const near = raw
        ? isNearFirstPoint(polygon, raw, closeThresholdM(viewScale(view), ref.current.coarsePointer))
        : false
      editor().setDraft({ kind: 'polygon', points: [...polygon], cursor, closeHint: near })
    }

    /** Line/polygon tool, or the area tool in polygon mode: both collect clicks. */
    const isPolygonTool = (tool: Tool) =>
      tool === 'line' || tool === 'wall' || ((tool === 'area' || FOG_TOOLS.includes(tool)) && editor().areaMode === 'polygon')

    const finishPolygon = (closed: boolean) => {
      const tool = editor().tool
      const isArea = tool === 'area'
      const fog = fogKind(tool)
      const points = polygon
      polygon = []
      press = null
      clearDraft()
      if (fog) {
        addFogRegion(fog, pointsToRing(points))
      } else if (isArea) {
        commitNewElement(buildAreaPolygon(points, editor().areaKind), { position: 'bottom' })
      } else if (tool === 'wall') {
        // walls are drawn in a row: the tool stays on
        commitNewElement(buildWall(points, closed, background(), editor().wallHeightM), { keepTool: true })
      } else {
        commitNewElement(buildLine(points, closed, background()))
      }
    }
    /** Minimum points to finish with Enter / double click. */
    const minPoints = () => (editor().tool === 'area' || FOG_TOOLS.includes(editor().tool) ? 3 : 2)

    /** Selectable text element (at the level being edited) under the pointer: select-tool double-click. */
    const textUnder = (pos: Point) => {
      const o = ref.current
      const stage = o.stageRef.current
      if (!stage) return null
      const scope = editor().groupScope
      const hit = resolveElementHit(stage.getIntersection(pos), stage, o.elementsLayerRef.current, scope)
      if (hit.kind !== 'element') return null
      const map = o.getScene().map
      if (!selectableIds(map, scope).has(hit.id)) return null
      const found = findElement(map, hit.id)
      return found?.el.type === 'text' ? found : null
    }

    const isDoubleTap = (pos: Point): boolean => {
      const prev = lastTap
      const now = Date.now()
      lastTap = { time: now, pos }
      return (
        prev !== null &&
        now - prev.time < DOUBLE_CLICK_MS &&
        Math.hypot(pos.x - prev.pos.x, pos.y - prev.pos.y) < DOUBLE_CLICK_PX
      )
    }

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        touches.add(e.pointerId)
        if (touches.size > 1) {
          // second finger: pinch / pan takes over, the unfinished stroke is dropped
          if (press && press.kind !== 'polygon') cancelAll()
          else if (press) press = null
          return
        }
      }
      if ((e.target as Element).closest?.('[data-map-ui]')) return
      if (e.pointerType !== 'touch' && e.button !== 0) return
      if (spaceDown || press) return

      // a click away from an open text editor commits it first
      if (editor().textEdit) (document.activeElement as HTMLElement | null)?.blur?.()

      const tool: Tool = editor().tool
      const pos = local(e)

      if (tool === 'select') return
      if (tool === 'hand' || tool === 'image') return

      if (!fogKind(tool) && !requireEditableLayer()) return
      const world = worldOf(pos)

      const fog = fogKind(tool)
      if (tool === 'rect' || tool === 'ellipse' || (tool === 'area' && editor().areaMode === 'rect') || (fog && editor().areaMode !== 'polygon')) {
        press = {
          kind: 'box',
          shape: tool === 'ellipse' ? 'ellipse' : 'rect',
          area: tool === 'area',
          fog,
          pointerId: e.pointerId,
          startScreen: pos,
          startWorld: world,
        }
        el.setPointerCapture?.(e.pointerId)
      } else if (tool === 'area' && editor().areaMode === 'circle' && !fog) {
        press = { kind: 'radius', pointerId: e.pointerId, centre: circleCentre(world, gridSnap(), isSnapBypass(e)) }
        el.setPointerCapture?.(e.pointerId)
      } else if (isPlaceTool(tool)) {
        press = { kind: 'place', tool, pointerId: e.pointerId, startScreen: pos }
        el.setPointerCapture?.(e.pointerId)
      } else if (tool === 'pen') {
        press = { kind: 'pen', pointerId: e.pointerId, points: [world] }
        el.setPointerCapture?.(e.pointerId)
      } else if (isPolygonTool(tool)) {
        press = { kind: 'polygon', pointerId: e.pointerId }
        el.setPointerCapture?.(e.pointerId)
      } else if (tool === 'text') {
        press = { kind: 'text', pointerId: e.pointerId, startScreen: pos }
        el.setPointerCapture?.(e.pointerId)
      }
    }

    const onPointerMove = (e: PointerEvent) => {
      const tool = editor().tool
      const pos = local(e)

      if (isPolygonTool(tool) && polygon.length > 0 && (!press || press.pointerId === e.pointerId)) {
        const raw = worldOf(pos)
        showPolygon(snapPoint(raw, gridSnap(), isSnapBypass(e)), raw)
        return
      }
      const p = press
      if (!p || p.pointerId !== e.pointerId) return

      if (p.kind === 'box') {
        const start = p.startWorld
        const end = worldOf(pos)
        if (isTinyDrag(start, end)) {
          clearDraft()
          return
        }
        const box = boxFromDrag(start, end, { grid: gridSnap(), bypass: isSnapBypass(e), square: e.shiftKey })
        editor().setDraft({ kind: 'box', shape: p.shape, ...box })
      } else if (p.kind === 'radius') {
        const radius = circleRadiusFromDrag(p.centre, worldOf(pos), gridSnap(), isSnapBypass(e))
        if (isTinyDrag(p.centre, worldOf(pos))) clearDraft()
        else editor().setDraft({ kind: 'circle', x: p.centre.x, y: p.centre.y, radius })
      } else if (p.kind === 'pen') {
        const events = e.getCoalescedEvents?.() ?? []
        const sources = events.length > 0 ? events : [e]
        for (const ev of sources) {
          const w = worldOf(local(ev))
          const last = p.points[p.points.length - 1]
          if (Math.hypot(w.x - last.x, w.y - last.y) >= PEN_MIN_STEP_M) p.points.push(w)
        }
        editor().setDraft({ kind: 'pen', points: flatten(p.points) })
      }
    }

    const onPointerEnd = (e: PointerEvent) => {
      if (e.pointerType === 'touch') touches.delete(e.pointerId)
      const tool = editor().tool
      const pos = local(e)
      const p = press

      if (!p || p.pointerId !== e.pointerId) {
        // select tool: double click / double tap on a text element opens the editor
        if (tool === 'select' && e.type === 'pointerup' && !p && touches.size === 0) {
          if ((e.target as Element).closest?.('[data-map-ui]')) return
          if (e.pointerType !== 'touch' && e.button !== 0) return
          if (isDoubleTap(pos)) {
            const found = textUnder(pos)
            if (found && found.el.type === 'text') {
              const text = found.el
              lastTap = null
              editor().setSelectedIds([text.id])
              editor().setTextEdit({
                elementId: text.id,
                at: { x: found.abs.x, y: found.abs.y },
                text: text.text,
                fontSize: text.fontSize,
                color: text.color,
                rotation: found.abs.rotation,
              })
            }
          }
        }
        return
      }

      press = null
      if (e.type === 'pointercancel') {
        if (p.kind !== 'polygon') clearDraft()
        else showPolygon(null, null)
        return
      }

      if (p.kind === 'box') {
        clearDraft()
        const box = resolveBox(p.shape, p.startWorld, worldOf(pos), {
          grid: gridSnap(),
          bypass: isSnapBypass(e),
          square: e.shiftKey,
        })
        if (p.fog) addFogRegion(p.fog, rectRing(box.x, box.y, box.width, box.height))
        else if (p.area) commitNewElement(buildAreaRect(box, editor().areaKind), { position: 'bottom' })
        else commitNewElement(p.shape === 'rect' ? buildRect(box, background()) : buildEllipse(box, background()))
      } else if (p.kind === 'radius') {
        clearDraft()
        const radius = circleRadiusFromDrag(p.centre, worldOf(pos), gridSnap(), isSnapBypass(e))
        commitNewElement(buildAreaCircle(p.centre, radius, editor().areaKind), { position: 'bottom' })
      } else if (p.kind === 'place') {
        if (exceedsDragThreshold(p.startScreen, pos)) return
        const at = worldOf(pos)
        const bypass = isSnapBypass(e)
        if (p.tool === 'token') placeToken(editor().tokenArchetypeId, at, bypass)
        else if (p.tool === 'device') placeDevice(editor().deviceKind, at, bypass)
        else placeAccessPoint(editor().accessPointRangeM, at, bypass)
      } else if (p.kind === 'pen') {
        clearDraft()
        commitNewElement(buildFreehand(p.points, background()))
      } else if (p.kind === 'text') {
        if (exceedsDragThreshold(p.startScreen, pos)) return
        const at = worldOf(pos)
        editor().setTextEdit({
          elementId: null,
          at,
          text: '',
          fontSize: DEFAULT_TEXT_SIZE_M,
          color: defaultInk(background()),
          rotation: 0,
        })
      } else {
        // polygon: a tap / click places a point
        const raw = worldOf(pos)
        const view = ref.current.getView()
        const point = snapPoint(raw, gridSnap(), isSnapBypass(e))
        // Close on a click near the first vertex, or one that snaps onto it
        // (with a 2 m grid the raw click can be ~1 m away from the snapped vertex).
        if (
          isNearFirstPoint(polygon, raw, closeThresholdM(viewScale(view), ref.current.coarsePointer)) ||
          isNearFirstPoint(polygon, point, 1e-6)
        ) {
          finishPolygon(true)
          return
        }
        if (isDoubleTap(pos) && polygon.length >= minPoints()) {
          finishPolygon(editor().tool === 'area')
          return
        }
        const last = polygon[polygon.length - 1]
        if (!last || Math.hypot(point.x - last.x, point.y - last.y) > 1e-6) polygon.push(point)
        showPolygon(e.pointerType === 'touch' ? null : point, e.pointerType === 'touch' ? null : raw)
      }
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isTypingTarget(e.target)) spaceDown = true
      if (isTypingTarget(e.target)) return
      const active = press !== null || polygon.length > 0
      if (!active) return
      if (e.key === 'Escape') {
        e.preventDefault()
        cancelAll()
      } else if (polygon.length > 0 && e.key === 'Enter') {
        e.preventDefault()
        if (polygon.length >= minPoints()) finishPolygon(editor().tool === 'area')
        else cancelAll()
      } else if (polygon.length > 0 && e.key === 'Backspace') {
        e.preventDefault()
        polygon.pop()
        if (polygon.length === 0) cancelAll()
        else showPolygon(null, null)
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') spaceDown = false
    }
    const onBlur = () => {
      spaceDown = false
      cancelAll()
    }

    const unsubscribe = useEditorStore.subscribe((s, prev) => {
      if (s.tool !== prev.tool || s.areaMode !== prev.areaMode) cancelAll()
    })

    el.addEventListener('pointerdown', onPointerDown, true)
    el.addEventListener('pointermove', onPointerMove, true)
    el.addEventListener('pointerup', onPointerEnd, true)
    el.addEventListener('pointercancel', onPointerEnd, true)
    // capture on window: runs before the global map shortcuts so Esc / Backspace stay with the draft
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      cancelAll()
      unsubscribe()
      el.removeEventListener('pointerdown', onPointerDown, true)
      el.removeEventListener('pointermove', onPointerMove, true)
      el.removeEventListener('pointerup', onPointerEnd, true)
      el.removeEventListener('pointercancel', onPointerEnd, true)
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [options.containerRef, options.getScene, options.sceneId])
}
