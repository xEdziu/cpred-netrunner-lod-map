import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type Konva from 'konva'
import { useLongPress, type MenuItem, type MenuPosition } from '@/components/context-menu'
import { listArchetypes } from '@/model'
import type { Scene } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { Trash2 } from 'lucide-react'
import { FOG_TOOLS, useEditorStore } from '../editorStore'
import { removeFogRegion } from '../../presentation/fogActions'
import { fogRegionAt } from '../../presentation/fogGeometry'
import { screenToWorld, viewScale, type Point, type View } from '../geometry'
import { encounterTokenIds } from '../../encounter/encounter'
import { allElementIds, selectableIds } from '../selection'
import { resolveElementHit } from '../components/konvaHit'
import { controlNodes } from '../../links/links'
import { buildMapMenu } from './mapMenu'
import { createMapMenuActions } from './mapMenuActions'
import { hitLockedElement, resolveMenuTarget, type ResolvedMenuTarget } from './menuTarget'

interface Options {
  containerRef: RefObject<HTMLDivElement | null>
  stageRef: RefObject<Konva.Stage | null>
  elementsLayerRef: RefObject<Konva.Layer | null>
  getView: () => View
  getScene: () => Scene
  fitView: () => void
}

export interface OpenMenu {
  position: MenuPosition
  items: MenuItem[]
  /** Ignore picks right after a long-press (the finger is still lifting). */
  ignoreSelectMs: number
}

const TOUCH_GUARD_MS = 350
const LOCKED_HIT_TOLERANCE_PX = 6
/** A long-press may be followed by the browser's own contextmenu event: open only once. */
const DUPLICATE_WINDOW_MS = 800
const DUPLICATE_DISTANCE_PX = 24

/**
 * GM context menu of the map canvas: right-click and touch long-press open it at the pointer.
 * Call this hook BEFORE the other pointer hooks of the canvas (it must see pointerdown first).
 */
export function useMapContextMenu(options: Options): { menu: OpenMenu | null; close: () => void } {
  const ref = useRef(options)
  useEffect(() => {
    ref.current = options
  })
  const [menu, setMenu] = useState<OpenMenu | null>(null)
  const last = useRef<{ x: number; y: number; t: number } | null>(null)

  const close = useCallback(() => setMenu(null), [])

  const openAt = useCallback((client: Point, viaTouch: boolean) => {
    const o = ref.current
    const el = o.containerRef.current
    if (!el) return
    const prev = last.current
    const now = Date.now()
    if (prev && now - prev.t < DUPLICATE_WINDOW_MS && Math.hypot(prev.x - client.x, prev.y - client.y) < DUPLICATE_DISTANCE_PX) {
      return
    }
    const editor = useEditorStore.getState()
    if (editor.draft || editor.textEdit) return
    const rect = el.getBoundingClientRect()
    const local = { x: client.x - rect.left, y: client.y - rect.top }
    const scene = o.getScene()
    const view = o.getView()
    const world = screenToWorld(view, local)

    // Konva hit test (selectable elements, transformer handles) ...
    let hit: string | null = null
    let onTransformer = false
    const stage = o.stageRef.current
    const shape = stage?.getIntersection(local)
    if (stage && shape) {
      if (shape.getParent()?.className === 'Transformer') {
        onTransformer = true
      } else {
        const found = resolveElementHit(shape, stage, o.elementsLayerRef.current, editor.groupScope)
        if (found.kind === 'element' && selectableIds(scene.map, editor.groupScope).has(found.id)) hit = found.id
      }
    }
    // ... then locked elements, which the canvas does not hit-test
    if (hit === null && !onTransformer) {
      hit = hitLockedElement(scene.map, world, LOCKED_HIT_TOLERANCE_PX / viewScale(view), editor.groupScope)
    }

    // a hand-drawn fog area (outlined only while a fog tool or the preview is on) has its own menu
    if (hit === null && !onTransformer && (editor.playerView || FOG_TOOLS.includes(editor.tool))) {
      const region = fogRegionAt(scene.reveal.fog, world.x, world.y)
      if (region) {
        last.current = { x: client.x, y: client.y, t: now }
        setMenu({
          position: { x: client.x, y: client.y },
          ignoreSelectMs: viaTouch ? TOUCH_GUARD_MS : 0,
          items: [
            {
              id: 'remove-fog-region',
              label: region.kind === 'reveal' ? 'Usuń odsłonięcie' : 'Usuń zasłonięcie',
              icon: Trash2,
              destructive: true,
              onSelect: () => void removeFogRegion(region.id),
            },
          ],
        })
        return
      }
    }

    const existing = allElementIds(scene.map)
    const selected = editor.selectedIds.filter((id) => existing.has(id))
    const resolved: ResolvedMenuTarget =
      onTransformer && selected.length > 0
        ? { target: { kind: 'elements', ids: selected } }
        : resolveMenuTarget(hit, editor.selectedIds, world, existing)
    if (resolved.target.kind === 'elements' && resolved.target.ids.length === 0) return
    if (resolved.select) editor.setSelectedIds(resolved.select)

    const project = useProjectStore.getState().project
    const items = buildMapMenu(resolved.target, {
      map: scene.map,
      archetypes: project ? listArchetypes(project) : [],
      encounterTokenIds: encounterTokenIds(scene),
      nodes: controlNodes(scene.net),
      playerView: editor.playerView,
      hasClipboard: (useEditorStore.getState().clipboard?.elements.length ?? 0) > 0,
      actions: createMapMenuActions(o.fitView),
    })
    if (items.length === 0) return
    last.current = { x: client.x, y: client.y, t: now }
    setMenu({ position: { x: client.x, y: client.y }, items, ignoreSelectMs: viaTouch ? TOUCH_GUARD_MS : 0 })
  }, [])

  // Mouse / pen / keyboard: native contextmenu on the canvas only.
  useEffect(() => {
    const el = options.containerRef.current
    if (!el) return
    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault()
      if ((e.target as Element).closest?.('[data-map-ui]')) return
      openAt({ x: e.clientX, y: e.clientY }, false)
    }
    el.addEventListener('contextmenu', onContextMenu)
    return () => el.removeEventListener('contextmenu', onContextMenu)
  }, [options.containerRef, openAt])

  // Touch: long-press (select and hand tool; drawing tools keep the finger for drawing).
  useLongPress(options.containerRef, {
    delay: 500,
    moveTolerancePx: 8,
    enabled: () => {
      const tool = useEditorStore.getState().tool
      return tool === 'select' || tool === 'hand'
    },
    onLongPress: (p) => openAt({ x: p.x, y: p.y }, true),
  })

  return useMemo(() => ({ menu, close }), [menu, close])
}
