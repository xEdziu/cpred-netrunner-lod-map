import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Dices, Plus } from 'lucide-react'
import { ContextMenuHost, useLongPress, type MenuItem, type MenuPosition } from '@/components/context-menu'
import { Button } from '@/components/ui/button'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import type { Card, Scene } from '@/model'
import { linkCounts } from '../../links/links'
import { useEditorStore } from '../../map/editorStore'
import { ZoomControls } from '../../map/components/ZoomControls'
import { bottomFloorId, buildTree, isLobbyFloor } from '../netTree'
import type { NetHint } from '../netHints'
import type { NetMenuTarget } from '../netMenu'
import { FloorCard } from './FloorCard'
import { COARSE_METRICS, connectorPath, FINE_METRICS, placeTree } from './treeMetrics'

const MIN_ZOOM = 0.3
const MAX_ZOOM = 2
const ZOOM_STEP = 1.2
const TOUCH_GUARD_MS = 350
const clampZoom = (z: number): number => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z))

interface OpenMenu {
  position: MenuPosition
  items: MenuItem[]
  ignoreSelectMs: number
}

interface NetCanvasProps {
  scene: Scene
  cards: readonly Card[]
  hints: readonly NetHint[]
  selectedFloorId: string | null
  selectedContentId: string | null
  onSelect: (floorId: string | null, contentId?: string | null) => void
  onAddRoot: () => void
  onGenerate: () => void
  onDropCard: (floorId: string, libraryCardId: string) => void
  onDeleteRequest: (floorId: string) => void
  onFocusPanel: () => void
  buildMenu: (target: NetMenuTarget) => MenuItem[]
}

/**
 * The tree of floors on a scrollable surface (plain DOM, so it works with keyboard and screen
 * readers): zoom with the buttons, Ctrl+wheel or a two-finger pinch; plain wheel / drag / one finger scroll.
 */
