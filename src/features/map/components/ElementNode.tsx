import { memo, useCallback, useMemo, type ReactElement } from 'react'
import { Circle, Ellipse, Group, Image as KonvaImage, Line, Rect, Text } from 'react-konva'
import { mapElementsDeep, walkElements, type ArchetypeSource, type CompoundElement, type DeviceElement, type MapElement, type Project } from '@/model'
import type { ElementPatch } from '../interaction'
import { useEditorStore } from '../editorStore'
import { compoundGeometry, ringToFlat } from '../boolean/compoundGeometry'
import { RingsShape } from './RingsShape'
import { ACCESS_POINT_RADIUS, DEVICE_SIZE, TEXT_LINE_HEIGHT, TEXT_SUPER } from '../geometry'
import { AreaNode } from './AreaNode'
import { GlyphShapes, TokenNode } from './TokenNode'
import { DEVICE_GLYPHS } from '../tokenIcons'
import type { ThemeColors } from '../useThemeColors'
import { useAssetImage } from './useAssetImage'

export const FONT_FAMILY = "'Jost Variable', Jost, sans-serif"

/** Minimum hit width (metres) so thin strokes stay easy to pick. */
const HIT_WIDTH = 0.4

/** What a group needs to render its children: lookups the layer level passes element by element. */
export interface ElementTreeContext {
  assets: Project['assets']
  /** Tokens that are combatants of the encounter. */
  inCombat: ReadonlySet<string>
  activeToken: string | null
  /** Groups the editor is inside; everything off this path is dimmed. */
  scope: readonly string[]
  /** The scene has walls: tokens leave their vision cone to the sight layer. */
  sightActive: boolean
}

/** Opacity of elements outside the group being edited. */
export const OUTSIDE_SCOPE_OPACITY = 0.5

interface ElementNodeProps {
  element: MapElement
  colors: ThemeColors
  /** Asset data URL for image elements. */
  assetDataUrl?: string
  /** Changes when webfonts finish loading so text is re-measured. */
  fontKey: string
  /** Built-in overrides + custom archetypes of the project (tokens resolve their look from it). */
  archetypes: ArchetypeSource
  /** False for locked elements / locked layers: they are drawn but never hit-tested. */
  interactive?: boolean
  /** Token is a combatant of the encounter (shows its HP bar). */
  inCombat?: boolean
  /** It is this token's turn. */
  activeTurn?: boolean
  /** Needed by groups (children lookups) and for dimming outside the edited group. */
  tree?: ElementTreeContext
  /** Nesting level (0 = layer level). */
  depth?: number
  /** Every ancestor is on the path of the edited group (always true at layer level). */
  chain?: boolean
  /** Summed rotation of the ancestor groups (keeps token labels upright). */
  frameRotation?: number
}

/** Low obstacles (blocking only below eye height) are drawn lighter than full-height walls. */
const lowObstacleOpacity = (el: { occluder?: { heightM: number | null } | null }): number | undefined =>
  el.occluder && el.occluder.heightM !== null ? 0.6 : undefined

const common = (el: MapElement, interactive = true) => ({
  id: el.id,
  name: 'element',
  x: el.x,
  y: el.y,
  rotation: el.rotation,
  listening: interactive,
})

function Label({ text, y, size, color, fontKey }: { text: string; y: number; size: number; color: string; fontKey: string }) {
  if (!text) return null
  const w = 12
  return (
    <Group y={y} scaleX={1 / TEXT_SUPER} scaleY={1 / TEXT_SUPER} listening={false}>
      <Text
        key={fontKey}
        text={text}
        x={(-w / 2) * TEXT_SUPER}
        width={w * TEXT_SUPER}
        align="center"
        fontSize={size * TEXT_SUPER}
        fontFamily={FONT_FAMILY}
        fill={color}
        listening={false}
      />
    </Group>
  )
}

function ImageNode({ element, dataUrl, interactive }: { element: Extract<MapElement, { type: 'image' }>; dataUrl?: string; interactive: boolean }) {
  const image = useAssetImage(element.assetId, dataUrl)
  return (
    <KonvaImage
      {...common(element, interactive)}
      image={image ?? undefined}
      width={element.width}
      height={element.height}
      perfectDrawEnabled={false}
    />
  )
}

