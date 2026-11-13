import polygonClipping from 'polygon-clipping'
import type { CompoundOp } from '@/model'

/**
 * The ONLY module that talks to the polygon clipping library, so it can be swapped.
 * Geometry is a MultiPolygon: a list of polygons, each a list of rings (outer ring first, then
 * holes), each ring a list of [x, y] points (closed: the first point is repeated at the end).
 */
export type Ring = [number, number][]
export type Polygon = Ring[]
export type MultiPolygon = Polygon[]

/**
 * Applies a boolean operation to the operands (bottom-most first). `subtract` = first operand
 * minus all the others, `exclude` = xor of all. A degenerate input the library rejects yields an
 * empty result instead of throwing.
 */
export function clipOperands(op: CompoundOp, operands: readonly MultiPolygon[]): MultiPolygon {
  if (operands.length === 0) return []
  const [first, ...rest] = operands
  try {
    switch (op) {
      case 'union':
        return polygonClipping.union(first, ...rest)
      case 'subtract':
        return polygonClipping.difference(first, ...rest)
      case 'intersect':
        return polygonClipping.intersection(first, ...rest)
      case 'exclude':
        return polygonClipping.xor(first, ...rest)
    }
  } catch {
    return []
  }
}

/** Area of a ring (shoelace, absolute value). */
export function ringArea(ring: readonly [number, number][]): number {
  let sum = 0
  const n = ring.length
  for (let i = 0; i < n; i++) {
    const [x1, y1] = ring[i]
    const [x2, y2] = ring[(i + 1) % n]
    sum += x1 * y2 - x2 * y1
  }
  return Math.abs(sum) / 2
}

/** Area of a MultiPolygon (outer rings minus holes). */
export function multiPolygonArea(mp: MultiPolygon): number {
  let total = 0
  for (const polygon of mp) {
    polygon.forEach((ring, i) => {
      total += (i === 0 ? 1 : -1) * ringArea(ring)
    })
  }
  return total
}
