import { useCallback, useMemo, useRef } from 'react'
import Konva from 'konva'
import { Circle, Ellipse, Group, Line, Path, Rect, Text, Wedge } from 'react-konva'
import { ICON_INITIALS, resolveArchetype } from '@/model'
import type { ArchetypeSource, TokenElement } from '@/model'
import { isLightColor, withAlpha } from '../canvasColors'
import { TEXT_SUPER } from '../geometry'
import { iconNode, type IconNode } from '../tokenIcons'
import { WOUND_YELLOW, woundState } from '../../encounter/encounter'
import {
  tokenFill,
  tokenInitials,
  tokenRingColor,
  tokenRingShape,
  tokenRingWidth,
  tokenShapePoints,
  visionWedgeRotation,
} from '../tokens'
import {
  FONT_FAMILY,
  TOKEN_BAR_GAP_M as BAR_GAP_M,
  TOKEN_BAR_HEIGHT_M as BAR_HEIGHT_M,
  TOKEN_LABEL_GAP_M as LABEL_GAP_M,
  TOKEN_LABEL_SIZE_M as LABEL_SIZE_M,
  TOKEN_LABEL_WIDTH_M as LABEL_WIDTH_M,
  TOKEN_OUTLINE as OUTLINE,
} from '../renderStyle'
import type { ThemeColors } from '../useThemeColors'


const num = (v: string | number | undefined, fallback = 0): number => {
  const n = typeof v === 'number' ? v : parseFloat(v ?? '')
  return Number.isFinite(n) ? n : fallback
}

const pairs = (v: string | number | undefined): number[] =>
  String(v ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number)
    .filter(Number.isFinite)

/** A lucide icon as Konva shapes (vector, crisp at any zoom), fitted into a `size` metre square. */
export function GlyphShapes({ node, size, color }: { node: IconNode; size: number; color: string }) {
  const stroke = { stroke: color, strokeWidth: 2, lineCap: 'round' as const, lineJoin: 'round' as const, listening: false }
  const k = size / 24
  return (
    <Group x={0} y={0} offsetX={12} offsetY={12} scaleX={k} scaleY={k} listening={false}>
      {node.map(([tag, a], i) => {
        switch (tag) {
          case 'path':
            return <Path key={i} data={String(a.d ?? '')} {...stroke} />
          case 'circle':
            return <Circle key={i} x={num(a.cx)} y={num(a.cy)} radius={num(a.r)} {...stroke} />
          case 'ellipse':
            return <Ellipse key={i} x={num(a.cx)} y={num(a.cy)} radiusX={num(a.rx)} radiusY={num(a.ry)} {...stroke} />
          case 'rect':
            return (
              <Rect
                key={i}
                x={num(a.x)}
                y={num(a.y)}
                width={num(a.width)}
                height={num(a.height)}
                cornerRadius={num(a.rx)}
                {...stroke}
              />
            )
          case 'line':
            return <Line key={i} points={[num(a.x1), num(a.y1), num(a.x2), num(a.y2)]} {...stroke} />
          case 'polyline':
            return <Line key={i} points={pairs(a.points)} {...stroke} />
          case 'polygon':
            return <Line key={i} points={pairs(a.points)} closed {...stroke} />
          default:
            return null
        }
      })}
    </Group>
  )
}

interface TokenNodeProps {
  element: TokenElement
  archetypes: ArchetypeSource
  colors: ThemeColors
  fontKey: string
  interactive: boolean
  /** Token is in the encounter: its HP bar is always shown. */
  inCombat?: boolean
  /** It is this token's turn: ring in the primary colour. */
  activeTurn?: boolean
  /** Summed rotation of the groups the token sits in (the label stays upright inside them). */
  frameRotation?: number
  /** The cone is drawn by the sight layer (the scene has walls). */
  hideVision?: boolean
}


/**
 * Token = silhouette by archetype shape + glyph, filled by side. Label and vision cone live in the
 * same group so they follow drags; the Transformer only sees the body (see getClientRect below).
 */
