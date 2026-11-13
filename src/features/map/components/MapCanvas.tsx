import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import Konva from 'konva'
import { Group, Layer, Stage } from 'react-konva'
import type { ArchetypeSource, Project, Scene } from '@/model'
import { canvasInk } from '../canvasColors'
import { useEditorStore } from '../editorStore'
import {
  elementBBox,
  fitView,
  PX_PER_METER,
  resizeView,
  unionBBox,
  viewScale,
  worldToScreen,
  zoomAt,
  type Size,
  type View,
} from '../geometry'
import { useThemeColors, type ThemeColors } from '../useThemeColors'
import { ElementNode, type ElementTreeContext } from './ElementNode'
import { useObjectDrop } from '../../library/useObjectDrop'
import { AccessPointRanges } from './AccessPointRanges'
import { SelectionLayer } from './SelectionLayer'
import { SightLayer } from './SightLayer'
import { SightOverlay } from './SightOverlay'
import { occluderSegments } from '../sight'
import { useSelectionController } from './useSelectionController'
import { GridLayer } from './GridLayer'
import { usePanZoom } from './usePanZoom'
import { useDrawingController } from './useDrawingController'
import { useImageInput } from './useImageInput'
import { TextEditorOverlay } from './TextEditorOverlay'
import { ZoomControls } from './ZoomControls'
import { GroupBreadcrumb } from './GroupBreadcrumb'
import { PlayerViewToggle } from './PlayerViewToggle'
import { ContextMenuHost } from '@/components/context-menu'
import { useMapContextMenu } from '../contextMenu/useMapContextMenu'
import { activeTokenId, encounterTokenIds } from '../../encounter/encounter'
import { focusNetSelectionOnMap } from '../../links/linkNav'
import { getGmHost, presentedSceneId, GM_PEER } from '../../presentation/gmHost'
import { PresenceLayer } from '../../presentation/PresenceLayer'
import { PreviewLayers } from '../../presentation/PreviewLayers'
import { usePresentationStore } from '../../presentation/presentationStore'
import { usePointerPresence } from '../../presentation/usePointerPresence'

// Touch drags (pinch, two-finger pan) keep producing events outside the dragged node.
Konva.hitOnDragEnabled = true

const COMMIT_THROTTLE_MS = 150
const BUTTON_ZOOM_FACTOR = 1.25

interface SceneLayersProps {
  map: Scene['map']
  encounter: Scene['encounter']
  assets: Project['assets']
  archetypes: ArchetypeSource
  colors: ThemeColors
  fontKey: string
  elementsLayerRef: RefObject<Konva.Layer | null>
  /** Groups the editor is inside (everything else is dimmed). */
  scope: readonly string[]
  /** Overlay preview of the player view: elements hidden from the players are drawn faint. */
  dimHidden: boolean
}

/** Opacity of elements hidden from the players while the overlay preview is on. */
const HIDDEN_FROM_PLAYERS_OPACITY = 0.35

/** Grid layer + element layer; memoised so zoom/pan label updates never re-render elements. */
const SceneLayers = memo(function SceneLayers({ map, encounter, assets, archetypes, colors, fontKey, elementsLayerRef, scope, dimHidden }: SceneLayersProps) {
  const inCombat = useMemo(() => encounterTokenIds({ encounter } as Scene), [encounter])
  const activeToken = useMemo(() => activeTokenId({ encounter } as Scene), [encounter])
  const sightActive = useMemo(() => occluderSegments(map).length > 0, [map])
  const tree = useMemo<ElementTreeContext>(
    () => ({ assets, inCombat, activeToken, scope, sightActive }),
    [assets, inCombat, activeToken, scope, sightActive],
  )
  return (
    <>
      <GridLayer grid={map.grid} background={map.background} />
      <SightLayer map={map} colors={colors} />
      <Layer ref={elementsLayerRef}>
        {map.layers
          .filter((layer) => layer.visible)
          .flatMap((layer) =>
            layer.elements.map((el) => {
              const node = (
              <ElementNode
                key={el.id}
                element={el}
                colors={colors}
                fontKey={fontKey}
                archetypes={archetypes}
                interactive={!layer.locked && !el.locked}
                inCombat={inCombat.has(el.id)}
                activeTurn={activeToken === el.id}
                assetDataUrl={el.type === 'image' ? assets[el.assetId]?.dataUrl : undefined}
                tree={tree}
              />
              )
              return dimHidden && el.hiddenFromPlayers ? (
                <Group key={el.id} opacity={HIDDEN_FROM_PLAYERS_OPACITY}>
                  {node}
                </Group>
              ) : (
                node
              )
            }),
          )}
      </Layer>
      <AccessPointRanges map={map} colors={colors} />
      <SightOverlay map={map} colors={colors} />
    </>
  )
})

