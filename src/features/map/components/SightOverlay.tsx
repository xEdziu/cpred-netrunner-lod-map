import { useMemo } from 'react'
import type Konva from 'konva'
import { Layer, Line, Shape } from 'react-konva'
import type { TacticalMap } from '@/model'
import { withAlpha } from '../canvasColors'
import { useEditorStore } from '../editorStore'
import {
  NO_CONE_RANGE_M,
  cachedSightRegions,
  tokenObserver,
  tokenSees,
  type LosReport,
  type SightRegions,
  type SightToken,
} from '../sight'
import { COVER_YELLOW, polygonBox, strokeHatch, tracePolygon } from '../sight/draw'
import { useSceneSight } from '../sight/useSight'
import type { ThemeColors } from '../useThemeColors'

const FOG = 'rgba(8, 6, 6, 0.72)'
const HUGE_M = 100000

/**
 * Everything the player tokens do not see is darkened. One Shape on its own layer canvas: a dark
 * rectangle, the visible areas cut out of it (destination-out), cover zones hatched, and the areas
 * that are seen without any cover cut out once more so a hatch never lies over a clear view.
 */
function drawFog(ctx: Konva.Context, regions: readonly SightRegions[], hatch: string): void {
  const c = ctx._context
  c.save()
  c.fillStyle = FOG
  c.fillRect(-HUGE_M, -HUGE_M, HUGE_M * 2, HUGE_M * 2)
  c.globalCompositeOperation = 'destination-out'
  c.fillStyle = '#000'
  for (const r of regions) {
    c.beginPath()
    tracePolygon(c, r.outer)
    c.fill()
  }
  c.globalCompositeOperation = 'source-over'
  for (const r of regions) {
    if (!r.partial) continue
    c.save()
    c.beginPath()
    tracePolygon(c, r.outer)
    tracePolygon(c, r.full)
    c.clip('evenodd')
    strokeHatch(c, polygonBox(r.outer), hatch, 0.06)
    c.restore()
  }
  c.globalCompositeOperation = 'destination-out'
  for (const r of regions) {
    if (!r.partial) continue
    c.beginPath()
    tracePolygon(c, r.full)
    c.fill()
  }
  c.restore()
}

interface LosLineProps {
  from: SightToken
  to: SightToken
  report: LosReport
  colors: ThemeColors
  /** Perpendicular shift (metres) so the two directions can be told apart. */
  offset: number
}

function LosLine({ from, to, report, colors, offset }: LosLineProps) {
  const dx = to.point.x - from.point.x
  const dy = to.point.y - from.point.y
  const len = Math.hypot(dx, dy) || 1
  const ox = (-dy / len) * offset
  const oy = (dx / len) * offset
  const a = { x: from.point.x + ox, y: from.point.y + oy }
  const stroke = report.result === 'clear' ? colors.foreground : report.result === 'cover' ? COVER_YELLOW : colors.primary
  const end = report.result === 'blocked' && report.blockedAt ? { x: report.blockedAt.x + ox, y: report.blockedAt.y + oy } : { x: to.point.x + ox, y: to.point.y + oy }
  const mark = 0.35
  return (
    <>
      <Line
        points={[a.x, a.y, end.x, end.y]}
        stroke={stroke}
        strokeWidth={0.1}
        dash={report.result === 'clear' ? undefined : [0.4, 0.3]}
        lineCap="round"
        listening={false}
        perfectDrawEnabled={false}
      />
      {report.result === 'blocked' && report.blockedAt && (
        <>
          <Line
            points={[end.x - mark, end.y - mark, end.x + mark, end.y + mark]}
            stroke={stroke}
            strokeWidth={0.12}
            lineCap="round"
            listening={false}
            perfectDrawEnabled={false}
          />
          <Line
            points={[end.x - mark, end.y + mark, end.x + mark, end.y - mark]}
            stroke={stroke}
            strokeWidth={0.12}
            lineCap="round"
            listening={false}
            perfectDrawEnabled={false}
          />
        </>
      )}
    </>
  )
}

interface SightOverlayProps {
  map: TacticalMap
  colors: ThemeColors
}

/** Above the elements: the „Widok graczy” fog preview and the line of sight between two selected tokens. */
export function SightOverlay({ map, colors }: SightOverlayProps) {
  const sight = useSceneSight(map)
  const playerView = useEditorStore((s) => s.playerView)
  const selectedIds = useEditorStore((s) => s.selectedIds)

  const fog = useMemo(() => {
    if (!playerView) return null
    return sight.tokens.flatMap((t) => {
      if (t.side !== 'player') return []
      const observer = tokenObserver(t, NO_CONE_RANGE_M)
      return observer ? [cachedSightRegions(observer, sight.segments, sight.key)] : []
    })
  }, [playerView, sight])

  const pair = useMemo(() => {
    if (selectedIds.length !== 2) return null
    const a = sight.tokens.find((t) => t.id === selectedIds[0])
    const b = sight.tokens.find((t) => t.id === selectedIds[1])
    if (!a || !b) return null
    return { a, b, ab: tokenSees(a, b, sight.segments), ba: tokenSees(b, a, sight.segments) }
  }, [selectedIds, sight])

  return (
    <Layer listening={false}>
      {fog && <Shape listening={false} sceneFunc={(ctx) => drawFog(ctx, fog, withAlpha(COVER_YELLOW, 0.9))} />}
      {pair &&
        (pair.ab.result === pair.ba.result ? (
          <LosLine from={pair.a} to={pair.b} report={pair.ab} colors={colors} offset={0} />
        ) : (
          <>
            <LosLine from={pair.a} to={pair.b} report={pair.ab} colors={colors} offset={0.12} />
            <LosLine from={pair.b} to={pair.a} report={pair.ba} colors={colors} offset={0.12} />
          </>
        ))}
    </Layer>
  )
}