export function TokenNode({ element, archetypes, colors, fontKey, interactive, inCombat = false, activeTurn = false, frameRotation = 0, hideVision = false }: TokenNodeProps) {
  const archetype = useMemo(
    () => resolveArchetype(archetypes, element.archetypeId),
    [archetypes, element.archetypeId],
  )
  const r = element.size / 2
  const fill = tokenFill(element.side, element.color, colors)
  const ink = isLightColor(fill) ? OUTLINE : '#FFFFFF'
  const points = tokenShapePoints(archetype.shape, r)
  const ringW = Math.max(0.05, r * 0.09)
  const initials = archetype.icon === ICON_INITIALS ? tokenInitials(element.label) : ''
  const glyph = archetype.icon && archetype.icon !== ICON_INITIALS ? iconNode(archetype.icon) : null
  const glyphSize = archetype.shape === 'triangle' ? r * 0.85 : archetype.shape === 'ring' ? r * 0.8 : r * 1.05
  const showNotch = element.rotation % 360 !== 0 || element.vision !== null
  const sideColor = tokenFill(element.side, element.color, colors)
  // archetype ring right outside the body, over a thin dark separator so it reads on any background
  const rimW = tokenRingWidth(element.size)
  const rimColor = tokenRingColor(archetypes, element.archetypeId)
  const rim = tokenRingShape(archetype.shape, r, rimW)
  const rimStroke = { lineJoin: 'round' as const, listening: false, perfectDrawEnabled: false }

  // The Transformer measures the node; keep it to the body so label and cone do not count.
  const bodyRef = useRef<Konva.Group>(null)
  const attach = useCallback((node: Konva.Group | null) => {
    if (!node) return
    node.getClientRect = (config) =>
      bodyRef.current
        ? bodyRef.current.getClientRect(config)
        : Konva.Group.prototype.getClientRect.call(node, config)
  }, [])

  // The label stays upright and below the token whatever the rotation.
  const upright = -(element.rotation + frameRotation)
  const rad = (upright * Math.PI) / 180
  const d = r + rimW + LABEL_GAP_M
  const labelX = -d * Math.sin(rad)
  const labelY = d * Math.cos(rad)

  // HP bar above the token (upright), for combatants and for anyone who lost HP.
  const showBar = inCombat || element.hp.current < element.hp.max
  const wound = woundState(element.hp)
  const barW = Math.max(element.size * 1.1, 0.8)
  const barFill = wound === 'mortallyWounded' ? colors.primary : wound === 'seriouslyWounded' ? WOUND_YELLOW : colors.foreground
  const barFraction = Math.min(Math.max(element.hp.current / element.hp.max, 0), 1)
  const barD = r + rimW + BAR_GAP_M + BAR_HEIGHT_M / 2
  const barX = barD * Math.sin(rad)
  const barY = -barD * Math.cos(rad)

  // While the Transformer rotates the node (before the model is updated) keep label and bar upright.
  const onTransform = (e: Konva.KonvaEventObject<Event>) => {
    const node = e.currentTarget as Konva.Group
    const up = -(node.rotation() + frameRotation)
    const a = (up * Math.PI) / 180
    node.findOne('.token-label')?.setAttrs({ x: -d * Math.sin(a), y: d * Math.cos(a), rotation: up })
    node.findOne('.token-bar')?.setAttrs({ x: barD * Math.sin(a), y: -barD * Math.cos(a), rotation: up })
  }

  const vision = element.vision
  return (
    <Group
      ref={attach}
      id={element.id}
      name="element"
      x={element.x}
      y={element.y}
      rotation={element.rotation}
      listening={interactive}
      onTransform={onTransform}
    >
      {vision &&
        !hideVision &&
        (vision.angleDeg >= 360 ? (
          <Circle
            radius={vision.rangeM}
            fill={withAlpha(sideColor, 0.14)}
            stroke={withAlpha(sideColor, 0.55)}
            strokeWidth={0.05}
            listening={false}
            perfectDrawEnabled={false}
          />
        ) : (
          <Wedge
            radius={vision.rangeM}
            angle={vision.angleDeg}
            rotation={visionWedgeRotation(vision.angleDeg)}
            fill={withAlpha(sideColor, 0.14)}
            stroke={withAlpha(sideColor, 0.55)}
            strokeWidth={0.05}
            listening={false}
            perfectDrawEnabled={false}
          />
        ))}
      {activeTurn && (
        <Circle
          radius={r + rimW + Math.max(0.1, r * 0.1)}
          stroke={colors.primary}
          strokeWidth={Math.max(0.14, r * 0.14)}
          listening={false}
          perfectDrawEnabled={false}
        />
      )}
      <Group ref={bodyRef}>
        {rim.kind === 'circle' ? (
          <>
            <Circle radius={rim.radius} stroke={OUTLINE} strokeWidth={rimW + 0.06} {...rimStroke} />
            <Circle radius={rim.radius} stroke={rimColor} strokeWidth={rimW} {...rimStroke} />
          </>
        ) : (
          <>
            <Line points={rim.points} closed stroke={OUTLINE} strokeWidth={rimW + 0.06} {...rimStroke} />
            <Line points={rim.points} closed stroke={rimColor} strokeWidth={rimW} {...rimStroke} />
          </>
        )}
        {points ? (
          <Line points={points} closed fill={fill} stroke={OUTLINE} strokeWidth={0.05} lineJoin="round" perfectDrawEnabled={false} />
        ) : (
          <Circle radius={r} fill={fill} stroke={OUTLINE} strokeWidth={archetype.shape === 'ring' ? 0.08 : 0.05} perfectDrawEnabled={false} />
        )}
        {archetype.shape === 'ring' && (
          <>
            <Circle radius={r * 0.84} stroke={ink} strokeWidth={ringW} listening={false} perfectDrawEnabled={false} />
            <Circle radius={r * 0.66} stroke={ink} strokeWidth={ringW} listening={false} perfectDrawEnabled={false} />
          </>
        )}
        {glyph && <GlyphShapes node={glyph} size={glyphSize} color={ink} />}
        {initials && (
          <Group scaleX={1 / TEXT_SUPER} scaleY={1 / TEXT_SUPER} listening={false}>
            <Text
              key={fontKey}
              text={initials}
              x={-r * TEXT_SUPER}
              y={-r * TEXT_SUPER}
              width={2 * r * TEXT_SUPER}
              height={2 * r * TEXT_SUPER}
              align="center"
              verticalAlign="middle"
              fontStyle="bold"
              fontSize={r * (initials.length > 1 ? 0.95 : 1.2) * TEXT_SUPER}
              fontFamily={FONT_FAMILY}
              fill={ink}
              listening={false}
            />
          </Group>
        )}
        {showNotch && (
          <Line
            points={[r * 0.98, 0, r * 0.68, -r * 0.2, r * 0.68, r * 0.2]}
            closed
            fill={ink}
            stroke={OUTLINE}
            strokeWidth={0.03}
            lineJoin="round"
            listening={false}
            perfectDrawEnabled={false}
          />
        )}
      </Group>
      {showBar && (
        <Group name="token-bar" x={barX} y={barY} rotation={upright} listening={false}>
          <Rect
            x={-barW / 2}
            y={-BAR_HEIGHT_M / 2}
            width={barW}
            height={BAR_HEIGHT_M}
            fill={withAlpha(colors.foreground, 0.3)}
            stroke={OUTLINE}
            strokeWidth={0.04}
            listening={false}
            perfectDrawEnabled={false}
          />
          {barFraction > 0 && (
            <Rect
              x={-barW / 2}
              y={-BAR_HEIGHT_M / 2}
              width={barW * barFraction}
              height={BAR_HEIGHT_M}
              fill={barFill}
              listening={false}
              perfectDrawEnabled={false}
            />
          )}
        </Group>
      )}
      {element.label && (
        <Group name="token-label" x={labelX} y={labelY} rotation={upright} scaleX={1 / TEXT_SUPER} scaleY={1 / TEXT_SUPER} listening={false}>
          <Text
            key={fontKey}
            text={element.label}
            x={(-LABEL_WIDTH_M / 2) * TEXT_SUPER}
            width={LABEL_WIDTH_M * TEXT_SUPER}
            align="center"
            wrap="none"
            ellipsis
            fontSize={LABEL_SIZE_M * TEXT_SUPER}
            fontFamily={FONT_FAMILY}
            fill={colors.foreground}
            listening={false}
          />
        </Group>
      )}
    </Group>
  )
}

