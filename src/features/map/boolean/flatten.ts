import { newId, type CompoundElement, type GroupElement, type LineElement, type MapElement } from '@/model'
import { compoundGeometry, ringToFlat } from './compoundGeometry'
import type { Polygon } from './clip'

function polygonLine(c: CompoundElement, polygon: Polygon, at: { x: number; y: number; rotation: number }): LineElement {
  const [outer, ...holes] = polygon
  const holeRings = holes.map(ringToFlat).filter((h) => h.length >= 6)
  const line: LineElement = {
    id: newId(),
    type: 'line',
    ...at,
    locked: c.locked,
    hiddenFromPlayers: c.hiddenFromPlayers,
    points: ringToFlat(outer),
    stroke: c.stroke,
    strokeWidth: c.strokeWidth,
    dashed: false,
    closed: true,
    fill: c.fill,
  }
  if (c.occluder) line.occluder = { ...c.occluder }
  if (holeRings.length > 0) line.holes = holeRings
  return line
}

/**
 * Bakes the compound's current result into static geometry: one closed line (with `holes`) per
 * part. One part -> that line, several parts -> a group of them. The compound's style and
 * placement are kept. Returns null when the result is empty (nothing to bake).
 */
export function flattenCompound(c: CompoundElement): MapElement | null {
  const parts = compoundGeometry(c).filter((polygon) => polygon[0] && polygon[0].length >= 4)
  if (parts.length === 0) return null
  if (parts.length === 1) {
    return polygonLine(c, parts[0], { x: c.x, y: c.y, rotation: c.rotation })
  }
  const group: GroupElement = {
    id: newId(),
    type: 'group',
    x: c.x,
    y: c.y,
    rotation: c.rotation,
    locked: c.locked,
    hiddenFromPlayers: c.hiddenFromPlayers,
    name: c.name,
    children: parts.map((polygon) => polygonLine(c, polygon, { x: 0, y: 0, rotation: 0 })),
  }
  return group
}
