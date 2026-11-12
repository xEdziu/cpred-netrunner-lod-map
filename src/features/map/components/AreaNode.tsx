import { useMemo } from 'react'
import type Konva from 'konva'
import { Circle, Group, Line, Rect, Shape, Text } from 'react-konva'
import type { AreaElement } from '@/model'
import { withAlpha } from '../canvasColors'
import { hatchLines } from '../areas'
import { TEXT_SUPER, type BBox } from '../geometry'
import type { ThemeColors } from '../useThemeColors'

const FONT_FAMILY = "'Jost Variable', Jost, sans-serif"
/** Minimum hit width (metres) so thin outlines stay easy to pick. */
const HIT_WIDTH = 0.4
const STROKE_M = 0.1
const HATCH_STROKE_M = 0.05
const LABEL_SIZE_M = 0.4

function localBox(g: AreaElement['geometry']): BBox {
  if (g.shape === 'rect') return { minX: 0, minY: 0, maxX: g.width, maxY: g.height }
  if (g.shape === 'circle') return { minX: -g.radius, minY: -g.radius, maxX: g.radius, maxY: g.radius }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (let i = 0; i + 1 < g.points.length; i += 2) {
    minX = Math.min(minX, g.points[i])
    maxX = Math.max(maxX, g.points[i])
    minY = Math.min(minY, g.points[i + 1])
    maxY = Math.max(maxY, g.points[i + 1])
  }
  return { minX, minY, maxX, maxY }
}

/** Fill/outline primitive of the area geometry. */
function Primitive({ g, ...props }: { g: AreaElement['geometry'] } & Record<string, unknown>) {
  if (g.shape === 'rect') return <Rect width={g.width} height={g.height} {...props} />
  if (g.shape === 'circle') return <Circle radius={g.radius} {...props} />
  return <Line points={g.points} closed lineJoin="round" {...props} />
}

interface AreaNodeProps {
  element: AreaElement
  colors: ThemeColors
  fontKey: string
  interactive: boolean
}

/**
 * Area: tinted fill + clipped diagonal hatching (vector, crisp at any zoom) + outline + label
 * above the top-left corner. Solid = 20 % fill, hatched = lines, outline = outline only.
 */
export function AreaNode({ element, colors, fontKey, interactive }: AreaNodeProps) {
  const g = element.geometry
  const { color, pattern } = element
  const box = useMemo(() => localBox(g), [g])
  const lines = useMemo(() => (pattern === 'hatched' ? hatchLines(box) : []), [box, pattern])
  const clipFunc = (ctx: Konva.Context) => {
    if (g.shape === 'rect') {
      ctx.rect(0, 0, g.width, g.height)
    } else if (g.shape === 'circle') {
      ctx.arc(0, 0, g.radius, 0, Math.PI * 2, false)
    } else {
      for (let i = 0; i + 1 < g.points.length; i += 2) {
        if (i === 0) ctx.moveTo(g.points[0], g.points[1])
        else ctx.lineTo(g.points[i], g.points[i + 1])
      }
      ctx.closePath()
    }
  }
  const dashed = element.kind === 'range'
  const filled = pattern !== 'outline'
  return (
    <Group
      id={element.id}
      name="element"
      x={element.x}
      y={element.y}
      rotation={element.rotation}
      listening={interactive}
    >
      {filled && (
        <Group clipFunc={clipFunc} listening={false}>
          <Primitive
            g={g}
            fill={withAlpha(color, pattern === 'solid' ? 0.2 : 0.08)}
            listening={false}
            perfectDrawEnabled={false}
          />
          {lines.length > 0 && (
            <Shape
              listening={false}
              stroke={withAlpha(color, 0.8)}
              strokeWidth={HATCH_STROKE_M}
              sceneFunc={(ctx, shape) => {
                ctx.beginPath()
                for (const l of lines) {
                  ctx.moveTo(l.x1, l.y1)
                  ctx.lineTo(l.x2, l.y2)
                }
                ctx.strokeShape(shape)
              }}
            />
          )}
        </Group>
      )}
      <Primitive
        g={g}
        stroke={color}
        strokeWidth={STROKE_M}
        hitStrokeWidth={HIT_WIDTH}
        dash={dashed ? [0.5, 0.35] : undefined}
        // an (almost) transparent fill makes the whole interior pickable
        fill={filled ? 'rgba(0,0,0,0.01)' : undefined}
        perfectDrawEnabled={false}
      />
      {element.label && (
        <Group x={box.minX} y={box.minY - LABEL_GAP} scaleX={1 / TEXT_SUPER} scaleY={1 / TEXT_SUPER} listening={false}>
          <Text
            key={fontKey}
            text={element.label}
            y={-LABEL_SIZE_M * TEXT_SUPER * 1.2}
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

const LABEL_GAP = 0.12
