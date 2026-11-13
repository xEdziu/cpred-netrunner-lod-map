import { useMemo } from 'react'
import type Konva from 'konva'
import { Layer, Shape } from 'react-konva'
import type { TacticalMap } from '@/model'
import { withAlpha } from '../canvasColors'
import { cachedSightRegions, tokenObserver, type SightRegions } from '../sight'
import { COVER_YELLOW, polygonBox, strokeHatch, tracePolygon } from '../sight/draw'
import { useSceneSight } from '../sight/useSight'
import { tokenFill } from '../tokens'
import type { ThemeColors } from '../useThemeColors'

const STROKE_M = 0.05

/** One vision cone clipped by walls: solid where everything is visible, hatched behind low walls. */
function drawCone(ctx: Konva.Context, regions: SightRegions, color: string): void {
  const c = ctx._context
  c.save()
  if (regions.partial) {
    c.beginPath()
    tracePolygon(c, regions.outer)
    tracePolygon(c, regions.full)
    c.save()
    c.clip('evenodd')
    c.fillStyle = withAlpha(color, 0.07)
    c.fill('evenodd')
    strokeHatch(c, polygonBox(regions.outer), withAlpha(COVER_YELLOW, 0.85))
    c.restore()
    c.beginPath()
    tracePolygon(c, regions.outer)
    c.setLineDash([0.3, 0.2])
    c.strokeStyle = withAlpha(color, 0.35)
    c.lineWidth = STROKE_M
    c.stroke()
    c.setLineDash([])
  }
  c.beginPath()
  tracePolygon(c, regions.full)
  c.fillStyle = withAlpha(color, 0.14)
  c.fill()
  c.strokeStyle = withAlpha(color, 0.55)
  c.lineWidth = STROKE_M
  c.lineJoin = 'round'
  c.stroke()
  c.restore()
}

interface SightLayerProps {
  map: TacticalMap
  colors: ThemeColors
}

/**
 * Vision cones of the scene when it has walls (layer under the elements): each cone is the area
 * its token really sees. Without walls the tokens draw their plain cone themselves.
 */
export function SightLayer({ map, colors }: SightLayerProps) {
  const sight = useSceneSight(map)
  const cones = useMemo(() => {
    if (sight.segments.length === 0) return []
    return sight.tokens.flatMap((t) => {
      if (!t.vision) return []
      const observer = tokenObserver(t, null)
      if (!observer) return []
      return [{ id: t.id, color: tokenFill(t.side, t.color, colors), regions: cachedSightRegions(observer, sight.segments, sight.key) }]
    })
  }, [sight, colors])
  return (
    <Layer listening={false}>
      {cones.map((cone) => (
        <Shape
          key={cone.id}
          listening={false}
          sceneFunc={(ctx) => drawCone(ctx, cone.regions, cone.color)}
        />
      ))}
    </Layer>
  )
}
