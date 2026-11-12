import { memo } from 'react'
import { Circle, Ellipse, Group, Image as KonvaImage, Line, Rect, Text } from 'react-konva'
import type { MapElement } from '@/model'
import { ACCESS_POINT_RADIUS, DEVICE_SIZE, TEXT_LINE_HEIGHT, TEXT_SUPER, TOKEN_RADIUS } from '../geometry'
import type { ThemeColors } from '../useThemeColors'
import { useAssetImage } from './useAssetImage'

export const FONT_FAMILY = "'Jost Variable', Jost, sans-serif"

/** Minimum hit width (metres) so thin strokes stay easy to pick. */
const HIT_WIDTH = 0.4

interface ElementNodeProps {
  element: MapElement
  colors: ThemeColors
  /** Asset data URL for image elements. */
  assetDataUrl?: string
  /** Changes when webfonts finish loading so text is re-measured. */
  fontKey: string
  /** False for locked elements / locked layers: they are drawn but never hit-tested. */
  interactive?: boolean
}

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

function TokenNode({ element, colors, fontKey, interactive }: { element: Extract<MapElement, { type: 'token' }>; colors: ThemeColors; fontKey: string; interactive: boolean }) {
  const side = { player: colors.foreground, enemy: colors.primary, neutral: colors.mutedForeground }[element.side]
  return (
    <Group {...common(element, interactive)}>
      <Circle radius={TOKEN_RADIUS} fill={element.color ?? side} stroke={colors.foreground} strokeWidth={0.06} perfectDrawEnabled={false} />
      <Label text={element.label} y={TOKEN_RADIUS + 0.15} size={0.4} color={colors.foreground} fontKey={fontKey} />
    </Group>
  )
}

function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

function AreaNode({ element, colors, fontKey, interactive }: { element: Extract<MapElement, { type: 'area' }>; colors: ThemeColors; fontKey: string; interactive: boolean }) {
  const g = element.geometry
  const shapeProps = {
    fill: element.pattern === 'outline' ? undefined : withAlpha(element.color, element.pattern === 'solid' ? 0.35 : 0.18),
    stroke: element.color,
    strokeWidth: 0.1,
    hitStrokeWidth: HIT_WIDTH,
    dash: element.pattern === 'hatched' ? [0.3, 0.2] : undefined,
    perfectDrawEnabled: false,
  }
  return (
    <Group {...common(element, interactive)}>
      {g.shape === 'rect' ? (
        <Rect width={g.width} height={g.height} {...shapeProps} />
      ) : g.shape === 'circle' ? (
        <Circle radius={g.radius} {...shapeProps} />
      ) : (
        <Line points={g.points} closed {...shapeProps} />
      )}
      <Label text={element.label} y={-0.6} size={0.5} color={colors.foreground} fontKey={fontKey} />
    </Group>
  )
}

function ElementNodeImpl({ element: el, colors, assetDataUrl, fontKey, interactive = true }: ElementNodeProps) {
  switch (el.type) {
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
      return <TokenNode element={el} colors={colors} fontKey={fontKey} interactive={interactive} />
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

export const ElementNode = memo(ElementNodeImpl)