/** Stroke of the child outlines drawn while a compound is being edited. */
const CHILD_OUTLINE_WIDTH = 0.06
const CHILD_OUTLINE_DASH = [0.3, 0.2]

/** The live gesture patches, only when they touch a descendant of the compound (else null: no re-render per frame). */
function relevantPatches(
  patches: Readonly<Record<string, ElementPatch>> | null,
  compound: CompoundElement,
): Readonly<Record<string, ElementPatch>> | null {
  if (!patches) return null
  let hit = false
  walkElements(compound.children, (el) => {
    if (patches[el.id]) hit = true
  })
  return hit ? patches : null
}

/** The compound with the in-flight patches applied to its descendants (its own pose stays). */
function withLiveChildren(compound: CompoundElement, patches: Readonly<Record<string, ElementPatch>>): CompoundElement {
  const children = mapElementsDeep(compound.children, (el) => {
    const patch = patches[el.id]
    return patch ? ({ ...el, ...patch } as MapElement) : el
  })
  return children === compound.children ? compound : { ...compound, children }
}

/** Closed rings (flat) of the compound's result in its own frame. */
function resultRings(compound: CompoundElement): number[][] {
  return compoundGeometry(compound).flatMap((polygon) => polygon.map(ringToFlat))
}

/** Dashed, see-through outline of one child shape while its compound is entered. */
function ChildOutline({ child, colors, interactive }: { child: MapElement; colors: ThemeColors; interactive: boolean }) {
  const style = {
    stroke: colors.ring,
    strokeWidth: CHILD_OUTLINE_WIDTH,
    dash: CHILD_OUTLINE_DASH,
    fill: 'transparent',
    hitStrokeWidth: HIT_WIDTH,
    perfectDrawEnabled: false,
  }
  switch (child.type) {
    case 'rect':
      return <Rect {...common(child, interactive)} {...style} width={child.width} height={child.height} />
    case 'ellipse':
      return <Ellipse {...common(child, interactive)} {...style} radiusX={child.radiusX} radiusY={child.radiusY} />
    case 'line':
      return <Line {...common(child, interactive)} {...style} points={child.points} closed={child.closed} fill={child.closed ? 'transparent' : undefined} />
    case 'area': {
      const g = child.geometry
      if (g.shape === 'rect') return <Rect {...common(child, interactive)} {...style} width={g.width} height={g.height} />
      if (g.shape === 'circle') return <Circle {...common(child, interactive)} {...style} radius={g.radius} />
      return <Line {...common(child, interactive)} {...style} points={g.points} closed />
    }
    case 'compound':
      return (
        <Group {...common(child, interactive)}>
          <RingsShape rings={resultRings(child)} stroke={colors.ring} strokeWidth={CHILD_OUTLINE_WIDTH} dash={CHILD_OUTLINE_DASH} fill="transparent" hitStrokeWidth={HIT_WIDTH} listening={interactive} />
        </Group>
      )
    default:
      return null
  }
}

/** A boolean shape: the operation's result drawn with the compound's own style (children stay hidden until entered). */
function CompoundNode({ el, colors, interactive, entered }: { el: CompoundElement; colors: ThemeColors; interactive: boolean; entered: boolean }) {
  const select = useCallback((s: { livePatches: Readonly<Record<string, ElementPatch>> | null }) => relevantPatches(s.livePatches, el), [el])
  const patches = useEditorStore(select)
  const geometry = useMemo(() => (patches ? withLiveChildren(el, patches) : el), [el, patches])
  const rings = useMemo(() => resultRings(geometry), [geometry])
  return (
    <Group {...common(el, interactive)}>
      <RingsShape
        rings={rings}
        fill={el.fill ?? undefined}
        stroke={el.stroke}
        strokeWidth={el.strokeWidth}
        hitStrokeWidth={Math.max(el.strokeWidth, HIT_WIDTH)}
        opacity={lowObstacleOpacity(el)}
        listening={interactive && !entered}
      />
      {entered &&
        el.children.map((child) => (
          <ChildOutline key={child.id} child={child} colors={colors} interactive={interactive && !child.locked} />
        ))}
    </Group>
  )
}

