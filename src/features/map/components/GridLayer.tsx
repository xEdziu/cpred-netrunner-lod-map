import { memo, useCallback } from 'react'
import type { ShapeConfig } from 'konva/lib/Shape'
import { gridColors } from '../canvasColors'
import { Layer, Shape } from 'react-konva'
import type { TacticalMap } from '@/model'

type SceneFunc = NonNullable<ShapeConfig['sceneFunc']>

/** Minor lines are skipped when cells get smaller than this many screen pixels. */
const MIN_CELL_PX = 6
const MAX_LINES = 600

interface GridLayerProps {
  grid: TacticalMap['grid']
  background: string
}

/** Background and grid as one non-listening shape that draws only the visible cells. */
export const GridLayer = memo(function GridLayer({ grid, background }: GridLayerProps) {
  const { metersPerCell: cell, visible } = grid
  const lines = gridColors(background)
  const { minor, strong: strongColor } = lines

  const sceneFunc = useCallback<SceneFunc>(
    (context, shape) => {
      const stage = shape.getStage()
      if (!stage) return
      const scale = stage.scaleX()
      const minX = -stage.x() / scale
      const minY = -stage.y() / scale
      const maxX = minX + stage.width() / scale
      const maxY = minY + stage.height() / scale

      context.setAttr('fillStyle', background)
      context.fillRect(minX, minY, maxX - minX, maxY - minY)
      if (!visible || cell * scale < MIN_CELL_PX) return
      if ((maxX - minX) / cell + (maxY - minY) / cell > MAX_LINES) return

      const firstI = Math.floor(minX / cell)
      const lastI = Math.ceil(maxX / cell)
      const firstJ = Math.floor(minY / cell)
      const lastJ = Math.ceil(maxY / cell)
      const strong = (n: number) => ((n % 5) + 5) % 5 === 0

      context.setAttr('lineWidth', 1 / scale)
      for (const pass of [false, true]) {
        context.setAttr('strokeStyle', pass ? strongColor : minor)
        context.beginPath()
        for (let i = firstI; i <= lastI; i++) {
          if (strong(i) !== pass) continue
          context.moveTo(i * cell, minY)
          context.lineTo(i * cell, maxY)
        }
        for (let j = firstJ; j <= lastJ; j++) {
          if (strong(j) !== pass) continue
          context.moveTo(minX, j * cell)
          context.lineTo(maxX, j * cell)
        }
        context.stroke()
      }
    },
    [background, minor, strongColor, cell, visible],
  )

  return (
    <Layer listening={false}>
      <Shape sceneFunc={sceneFunc} listening={false} perfectDrawEnabled={false} />
    </Layer>
  )
})
