import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type Konva from 'konva'
import { Layer, Stage } from 'react-konva'
import type { MapElement } from '@/model'
import { canvasInk } from '../map/canvasColors'
import { ElementNode, type ElementTreeContext } from '../map/components/ElementNode'
import { GridLayer } from '../map/components/GridLayer'
import { ZoomControls } from '../map/components/ZoomControls'
import {
  elementBBox,
  fitView,
  unionBBox,
  viewScale,
  visibleWorldBox,
  zoomAt,
  type BBox,
  type Size,
  type View,
} from '../map/geometry'
import { useThemeColors, type ThemeColors } from '../map/useThemeColors'
import { FogLayer } from './FogLayer'
import type { Peer } from './messages'
import type { PlayerState } from './playerState'
import { PresenceLayer } from './PresenceLayer'
import type { PresenceSender } from './presenceSender'
import { usePlayerPanZoom } from './usePlayerPanZoom'
import { usePointerPresence } from './usePointerPresence'

const BUTTON_ZOOM_FACTOR = 1.25

/** Everything below the elements and above them that the players' map needs, as one memo unit. */
interface PlayerMapViewProps {
  state: PlayerState
  /** This window's identity for cursors and the laser; null = a plain read-only view (GM preview). */
  self?: Peer | null
  getSender?: () => PresenceSender | null
  laserOn?: boolean
  /** Reports the visible world rectangle (the GM shows it as the player's viewport). */
  onViewport?: (box: BBox) => void
  /** Overlay controls (laser button, badges) placed over the canvas. */
  children?: ReactNode
}

function contentBox(elements: readonly MapElement[]): BBox | null {
  return unionBBox(elements.map((e) => elementBBox(e)))
}

/**
 * Read-only map of a PlayerState: the editor's own element renderers (interactive = false), fog,
 * other people's cursors and lasers. Pan / pinch zoom with the fingers or the wheel, „Dopasuj”.
 */
export function PlayerMapView({ state, self = null, getSender, laserOn = false, onViewport, children }: PlayerMapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<Konva.Stage>(null)
  const viewRef = useRef<View | null>(null)
  const sizeRef = useRef<Size | null>(null)
  const stateRef = useRef(state)
  const zoomFrame = useRef<number | null>(null)
  const [size, setSize] = useState<Size | null>(null)
  const [zoom, setZoom] = useState(1)
  const [fontKey, setFontKey] = useState('')
  const themeColors = useThemeColors()
  const background = state.map.background
  const colors = useMemo<ThemeColors>(() => {
    const ink = canvasInk(background)
    return { ...themeColors, foreground: ink, mutedForeground: ink, background }
  }, [themeColors, background])

  useLayoutEffect(() => {
    stateRef.current = state
    sizeRef.current = size
  })

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const update = () => {
      const w = Math.floor(el.clientWidth)
      const h = Math.floor(el.clientHeight)
      setSize((prev) => (prev && prev.width === w && prev.height === h ? prev : w > 0 && h > 0 ? { width: w, height: h } : prev))
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    let cancelled = false
    document.fonts
      ?.load("16px 'Jost Variable'")
      .then(() => {
        if (!cancelled) setFontKey('loaded')
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  const report = useRef(onViewport)
  useEffect(() => {
    report.current = onViewport
  })

  const applyView = useCallback((view: View) => {
    const stage = stageRef.current
    if (!stage) return
    viewRef.current = view
    const s = viewScale(view)
    stage.position({ x: view.x, y: view.y })
    stage.scale({ x: s, y: s })
    if (sizeRef.current) report.current?.(visibleWorldBox(view, sizeRef.current))
    if (zoomFrame.current === null) {
      zoomFrame.current = requestAnimationFrame(() => {
        zoomFrame.current = null
        if (viewRef.current) setZoom(viewRef.current.zoom)
      })
    }
  }, [])
  const getView = useCallback(() => viewRef.current ?? { x: 0, y: 0, zoom: 1 }, [])

  usePointerPresence({
    containerRef,
    getView,
    getSender: () => getSender?.() ?? null,
    self: self ?? { id: 'preview', name: 'Podgląd', color: '#FFFFFF', role: 'gm' },
    sceneId: state.sceneId,
    isLaserToggled: () => laserOn,
    isLaserKey: (e) => e.code === 'KeyL' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey,
    enabled: () => self !== null,
  })
  usePlayerPanZoom({ containerRef, getView, applyView })

  // New scene (or first size): fit to what the players can see.
  const hasSize = size !== null
  const sceneId = state.sceneId
  useLayoutEffect(() => {
    if (!hasSize || !sizeRef.current) return
    applyView(fitView(contentBox(stateRef.current.map.elements), sizeRef.current))
  }, [sceneId, hasSize, applyView])

  useEffect(
    () => () => {
      if (zoomFrame.current !== null) cancelAnimationFrame(zoomFrame.current)
    },
    [],
  )

  const fit = () => {
    if (size) applyView(fitView(contentBox(state.map.elements), size))
  }
  const zoomBy = (factor: number) => {
    if (size) applyView(zoomAt(getView(), { x: size.width / 2, y: size.height / 2 }, factor))
  }
  const reset = () => {
    if (!size) return
    const view = getView()
    applyView(zoomAt(view, { x: size.width / 2, y: size.height / 2 }, 1 / view.zoom))
  }

  const tree = useMemo<ElementTreeContext>(() => {
    const inCombat = new Set<string>()
    let activeToken: string | null = null
    for (const entry of state.encounter.entries) {
      if (entry.tokenId && entry.hp) inCombat.add(entry.tokenId)
      if (entry.tokenId && entry.id === state.encounter.activeEntryId) activeToken = entry.tokenId
    }
    // sightActive: no unclipped vision cones on the players' map
    return { assets: state.assets, inCombat, activeToken, scope: [], sightActive: true }
  }, [state.assets, state.encounter])

  const archetypes = useMemo(
    () => ({ customArchetypes: state.customArchetypes, archetypeOverrides: state.archetypeOverrides }),
    [state.customArchetypes, state.archetypeOverrides],
  )
  const grid = useMemo(() => ({ ...state.map.grid, snap: false }), [state.map.grid])

  const elements = useMemo(
    () => (
      <Layer listening={false}>
        {state.map.elements.map((el) => (
          <ElementNode
            key={el.id}
            element={el}
            colors={colors}
            fontKey={fontKey}
            archetypes={archetypes}
            interactive={false}
            inCombat={tree.inCombat.has(el.id)}
            activeTurn={tree.activeToken === el.id}
            assetDataUrl={el.type === 'image' ? state.assets[el.assetId]?.dataUrl : undefined}
            tree={tree}
          />
        ))}
      </Layer>
    ),
    [state.map.elements, state.assets, colors, fontKey, archetypes, tree],
  )

  return (
    <div
      ref={containerRef}
      className="relative size-full touch-none overflow-hidden bg-background select-none"
      data-testid="player-map"
    >
      {size && (
        <Stage ref={stageRef} width={size.width} height={size.height} listening={false}>
          <GridLayer grid={grid} background={background} />
          {elements}
          {state.fog && <FogLayer fog={state.fog} tone="player" />}
          <PresenceLayer selfId={self?.id ?? 'preview'} sceneId={state.sceneId} showViewports={false} />
        </Stage>
      )}
      {children}
      <ZoomControls
        zoom={zoom}
        onZoomIn={() => zoomBy(BUTTON_ZOOM_FACTOR)}
        onZoomOut={() => zoomBy(1 / BUTTON_ZOOM_FACTOR)}
        onReset={reset}
        onFit={fit}
      />
    </div>
  )
}