/** Opacity of the devices that do not belong to the control node being shown. */
const UNFOCUSED_DEVICE_OPACITY = 0.3

/**
 * A device: a square with its label. A linked one carries a small net-blue dot in its corner; while
 * a control node is shown (focusedNodeId) its devices get a net-blue outline and the rest is dimmed.
 */
function DeviceNode({ el, colors, fontKey, interactive }: { el: DeviceElement; colors: ThemeColors; fontKey: string; interactive: boolean }) {
  const focused = useEditorStore((s) => s.focusedNodeId)
  const mine = focused !== null && el.nodeRef?.contentId === focused
  const half = DEVICE_SIZE / 2
  return (
    <Group {...common(el, interactive)} opacity={focused !== null && !mine ? UNFOCUSED_DEVICE_OPACITY : 1}>
      {mine && (
        <Rect
          x={-half - 0.2}
          y={-half - 0.2}
          width={DEVICE_SIZE + 0.4}
          height={DEVICE_SIZE + 0.4}
          stroke={colors.net}
          strokeWidth={0.14}
          listening={false}
          perfectDrawEnabled={false}
        />
      )}
      <Rect
        x={-half}
        y={-half}
        width={DEVICE_SIZE}
        height={DEVICE_SIZE}
        fill={colors.background}
        stroke={colors.foreground}
        strokeWidth={0.08}
        perfectDrawEnabled={false}
      />
      <GlyphShapes node={DEVICE_GLYPHS[el.kind]} size={DEVICE_SIZE * 0.72} color={colors.foreground} />
      {el.nodeRef && (
        <Circle x={half} y={-half} radius={0.22} fill={colors.net} stroke={colors.background} strokeWidth={0.06} listening={false} perfectDrawEnabled={false} />
      )}
      <Label text={el.label} y={half + 0.15} size={0.4} color={colors.foreground} fontKey={fontKey} />
    </Group>
  )
}

