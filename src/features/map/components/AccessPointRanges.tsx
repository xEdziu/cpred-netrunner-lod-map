import { useMemo } from 'react'
import { Circle, Layer } from 'react-konva'
import type { TacticalMap } from '@/model'
import { allAccessPoints, occupiedAccessPoints } from '../../links/links'
import { withAlpha } from '../canvasColors'
import { useLiveMap } from '../sight/useSight'
import type { ThemeColors } from '../useThemeColors'

/**
 * Range rings of the access points that have a token in reach, drawn solid and brighter over the
 * dashed ring of the element. Follows token / access point drags live (the live map).
 */
export function AccessPointRanges({ map, colors }: { map: TacticalMap; colors: ThemeColors }) {
  const hasAccessPoints = useMemo(() => allAccessPoints(map).length > 0, [map])
  const live = useLiveMap(map)
  const occupied = useMemo(() => (hasAccessPoints ? occupiedAccessPoints(live) : []), [hasAccessPoints, live])
  if (occupied.length === 0) return null
  return (
    <Layer listening={false}>
      {occupied.map(({ ap }) => (
        <Circle
          key={ap.el.id}
          x={ap.abs.x}
          y={ap.abs.y}
          radius={ap.el.rangeM}
          stroke={colors.net}
          strokeWidth={0.14}
          fill={withAlpha(colors.net, 0.1)}
          listening={false}
          perfectDrawEnabled={false}
          name="access-point-range"
        />
      ))}
    </Layer>
  )
}
