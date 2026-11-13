import type { AreaElement } from '@/model'
import type { BBox } from './geometry'

/**
 * Look constants (metres / colours) shared by the Konva renderers and the vector export, so a
 * change of the canvas look is also a change of the exported images.
 */

export const FONT_FAMILY = "'Jost Variable', Jost, sans-serif"

/** Dark outline of token silhouettes, rims and bars. */
export const TOKEN_OUTLINE = '#14100f'
export const TOKEN_LABEL_WIDTH_M = 3
export const TOKEN_LABEL_SIZE_M = 0.4
export const TOKEN_LABEL_GAP_M = 0.15
export const TOKEN_BAR_HEIGHT_M = 0.2
export const TOKEN_BAR_GAP_M = 0.26

export const AREA_STROKE_M = 0.1
export const AREA_HATCH_STROKE_M = 0.05
export const AREA_LABEL_SIZE_M = 0.4
export const AREA_LABEL_GAP_M = 0.12
/** Dash of range areas and of the access point range ring (metres on, off). */
export const RANGE_DASH: readonly [number, number] = [0.5, 0.35]

/** Label under devices and access points. */
export const MARKER_LABEL_SIZE_M = 0.4
export const MARKER_LABEL_GAP_M = 0.15
export const DEVICE_STROKE_M = 0.08
/** Kind glyph inside the device square, as a fraction of its side. */
export const DEVICE_GLYPH_FRACTION = 0.72
export const ACCESS_RING_STROKE_M = 0.08

/** Opacity of low obstacles (blocking only below eye height). */
export const LOW_OBSTACLE_OPACITY = 0.6

/** Low obstacles are drawn lighter than full-height walls. */
export const lowObstacleOpacity = (el: { occluder?: { heightM: number | null } | null }): number | undefined =>
  el.occluder && el.occluder.heightM !== null ? LOW_OBSTACLE_OPACITY : undefined

/** Dash pattern of a dashed line (metres on, off). */
export const lineDash = (strokeWidth: number): [number, number] => [strokeWidth * 4, strokeWidth * 3]

/** Bounding box of an area's geometry in its own frame. */
export function areaLocalBox(g: AreaElement['geometry']): BBox {
  if (g.shape === 'rect') return { minX: 0, minY: 0, maxX: g.width, maxY: g.height }
  if (g.shape === 'circle') return { minX: -g.radius, minY: -g.radius, maxX: g.radius, maxY: g.radius }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (let i = 0; i + 1 < g.points.length; i += 2) {
    minX = Math.min(minX, g.points[i])
    maxX = Math.max(maxX, g.points[i])
    minY = Math.min(minY, g.points[i + 1])
    maxY = Math.max(maxY, g.points[i + 1])
  }
  return { minX, minY, maxX, maxY }
}