function renderElement({
  element: el,
  colors,
  assetDataUrl,
  fontKey,
  archetypes,
  interactive = true,
  inCombat = false,
  activeTurn = false,
  tree,
  depth = 0,
  chain = true,
  frameRotation = 0,
}: ElementNodeProps): ReactElement | null {
  switch (el.type) {
    case 'group':
      return (
        <Group {...common(el, interactive)}>
          {el.children.map((child) => (
            <ElementNode
              key={child.id}
              element={child}
              colors={colors}
              fontKey={fontKey}
              archetypes={archetypes}
              interactive={interactive && !child.locked}
              inCombat={tree?.inCombat.has(child.id) ?? false}
              activeTurn={tree?.activeToken === child.id}
              assetDataUrl={child.type === 'image' ? tree?.assets[child.assetId]?.dataUrl : undefined}
              tree={tree}
              depth={depth + 1}
              frameRotation={frameRotation + el.rotation}
              chain={chain && !isDimmed(tree, depth, chain, el.id)}
            />
          ))}
        </Group>
      )
    case 'compound':
      return <CompoundNode el={el} colors={colors} interactive={interactive} entered={tree?.scope.includes(el.id) ?? false} />
    case 'rect':
      return (
        <Rect
          {...common(el, interactive)}
          width={el.width}
          height={el.height}
          stroke={el.stroke}
          strokeWidth={el.strokeWidth}
          hitStrokeWidth={Math.max(el.strokeWidth, HIT_WIDTH)}
          fill={el.fill ?? undefined}
          opacity={lowObstacleOpacity(el)}
          perfectDrawEnabled={false}
        />
      )
    case 'ellipse':
      return (
        <Ellipse
          {...common(el, interactive)}
          radiusX={el.radiusX}
          radiusY={el.radiusY}
          stroke={el.stroke}
          strokeWidth={el.strokeWidth}
          hitStrokeWidth={Math.max(el.strokeWidth, HIT_WIDTH)}
          fill={el.fill ?? undefined}
          opacity={lowObstacleOpacity(el)}
          perfectDrawEnabled={false}
        />
      )
    case 'line':
      if (el.closed && el.holes && el.holes.length > 0) {
        return (
          <Group {...common(el, interactive)}>
            <RingsShape
              rings={[el.points, ...el.holes]}
              fill={el.fill ?? undefined}
              stroke={el.stroke}
              strokeWidth={el.strokeWidth}
              hitStrokeWidth={Math.max(el.strokeWidth, HIT_WIDTH)}
              dash={el.dashed ? [el.strokeWidth * 4, el.strokeWidth * 3] : undefined}
              opacity={lowObstacleOpacity(el)}
              listening={interactive}
            />
          </Group>
        )
      }
      return (
        <Line
          {...common(el, interactive)}
          points={el.points}
          closed={el.closed}
          stroke={el.stroke}
          strokeWidth={el.strokeWidth}
          hitStrokeWidth={Math.max(el.strokeWidth, HIT_WIDTH)}
          fill={el.closed ? (el.fill ?? undefined) : undefined}
          dash={el.dashed ? [el.strokeWidth * 4, el.strokeWidth * 3] : undefined}
          opacity={lowObstacleOpacity(el)}
          lineJoin="round"
          perfectDrawEnabled={false}
        />
      )
    case 'freehand':
      return (
        <Line
          {...common(el, interactive)}
          points={el.points}
          tension={0.4}
          stroke={el.stroke}
          strokeWidth={el.strokeWidth}
          hitStrokeWidth={Math.max(el.strokeWidth, HIT_WIDTH)}
          lineCap="round"
          lineJoin="round"
          perfectDrawEnabled={false}
        />
      )
    case 'text':
      return (
        <Group {...common(el, interactive)} scaleX={1 / TEXT_SUPER} scaleY={1 / TEXT_SUPER}>
          <Text
            key={fontKey}
            text={el.text}
            fontSize={el.fontSize * TEXT_SUPER}
            fontFamily={FONT_FAMILY}
            lineHeight={TEXT_LINE_HEIGHT}
            fill={el.color}
          />
        </Group>
      )
    case 'image':
      return <ImageNode element={el} dataUrl={assetDataUrl} interactive={interactive} />
    case 'token':
      return <TokenNode element={el} archetypes={archetypes} colors={colors} fontKey={fontKey} interactive={interactive} inCombat={inCombat} activeTurn={activeTurn} frameRotation={frameRotation} hideVision={tree?.sightActive ?? false} />
    case 'area':
      return <AreaNode element={el} colors={colors} fontKey={fontKey} interactive={interactive} />
    case 'device':
      return <DeviceNode el={el} colors={colors} fontKey={fontKey} interactive={interactive} />
    case 'accessPoint':
      return (
        <Group {...common(el, interactive)}>
          <Circle radius={el.rangeM} stroke={colors.net} strokeWidth={0.08} dash={[0.5, 0.35]} listening={false} perfectDrawEnabled={false} />
          <Circle radius={ACCESS_POINT_RADIUS} fill={colors.net} perfectDrawEnabled={false} />
          <Label text={el.label} y={ACCESS_POINT_RADIUS + 0.15} size={0.4} color={colors.foreground} fontKey={fontKey} />
        </Group>
      )
  }
}

/** Off the path of the entered groups (only the outermost off-path element is dimmed). */
function isDimmed(tree: ElementTreeContext | undefined, depth: number, chain: boolean, id: string): boolean {
  return !!tree && chain && tree.scope.length > depth && tree.scope[depth] !== id
}

function ElementNodeImpl(props: ElementNodeProps) {
  const node = renderElement(props)
  if (!isDimmed(props.tree, props.depth ?? 0, props.chain ?? true, props.element.id)) return node
  return <Group opacity={OUTSIDE_SCOPE_OPACITY}>{node}</Group>
}

export const ElementNode = memo(ElementNodeImpl)
