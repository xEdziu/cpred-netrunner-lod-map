import { useCallback, useEffect, useMemo, type RefObject } from 'react'
import type Konva from 'konva'
import { Layer, Rect, Transformer } from 'react-konva'
import type { NetArchitecture, TacticalMap } from '@/model'
import { withAlpha } from '../canvasColors'
import { elementBBox } from '../geometry'
import { isTransformable, rotationSnapAngles, transformerConfig } from '../interaction'
import { allElements, editableIds } from '../selection'
import type { ThemeColors } from '../useThemeColors'
import { DraftShape } from './DraftShape'
import { LinkLines } from './LinkLines'
import { indexNodesById } from './konvaHit'

const ROTATION_SNAPS = rotationSnapAngles()
const HIGHLIGHT_PAD_M = 0.1
const MIN_BOX_PX = 6

function useShiftKey(onChange: (shift: boolean) => unknown): void {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => onChange(e.shiftKey)
    const reset = () => onChange(false)
    window.addEventListener('keydown', handler)
    window.addEventListener('keyup', handler)
    window.addEventListener('blur', reset)
    return () => {
      window.removeEventListener('keydown', handler)
      window.removeEventListener('keyup', handler)
      window.removeEventListener('blur', reset)
    }
  }, [onChange])
}

interface SelectionLayerProps {
  layerRef: RefObject<Konva.Layer | null>
  elementsLayerRef: RefObject<Konva.Layer | null>
  transformerRef: RefObject<Konva.Transformer | null>
  marqueeRef: RefObject<Konva.Rect | null>
  map: TacticalMap
  /** Control nodes the link labels of selected devices are read from. */
  net: NetArchitecture
  selectedIds: readonly string[]
  colors: ThemeColors
  coarsePointer: boolean
  /** Pixels per metre of the current view. */
  scale: number
  onTransformStart: () => void
  onTransform: () => void
  onTransformEnd: () => void
}

/** Selection chrome (layer 3): Transformer for sized shapes, outlines for the rest, marquee. */
export function SelectionLayer({
  layerRef,
  elementsLayerRef,
  transformerRef,
  marqueeRef,
  map,
  net,
  selectedIds,
  colors,
  coarsePointer,
  scale,
  onTransformStart,
  onTransform,
  onTransformEnd,
}: SelectionLayerProps) {
  const selected = useMemo(() => {
    const editable = new Set(editableIds(map, selectedIds))
    return allElements(map).filter((x) => editable.has(x.el.id))
  }, [map, selectedIds])
  const transformable = useMemo(
    () => selected.filter((x) => isTransformable(x.el.type)).map((x) => x.el),
    [selected],
  )
  const outlined = useMemo(() => selected.filter((x) => !isTransformable(x.el.type)), [selected])
  const config = useMemo(() => transformerConfig(transformable), [transformable])

  // Attach the Transformer to the live Konva nodes of the selected elements.
  useEffect(() => {
    const tr = transformerRef.current
    const layer = elementsLayerRef.current
    if (!tr || !layer) return
    const wanted = new Set(transformable.map((el) => el.id))
    // elements inside groups are nested Konva nodes: look at every depth
    const nodes: Konva.Node[] = []
    indexNodesById(layer).forEach((n, id) => {
      if (wanted.has(id)) nodes.push(n)
    })
    tr.nodes(nodes)
    tr.getLayer()?.batchDraw()
  }, [transformable, elementsLayerRef, transformerRef])

  // Rotation snaps to 15 degrees only while Shift is held.
  const onShift = useCallback(
    (shift: boolean) => transformerRef.current?.rotationSnaps(shift ? ROTATION_SNAPS : []),
    [transformerRef],
  )
  useShiftKey(onShift)

  const anchor = coarsePointer ? 28 : 9
  return (
    <Layer ref={layerRef}>
      {outlined.map(({ el, parent }) => {
        const box = elementBBox(el, parent)
        return (
          <Rect
            key={el.id}
            id={`hl-${el.id}`}
            x={box.minX - HIGHLIGHT_PAD_M}
            y={box.minY - HIGHLIGHT_PAD_M}
            width={box.maxX - box.minX + HIGHLIGHT_PAD_M * 2}
            height={box.maxY - box.minY + HIGHLIGHT_PAD_M * 2}
            stroke={colors.ring}
            strokeWidth={2}
            strokeScaleEnabled={false}
            listening={false}
          />
        )
      })}
      <LinkLines map={map} net={net} selectedIds={selectedIds} colors={colors} scale={scale} />
      <DraftShape colors={colors} scale={scale} />
      <Transformer
        ref={transformerRef}
        keepRatio={config.keepRatio}
        enabledAnchors={config.enabledAnchors}
        flipEnabled={false}
        rotationSnapTolerance={8}
        rotateAnchorOffset={coarsePointer ? 48 : 24}
        borderStroke={colors.ring}
        borderStrokeWidth={1.5}
        anchorStroke={colors.ring}
        anchorFill={colors.background}
        anchorStrokeWidth={1.5}
        anchorSize={anchor}
        anchorCornerRadius={0}
        padding={2}
        ignoreStroke
        boundBoxFunc={(oldBox, newBox) =>
          Math.abs(newBox.width) < MIN_BOX_PX || Math.abs(newBox.height) < MIN_BOX_PX ? oldBox : newBox
        }
        onTransformStart={onTransformStart}
        onTransform={onTransform}
        onTransformEnd={onTransformEnd}
      />
      <Rect
        ref={marqueeRef}
        visible={false}
        listening={false}
        stroke={colors.ring}
        strokeWidth={1}
        strokeScaleEnabled={false}
        dash={[4, 3]}
        fill={withAlpha(colors.ring, 0.1)}
      />
    </Layer>
  )
}
