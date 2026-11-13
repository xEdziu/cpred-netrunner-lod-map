import { useMemo } from 'react'
import { Group, Line, Text } from 'react-konva'
import { flattenElements, type NetArchitecture, type TacticalMap } from '@/model'
import { DEVICE_SIZE } from '../geometry'
import { controlNodes, controlNodeLabel, type NodeRef } from '../../links/links'
import { useLiveMap } from '../sight/useSight'
import type { ThemeColors } from '../useThemeColors'
import { FONT_FAMILY } from './ElementNode'

const LABEL_PX = 12
const LABEL_GAP_PX = 6
const LINE_PX = 2
const LABEL_WIDTH_PX = 260

interface Link {
  key: string
  points: [number, number, number, number]
}

interface DeviceLabel {
  key: string
  x: number
  y: number
  ref: NodeRef | null
}

/**
 * Selection overlay of the NET link: from every selected device a dashed net-blue line to each
 * access point of the scene (and, for a selected access point, to each linked device), plus the
 * node label above the selected device. Nothing without a selection; follows drags live; never listens.
 */
export function LinkLines({
  map,
  net,
  selectedIds,
  colors,
  scale,
}: {
  map: TacticalMap
  net: NetArchitecture
  selectedIds: readonly string[]
  colors: ThemeColors
  /** Pixels per metre of the current view. */
  scale: number
}) {
  const live = useLiveMap(map)
  const data = useMemo(() => {
    if (selectedIds.length === 0) return null
    const wanted = new Set(selectedIds)
    const visible = flattenElements(live).filter((x) => x.layer.visible)
    const devices = visible.filter((x) => x.el.type === 'device')
    const points = visible.filter((x) => x.el.type === 'accessPoint')
    const chosenDevices = devices.filter((x) => wanted.has(x.el.id))
    const chosenPoints = points.filter((x) => wanted.has(x.el.id))
    if (chosenDevices.length === 0 && chosenPoints.length === 0) return null
    const links = new Map<string, Link>()
    const connect = (d: (typeof devices)[number], a: (typeof points)[number]) => {
      const key = `${d.el.id}|${a.el.id}`
      if (!links.has(key)) links.set(key, { key, points: [d.abs.x, d.abs.y, a.abs.x, a.abs.y] })
    }
    for (const d of chosenDevices) for (const a of points) connect(d, a)
    for (const a of chosenPoints) for (const d of devices) if (d.el.type === 'device' && d.el.nodeRef) connect(d, a)
    const labels: DeviceLabel[] = chosenDevices.map((d) => ({
      key: d.el.id,
      x: d.abs.x,
      y: d.abs.y,
      ref: d.el.type === 'device' ? d.el.nodeRef : null,
    }))
    return { links: [...links.values()], labels }
  }, [live, selectedIds])
  const nodeLabels = useMemo(
    () => new Map(controlNodes(net).map((n) => [n.contentId, controlNodeLabel(n)])),
    [net],
  )
  if (!data) return null
  return (
    <>
      {data.links.map((l) => (
        <Line
          key={l.key}
          points={l.points}
          stroke={colors.net}
          strokeWidth={LINE_PX}
          strokeScaleEnabled={false}
          dash={[6, 4]}
          lineCap="round"
          opacity={0.9}
          listening={false}
          name="link-line"
        />
      ))}
      {data.labels.map((label) => {
        const text = label.ref ? (nodeLabels.get(label.ref.contentId) ?? 'Niepowiązane') : 'Niepowiązane'
        const linked = text !== 'Niepowiązane'
        return (
          <Group key={label.key} x={label.x} y={label.y} scaleX={1 / scale} scaleY={1 / scale} listening={false} name="link-label">
            <Text
              x={-LABEL_WIDTH_PX / 2}
              y={-(DEVICE_SIZE / 2) * scale - LABEL_GAP_PX - LABEL_PX * 1.4}
              width={LABEL_WIDTH_PX}
              height={LABEL_PX * 1.4}
              align="center"
              verticalAlign="bottom"
              wrap="none"
              ellipsis
              text={text}
              fontSize={LABEL_PX}
              fontFamily={FONT_FAMILY}
              fill={linked ? colors.net : colors.mutedForeground}
              opacity={linked ? 1 : 0.7}
              stroke={colors.background}
              strokeWidth={3}
              fillAfterStrokeEnabled
              listening={false}
            />
          </Group>
        )
      })}
    </>
  )
}
