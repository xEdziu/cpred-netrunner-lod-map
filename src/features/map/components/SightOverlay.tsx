import { useMemo } from 'react'
import { Layer, Line } from 'react-konva'
import type { TacticalMap } from '@/model'
import { useEditorStore } from '../editorStore'
import { tokenSees, type LosReport, type SightToken } from '../sight'
import { COVER_YELLOW } from '../sight/draw'
import { useSceneSight } from '../sight/useSight'
import type { ThemeColors } from '../useThemeColors'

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

/**
 * Above the elements: the line of sight between two selected tokens. (The „Podgląd: widok gracza”
 * fog now comes from the real player state: see presentation/PreviewLayers.)
 */
export function SightOverlay({ map, colors }: SightOverlayProps) {
  const sight = useSceneSight(map)
  const selectedIds = useEditorStore((s) => s.selectedIds)

  const pair = useMemo(() => {
    if (selectedIds.length !== 2) return null
    const a = sight.tokens.find((t) => t.id === selectedIds[0])
    const b = sight.tokens.find((t) => t.id === selectedIds[1])
    if (!a || !b) return null
    return { a, b, ab: tokenSees(a, b, sight.segments), ba: tokenSees(b, a, sight.segments) }
  }, [selectedIds, sight])

  return (
    <Layer listening={false}>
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
