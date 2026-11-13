import { useCallback } from 'react'
import { Shape } from 'react-konva'
import type Konva from 'konva'

interface RingsShapeProps {
  /** Closed rings as flat [x0, y0, x1, y1, ...] arrays in the node's own frame (outer rings and holes). */
  rings: readonly (readonly number[])[]
  fill?: string
  stroke?: string
  strokeWidth: number
  dash?: number[]
  opacity?: number
  listening: boolean
  hitStrokeWidth?: number
}

function boundsOf(rings: readonly (readonly number[])[]): { x: number; y: number; width: number; height: number } {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const ring of rings) {
    for (let i = 0; i + 1 < ring.length; i += 2) {
      minX = Math.min(minX, ring[i])
      maxX = Math.max(maxX, ring[i])
      minY = Math.min(minY, ring[i + 1])
      maxY = Math.max(maxY, ring[i + 1])
    }
  }
  if (minX === Infinity) return { x: 0, y: 0, width: 0, height: 0 }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

/**
 * Every ring in ONE path filled with the even-odd rule (inner rings are holes) and stroked: the
 * renderer of boolean shape results and of flattened lines with holes. The bounding box is
 * supplied explicitly so a Transformer / selection can measure the custom shape.
 */
export function RingsShape({ rings, fill, stroke, strokeWidth, dash, opacity, listening, hitStrokeWidth }: RingsShapeProps) {
  const sceneFunc = useCallback(
    (ctx: Konva.Context, shape: Konva.Shape) => {
      ctx.beginPath()
      for (const ring of rings) {
        if (ring.length < 6) continue
        ctx.moveTo(ring[0], ring[1])
        for (let i = 2; i + 1 < ring.length; i += 2) ctx.lineTo(ring[i], ring[i + 1])
        ctx.closePath()
      }
      ctx.fillStrokeShape(shape)
    },
    [rings],
  )
  const attach = useCallback(
    (node: Konva.Shape | null) => {
      if (node) node.getSelfRect = () => boundsOf(rings)
    },
    [rings],
  )
  return (
    <Shape
      ref={attach}
      sceneFunc={sceneFunc}
      fill={fill}
      fillRule="evenodd"
      stroke={stroke}
      strokeWidth={strokeWidth}
      hitStrokeWidth={hitStrokeWidth}
      dash={dash}
      opacity={opacity}
      lineJoin="round"
      listening={listening}
      perfectDrawEnabled={false}
    />
  )
}