export function NetCanvas({
  scene,
  cards,
  hints,
  selectedFloorId,
  selectedContentId,
  onSelect,
  onAddRoot,
  onGenerate,
  onDropCard,
  onDeleteRequest,
  onFocusPanel,
  buildMenu,
}: NetCanvasProps) {
  const coarse = useMediaQuery('(pointer: coarse)')
  const containerRef = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(1)
  const zoomRef = useRef(zoom)
  const pendingScroll = useRef<{ left: number; top: number } | null>(null)
  const [menu, setMenu] = useState<OpenMenu | null>(null)
  const lastMenu = useRef<{ x: number; y: number; t: number } | null>(null)

  const placed = useMemo(() => placeTree(scene.net, coarse ? COARSE_METRICS : FINE_METRICS), [scene.net, coarse])
  const tree = useMemo(() => buildTree(scene.net), [scene.net])
  const bottomId = useMemo(() => bottomFloorId(tree), [tree])
  const byId = useMemo(() => new Map(placed.floors.map((p) => [p.id, p])), [placed])
  const floorById = useMemo(() => new Map(scene.net.floors.map((f) => [f.id, f])), [scene.net])
  const revealed = useMemo(() => new Set(scene.reveal.floorIds), [scene.reveal.floorIds])
  const previewOn = useEditorStore((s) => s.playerView)
  const hintsByFloor = useMemo(() => {
    const map = new Map<string, NetHint[]>()
    for (const h of hints) {
      if (h.floorId === null) continue
      const list = map.get(h.floorId)
      if (list) list.push(h)
      else map.set(h.floorId, [h])
    }
    return map
  }, [hints])
  const counts = useMemo(() => linkCounts(scene.map), [scene.map])
  const tabbableId = selectedFloorId && byId.has(selectedFloorId) ? selectedFloorId : (placed.floors[0]?.id ?? null)

  // ---------------------------------------------------------------- zoom

  useEffect(() => {
    zoomRef.current = zoom
  }, [zoom])

  /** Sets the zoom keeping the content point under `anchor` (client coordinates; default: the centre) fixed. */
  const zoomTo = useCallback((next: number, anchor?: { x: number; y: number }) => {
    const el = containerRef.current
    const target = clampZoom(next)
    const current = zoomRef.current
    if (!el || target === current) return
    const rect = el.getBoundingClientRect()
    const ax = anchor ? anchor.x - rect.left : rect.width / 2
    const ay = anchor ? anchor.y - rect.top : rect.height / 2
    const contentX = (el.scrollLeft + ax) / current
    const contentY = (el.scrollTop + ay) / current
    pendingScroll.current = { left: contentX * target - ax, top: contentY * target - ay }
    zoomRef.current = target
    setZoom(target)
  }, [])

  useLayoutEffect(() => {
    const el = containerRef.current
    const pending = pendingScroll.current
    if (el && pending) {
      el.scrollLeft = pending.left
      el.scrollTop = pending.top
      pendingScroll.current = null
    }
  }, [zoom])

  const fit = useCallback(() => {
    const el = containerRef.current
    if (!el || placed.width === 0) return
    const next = clampZoom(Math.min(1, el.clientWidth / placed.width, el.clientHeight / placed.height))
    pendingScroll.current = { left: 0, top: 0 }
    zoomRef.current = next
    setZoom(next)
    el.scrollLeft = 0
    el.scrollTop = 0
  }, [placed.width, placed.height])

  // fit once per scene, as soon as the container has a size
  const fitted = useRef<string | null>(null)
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const run = () => {
      if (fitted.current === scene.id || el.clientWidth === 0 || placed.width === 0) return
      fitted.current = scene.id
      fit()
    }
    run()
    const observer = new ResizeObserver(run)
    observer.observe(el)
    return () => observer.disconnect()
  }, [scene.id, placed.width, fit])

  // arriving with a floor already selected (from a device on the map): bring it into view once
  const initialFloorId = useRef(selectedFloorId)
  useEffect(() => {
    const wanted = initialFloorId.current
    if (!wanted) return
    const frame = window.requestAnimationFrame(() => {
      for (const card of containerRef.current?.querySelectorAll<HTMLElement>('[data-floor-id]') ?? []) {
        if (card.dataset.floorId === wanted) card.scrollIntoView?.({ block: 'center', inline: 'center' })
      }
    })
    return () => window.cancelAnimationFrame(frame)
  }, [])

  // Ctrl / Cmd + wheel zooms (a non-passive listener, to stop the browser page zoom)
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      zoomTo(zoomRef.current * Math.exp(-e.deltaY * 0.0015), { x: e.clientX, y: e.clientY })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomTo])

  // ---------------------------------------------------------------- pan (mouse drag) and pinch (touch)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const touches = new Map<number, { x: number; y: number }>()
    let pinch: { distance: number; zoom: number } | null = null
    let pan: { id: number; x: number; y: number; left: number; top: number; moved: boolean } | null = null

    const distance = () => {
      const [a, b] = [...touches.values()]
      return Math.hypot(a.x - b.x, a.y - b.y)
    }
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
        if (touches.size === 2) pinch = { distance: distance(), zoom: zoomRef.current }
        return
      }
      if (e.button !== 0 || (e.target as Element).closest('[data-floor-id],[data-map-ui]')) return
      pan = { id: e.pointerId, x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop, moved: false }
      el.setPointerCapture?.(e.pointerId)
      el.style.cursor = 'grabbing'
    }
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        if (!touches.has(e.pointerId)) return
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
        if (pinch && touches.size >= 2) {
          const [a, b] = [...touches.values()]
          zoomTo(pinch.zoom * (distance() / pinch.distance), { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
        }
        return
      }
      if (pan && pan.id === e.pointerId) {
        if (Math.hypot(e.clientX - pan.x, e.clientY - pan.y) > 3) pan.moved = true
        el.scrollLeft = pan.left - (e.clientX - pan.x)
        el.scrollTop = pan.top - (e.clientY - pan.y)
      }
    }
    const onUp = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        touches.delete(e.pointerId)
        if (touches.size < 2) pinch = null
        return
      }
      if (pan && pan.id === e.pointerId) {
        if (pan.moved) {
          // the drag ends in a click on the container: do not let it deselect the floor
          const swallow = (ev: Event) => ev.stopPropagation()
          el.addEventListener('click', swallow, { capture: true, once: true })
          window.setTimeout(() => el.removeEventListener('click', swallow, true), 0)
        }
        pan = null
        el.style.cursor = ''
      }
    }
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', onUp)
    return () => {
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onUp)
    }
  }, [zoomTo])

  // ---------------------------------------------------------------- selection and keyboard

  const focusFloor = (id: string) => {
    window.requestAnimationFrame(() => {
      const header = containerRef.current?.querySelector<HTMLElement>(`[data-floor-id="${CSS.escape(id)}"] [data-floor-header]`)
      header?.focus()
      header?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    })
  }

  const neighbour = (id: string, key: string): string | null => {
    const node = byId.get(id)
    if (!node) return null
    if (key === 'ArrowUp') return node.parentId && byId.has(node.parentId) ? node.parentId : null
    if (key === 'ArrowDown') return tree.children.get(id)?.[0] ?? null
    const row = placed.floors.filter((p) => p.row === node.row).sort((a, b) => a.col - b.col)
    const at = row.findIndex((p) => p.id === id)
    return (key === 'ArrowLeft' ? row[at - 1] : row[at + 1])?.id ?? null
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    const target = e.target as HTMLElement
    if (target.closest('input,textarea,select')) return
    const floorEl = target.closest<HTMLElement>('[data-floor-id]')
    const id = floorEl?.dataset.floorId ?? selectedFloorId
    if (!id) return
    if (e.key.startsWith('Arrow')) {
      const next = neighbour(id, e.key)
      e.preventDefault()
      if (next) {
        onSelect(next)
        focusFloor(next)
      }
    } else if (e.key === 'Delete') {
      e.preventDefault()
      onDeleteRequest(id)
    } else if (e.key === 'Enter' && target.hasAttribute('data-floor-header')) {
      e.preventDefault()
      onSelect(id)
      onFocusPanel()
    }
  }

  // ---------------------------------------------------------------- context menu

  const openMenuAt = (clientX: number, clientY: number, viaTouch: boolean, from: Element | null) => {
    const contentEl = from?.closest<HTMLElement>('[data-content-id]')
    const floorEl = from?.closest<HTMLElement>('[data-floor-id]')
    const floorId = floorEl?.dataset.floorId
    if (!floorId) return
    const last = lastMenu.current
    const now = Date.now()
    if (last && now - last.t < 800 && Math.hypot(last.x - clientX, last.y - clientY) < 24) return
    const contentId = contentEl?.dataset.contentId
    const target: NetMenuTarget = contentId ? { kind: 'content', floorId, contentId } : { kind: 'floor', floorId }
    onSelect(floorId, contentId ?? null)
    const items = buildMenu(target)
    if (items.length === 0) return
    lastMenu.current = { x: clientX, y: clientY, t: now }
    setMenu({ position: { x: clientX, y: clientY }, items, ignoreSelectMs: viaTouch ? TOUCH_GUARD_MS : 0 })
  }

  // registered before anything else on the container: the long-press listens in the capture phase
  useLongPress(containerRef, {
    delay: 500,
    moveTolerancePx: 8,
    onLongPress: (p) => openMenuAt(p.x, p.y, true, document.elementFromPoint(p.x, p.y)),
  })

  const hasFloors = placed.floors.length > 0

  return (
    <div className="relative min-h-0 min-w-0 flex-1">
      <div
        ref={containerRef}
        role="group"
        aria-label="Drzewo pięter"
        data-testid="net-canvas"
        className="absolute inset-0 overflow-auto bg-background"
        style={{ touchAction: 'pan-x pan-y', cursor: hasFloors ? 'grab' : undefined }}
        onKeyDown={onKeyDown}
        onContextMenu={(e) => {
          if (!(e.target as Element).closest('[data-floor-id]')) return
          e.preventDefault()
          openMenuAt(e.clientX, e.clientY, false, e.target as Element)
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget || (e.target as Element).hasAttribute('data-net-surface')) onSelect(null)
        }}
      >
        {hasFloors && (
          <div style={{ width: placed.width * zoom, height: placed.height * zoom }}>
            <div
              data-net-surface
              className="relative origin-top-left"
              style={{ width: placed.width, height: placed.height, transform: `scale(${zoom})` }}
            >
              <svg
                className="pointer-events-none absolute inset-0"
                width={placed.width}
                height={placed.height}
                aria-hidden="true"
              >
                {placed.floors.map((child) => {
                  const parent = child.parentId ? byId.get(child.parentId) : undefined
                  return parent ? (
                    <path
                      key={child.id}
                      d={connectorPath(parent, child)}
                      fill="none"
                      stroke="var(--net)"
                      strokeWidth={2}
                      data-testid="net-connector"
                    />
                  ) : null
                })}
              </svg>
              {placed.floors.map((p) => {
                const floor = floorById.get(p.id)
                if (!floor) return null
                return (
                  <FloorCard
                    key={p.id}
                    placed={p}
                    floor={floor}
                    cards={cards}
                    selected={p.id === selectedFloorId}
                    selectedContentId={selectedContentId}
                    revealed={revealed.has(p.id)}
                    previewHidden={previewOn && !revealed.has(p.id)}
                    lobby={isLobbyFloor(tree, p.id)}
                    bottom={p.id === bottomId}
                    hints={hintsByFloor.get(p.id) ?? []}
                    linkCounts={counts}
                    tabbable={p.id === tabbableId}
                    onSelect={(floorId, contentId) => onSelect(floorId, contentId ?? null)}
                    onDropCard={onDropCard}
                  />
                )
              })}
            </div>
          </div>
        )}
      </div>
      {!hasFloors && (
        <div className="absolute inset-0 flex items-center justify-center p-6">
          <div className="flex max-w-sm flex-col items-center gap-3 text-center">
            <h2 className="font-heading text-2xl tracking-wide uppercase">Pusta architektura</h2>
            <p className="text-sm text-muted-foreground">
              Zacznij od Lobby i buduj drzewo pięter w dół albo wylosuj całą architekturę według tabel z podręcznika.
            </p>
            <Button className="pointer-coarse:h-11" onClick={onAddRoot}>
              <Plus data-icon="inline-start" />
              Dodaj Lobby (piętro 1)
            </Button>
            <Button variant="outline" className="pointer-coarse:h-11" onClick={onGenerate}>
              <Dices data-icon="inline-start" />
              Generuj…
            </Button>
          </div>
        </div>
      )}
      {hasFloors && (
        <ZoomControls
          label="Powiększenie drzewa"
          zoom={zoom}
          onZoomIn={() => zoomTo(zoomRef.current * ZOOM_STEP)}
          onZoomOut={() => zoomTo(zoomRef.current / ZOOM_STEP)}
          onReset={() => zoomTo(1)}
          onFit={fit}
        />
      )}
      <ContextMenuHost
        position={menu?.position ?? null}
        items={menu?.items ?? []}
        ignoreSelectMs={menu?.ignoreSelectMs}
        onClose={() => setMenu(null)}
        aria-label="Akcje piętra"
      />
    </div>
  )
}

