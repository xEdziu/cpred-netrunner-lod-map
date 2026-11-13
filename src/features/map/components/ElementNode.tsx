import { memo, type ReactElement } from 'react'
import { Circle, Ellipse, Group, Image as KonvaImage, Line, Rect, Text } from 'react-konva'
import type { ArchetypeSource, MapElement, Project } from '@/model'
import { ACCESS_POINT_RADIUS, DEVICE_SIZE, TEXT_LINE_HEIGHT, TEXT_SUPER } from '../geometry'
import { AreaNode } from './AreaNode'
import { TokenNode } from './TokenNode'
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
      return (
        <Group {...common(el, interactive)}>
          <Rect
            x={-DEVICE_SIZE / 2}
            y={-DEVICE_SIZE / 2}
            width={DEVICE_SIZE}
            height={DEVICE_SIZE}
            fill={colors.background}
            stroke={colors.foreground}
            strokeWidth={0.08}
            perfectDrawEnabled={false}
          />
          <Label text={el.label} y={DEVICE_SIZE / 2 + 0.15} size={0.4} color={colors.foreground} fontKey={fontKey} />
        </Group>
      )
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