function contentBBox(map: Scene['map']) {
  return unionBBox(
    map.layers.filter((l) => l.visible).flatMap((l) => l.elements.map((e) => elementBBox(e))),
  )
}

interface MapCanvasProps {
  scene: Scene
  assets: Project['assets']
  archetypes: ArchetypeSource
}

export function MapCanvas({ scene, assets, archetypes }: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<Konva.Stage>(null)
  const viewRef = useRef<View | null>(null)
  const sceneRef = useRef(scene)
  const sizeRef = useRef<Size | null>(null)
  const commitTimer = useRef<number | null>(null)
  const zoomFrame = useRef<number | null>(null)
  const [size, setSize] = useState<Size | null>(null)
  const [zoom, setZoom] = useState(1)
  const [fontKey, setFontKey] = useState('')
  const themeColors = useThemeColors()
  const background = scene.map.background
  const colors = useMemo<ThemeColors>(() => {
    const ink = canvasInk(background)
    return { ...themeColors, foreground: ink, mutedForeground: ink, background }
  }, [themeColors, background])
  const tool = useEditorStore((s) => s.tool)
  const selectedIds = useEditorStore((s) => s.selectedIds)
  const groupScope = useEditorStore((s) => s.groupScope)
  const previewOn = useEditorStore((s) => s.playerView)
  const previewMode = usePresentationStore((s) => s.previewMode)
  const dimHidden = previewOn && previewMode === 'overlay'
  const elementsLayerRef = useRef<Konva.Layer>(null)
  const selectionLayerRef = useRef<Konva.Layer>(null)
  const transformerRef = useRef<Konva.Transformer>(null)
  const marqueeRef = useRef<Konva.Rect>(null)
  const coarsePointer = useMemo(
    () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches,
    [],
  )

  // Layout effect so the refs are current before the view-restoring layout effect below runs.
  useLayoutEffect(() => {
    sceneRef.current = scene
    sizeRef.current = size
  })

  // Stage follows the container size.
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
    useEditorStore.getState().setCanvasSize(size)
  }, [size])
  useEffect(() => () => useEditorStore.getState().setCanvasSize(null), [])

  // Canvas text must be re-measured once the webfont is available.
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

  const applyView = useCallback((view: View) => {
    const stage = stageRef.current
    if (!stage) return
    viewRef.current = view
    const s = viewScale(view)
    stage.position({ x: view.x, y: view.y })
    stage.scale({ x: s, y: s })
    if (zoomFrame.current === null) {
      zoomFrame.current = requestAnimationFrame(() => {
        zoomFrame.current = null
        if (viewRef.current) setZoom(viewRef.current.zoom)
      })
    }
  }, [])

  const commitView = useCallback((sceneId: string) => {
    if (commitTimer.current !== null) {
      window.clearTimeout(commitTimer.current)
      commitTimer.current = null
    }
    if (viewRef.current) useEditorStore.getState().setView(sceneId, viewRef.current)
  }, [])

  const getView = useCallback(() => viewRef.current ?? { x: 0, y: 0, zoom: 1 }, [])
  const scheduleCommit = useCallback(() => {
    if (commitTimer.current !== null) return
    commitTimer.current = window.setTimeout(() => commitView(sceneRef.current.id), COMMIT_THROTTLE_MS)
  }, [commitView])
  const flushCommit = useCallback(() => commitView(sceneRef.current.id), [commitView])

  // Container resize: keep the world point at the viewport centre fixed.
  const prevSize = useRef<Size | null>(null)
  useEffect(() => {
    const prev = prevSize.current
    prevSize.current = size
    if (!prev || !size || !viewRef.current) return
    if (prev.width === size.width && prev.height === size.height) return
    applyView(resizeView(viewRef.current, prev, size))
    scheduleCommit()
  }, [size, applyView, scheduleCommit])

  const getScene = useCallback(() => sceneRef.current, [])
  const fit = () => {
    if (!size) return
    applyView(fitView(contentBBox(scene.map), size))
    flushCommit()
  }
  // the GM's own cursor / laser for the players (before the pointer hooks below: it swallows the laser's pointer)
  usePointerPresence({
    containerRef,
    getView,
    getSender: () => (sceneRef.current.id === presentedSceneId() ? (getGmHost()?.sender ?? null) : null),
    self: GM_PEER,
    sceneId: scene.id,
    isLaserToggled: () => usePresentationStore.getState().laserOn,
    isLaserKey: (e) => e.code === 'KeyL' && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey,
  })
  // before the other pointer hooks: the long-press must see pointerdown first
  const { menu, close: closeMenu } = useMapContextMenu({
    containerRef,
    stageRef,
    elementsLayerRef,
    getView,
    getScene,
    fitView: fit,
  })

  usePanZoom({ containerRef, tool, getView, applyView, scheduleCommit, flushCommit })
  const { onTransformStart, onTransform, onTransformEnd } = useSelectionController({
    containerRef,
    stageRef,
    elementsLayerRef,
    selectionLayerRef,
    transformerRef,
    marqueeRef,
    getView,
    getScene,
  })

  useDrawingController({
    containerRef,
    stageRef,
    elementsLayerRef,
    getView,
    getScene,
    sceneId: scene.id,
    coarsePointer,
  })
  // coming from the Sieć tab with a control node selected: show its devices
  useEffect(() => {
    focusNetSelectionOnMap()
  }, [])
  useImageInput(containerRef)
  useObjectDrop(containerRef)

  // Scene switch (or first size): restore the stored view, otherwise fit to content.
  const hasSize = size !== null
  const sceneId = scene.id
  useLayoutEffect(() => {
    if (!hasSize) return
    const current = sizeRef.current
    if (!current) return
    const stored = useEditorStore.getState().getView(sceneId)
    applyView(stored ?? fitView(contentBBox(sceneRef.current.map), current))
    commitView(sceneId)
    return () => commitView(sceneId)
  }, [sceneId, hasSize, applyView, commitView])
  useEffect(
    () => () => {
      if (zoomFrame.current !== null) cancelAnimationFrame(zoomFrame.current)
    },
    [],
  )

  // Tracker row clicked: centre the view on the token.
  const focusRequest = useEditorStore((s) => s.focusRequest)
  useEffect(() => {
    if (!focusRequest || !size) return
    useEditorStore.getState().clearFocusRequest()
    if (Date.now() - focusRequest.at > 2000) return
    const view = getView()
    const at = worldToScreen(view, focusRequest)
    applyView({ ...view, x: view.x + size.width / 2 - at.x, y: view.y + size.height / 2 - at.y })
    flushCommit()
  }, [focusRequest, size, getView, applyView, flushCommit])

  const zoomBy = (factor: number) => {
    if (!size) return
    applyView(zoomAt(getView(), { x: size.width / 2, y: size.height / 2 }, factor))
    flushCommit()
  }
  const reset = () => {
    if (!size) return
    const view = getView()
    applyView(zoomAt(view, { x: size.width / 2, y: size.height / 2 }, 1 / view.zoom))
    flushCommit()
  }
  const layers = useMemo(
    () => (
      <SceneLayers
        map={scene.map}
        encounter={scene.encounter}
        assets={assets}
        archetypes={archetypes}
        colors={colors}
        fontKey={fontKey}
        elementsLayerRef={elementsLayerRef}
        scope={groupScope}
        dimHidden={dimHidden}
      />
    ),
    [scene.map, scene.encounter, assets, archetypes, colors, fontKey, groupScope, dimHidden],
  )

  return (
    <div
      ref={containerRef}
      className="relative size-full touch-none overflow-hidden bg-background select-none"
      data-testid="map-canvas"
    >
      {size && (
        <Stage ref={stageRef} width={size.width} height={size.height}>
          {layers}
          <PreviewLayers scene={scene} colors={colors} />
          <PresenceLayer selfId={GM_PEER.id} sceneId={scene.id} showViewports />
          <SelectionLayer
            layerRef={selectionLayerRef}
            elementsLayerRef={elementsLayerRef}
            transformerRef={transformerRef}
            marqueeRef={marqueeRef}
            map={scene.map}
            net={scene.net}
            selectedIds={selectedIds}
            colors={colors}
            coarsePointer={coarsePointer}
            scale={PX_PER_METER * zoom}
            onTransformStart={onTransformStart}
            onTransform={onTransform}
            onTransformEnd={onTransformEnd}
          />
        </Stage>
      )}
      <TextEditorOverlay elementsLayerRef={elementsLayerRef} />
      <ContextMenuHost
        position={menu?.position ?? null}
        items={menu?.items ?? []}
        ignoreSelectMs={menu?.ignoreSelectMs}
        onClose={closeMenu}
      />
      <GroupBreadcrumb map={scene.map} />
      <PlayerViewToggle />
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
