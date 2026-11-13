import type { NetArchitecture } from '@/model'
import { layoutTree, type LayoutNode } from '../netTree'

/** Pixel geometry of the floor cards (before zoom). Card heights follow from the number of contents. */
export interface Metrics {
  header: number
  row: number
}

/** Mouse / pen. */
export const FINE_METRICS: Metrics = { header: 34, row: 30 }
/** Touch: every tap target is at least 44 px tall. */
export const COARSE_METRICS: Metrics = { header: 44, row: 44 }

export const CARD_WIDTH = 216
export const CARD_PAD = 4
export const GAP_X = 36
export const GAP_Y = 44
export const SURFACE_PAD = 24

export const cardHeight = (contentCount: number, m: Metrics = FINE_METRICS): number =>
  m.header + Math.max(1, contentCount) * m.row + CARD_PAD

export interface PlacedFloor extends LayoutNode {
  x: number
  y: number
  width: number
  height: number
  header: number
  row: number
}

export interface PlacedTree {
  floors: PlacedFloor[]
  /** Size of the drawing surface (before zoom). */
  width: number
  height: number
}

/** Positions every floor card: columns from the tidy layout, row heights = tallest card of the row. */
export function placeTree(net: NetArchitecture, m: Metrics = FINE_METRICS): PlacedTree {
  const layout = layoutTree(net)
  if (layout.nodes.length === 0) return { floors: [], width: 0, height: 0 }
  const counts = new Map(net.floors.map((f) => [f.id, f.contents.length]))
  const rowHeights = Array.from({ length: layout.rows }, () => 0)
  for (const n of layout.nodes) {
    rowHeights[n.row] = Math.max(rowHeights[n.row], cardHeight(counts.get(n.id) ?? 0, m))
  }
  const rowTop: number[] = []
  let top = SURFACE_PAD
  for (const h of rowHeights) {
    rowTop.push(top)
    top += h + GAP_Y
  }
  const floors = layout.nodes.map((n) => ({
    ...n,
    x: SURFACE_PAD + n.col * (CARD_WIDTH + GAP_X),
    y: rowTop[n.row],
    width: CARD_WIDTH,
    height: cardHeight(counts.get(n.id) ?? 0, m),
    header: m.header,
    row: m.row,
  }))
  return {
    floors,
    width: SURFACE_PAD * 2 + layout.cols * CARD_WIDTH + (layout.cols - 1) * GAP_X,
    height: top - GAP_Y + SURFACE_PAD,
  }
}

/** Elbow connector from the bottom centre of the parent to the top centre of the child. */
export function connectorPath(parent: PlacedFloor, child: PlacedFloor): string {
  const x1 = parent.x + parent.width / 2
  const y1 = parent.y + parent.height
  const x2 = child.x + child.width / 2
  const y2 = child.y
  if (x1 === x2) return `M${x1} ${y1}V${y2}`
  const mid = y2 - GAP_Y / 2
  return `M${x1} ${y1}V${mid}H${x2}V${y2}`
}
