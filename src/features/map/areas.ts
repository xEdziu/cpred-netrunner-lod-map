import { AREA_KIND_LABELS, newId } from '@/model'
import type { AreaElement, AreaKind, AreaPattern } from '@/model'
import { dedupePoints, relativePoints, snapPoint, type Box } from './drawing'
import type { BBox, Point } from './geometry'
import { MIN_ELEMENT_SIZE_M, type GridSnap } from './interaction'

/** Pure helpers of areas (no stores, no DOM). */

export interface AreaPreset {
  color: string
  pattern: AreaPattern
  /** Outline is dashed (range). */
  dashed: boolean
}

export const AREA_PRESETS: Readonly<Record<AreaKind, AreaPreset>> = {
  zone: { color: '#8A8580', pattern: 'outline', dashed: false },
  cover: { color: '#C9A227', pattern: 'hatched', dashed: false },
  danger: { color: '#CD2417', pattern: 'hatched', dashed: false },
  // #7FB0DC is reserved for NET, so ranges use a neutral grey dashed outline
  range: { color: '#9A9AA0', pattern: 'outline', dashed: true },
  custom: { color: '#C9C2BC', pattern: 'solid', dashed: false },
}

export type AreaMode = 'rect' | 'circle' | 'polygon'

export const AREA_MODES: readonly AreaMode[] = ['rect', 'circle', 'polygon']

export const AREA_MODE_LABELS: Record<AreaMode, string> = {
  rect: 'Prostokąt',
  circle: 'Okrąg',
  polygon: 'Wielokąt',
}

export const HATCH_SPACING_M = 0.4
export const HATCH_ANGLE_DEG = 45
const MAX_HATCH_LINES = 400

const r6 = (v: number): number => Math.round(v * 1e6) / 1e6

const base = { rotation: 0, locked: false, hiddenFromPlayers: false }

function make(kind: AreaKind, x: number, y: number, geometry: AreaElement['geometry']): AreaElement {
  const preset = AREA_PRESETS[kind]
  return {
    ...base,
    id: newId(),
    type: 'area',
    x: r6(x),
    y: r6(y),
    label: AREA_KIND_LABELS[kind],
    kind,
    color: preset.color,
    pattern: preset.pattern,
    geometry,
    occluder: null,
  }
}

export function buildAreaRect(box: Box, kind: AreaKind): AreaElement {
  return make(kind, box.x, box.y, { shape: 'rect', width: box.width, height: box.height })
}

export function buildAreaCircle(centre: Point, radius: number, kind: AreaKind): AreaElement {
  return make(kind, centre.x, centre.y, {
    shape: 'circle',
    radius: r6(Math.max(radius, MIN_ELEMENT_SIZE_M)),
  })
}

/** Polygon from absolute points (origin = first point); null under 3 distinct points. */
export function buildAreaPolygon(points: readonly Point[], kind: AreaKind): AreaElement | null {
  const pts = dedupePoints(points)
  if (pts.length < 3) return null
  const { origin, flat } = relativePoints(pts)
  return make(kind, origin.x, origin.y, { shape: 'polygon', points: flat })
}

/**
 * Radius of a circle dragged from `centre` to `end`; with snapping it is a multiple of half a
 * cell (at least half a cell). A click without a drag gives a radius of one cell.
 */
export function circleRadiusFromDrag(centre: Point, end: Point, grid: GridSnap, bypass: boolean): number {
  const raw = Math.hypot(end.x - centre.x, end.y - centre.y)
  const cell = grid.cellM > 0 ? grid.cellM : 2
  if (raw < 0.2) return cell
  if (!grid.enabled || bypass) return r6(Math.max(raw, MIN_ELEMENT_SIZE_M))
  const step = cell / 2
  return r6(Math.max(Math.round(raw / step) * step, step))
}

/** Centre of a circle area: snapped to the grid like other drawn shapes. */
export function circleCentre(at: Point, grid: GridSnap, bypass: boolean): Point {
  return snapPoint(at, grid, bypass)
}

/**
 * Patch for changing an area's kind: colour, pattern and (default) label follow the new preset
 * only while they still equal the old preset's values (i.e. the user has not customised them).
 */
export function kindChangePatch(
  el: Pick<AreaElement, 'kind' | 'color' | 'pattern' | 'label'>,
  kind: AreaKind,
): Pick<AreaElement, 'kind'> & Partial<Pick<AreaElement, 'color' | 'pattern' | 'label'>> {
  const from = AREA_PRESETS[el.kind]
  const to = AREA_PRESETS[kind]
  const patch: ReturnType<typeof kindChangePatch> = { kind }
  if (el.color.toLowerCase() === from.color.toLowerCase()) patch.color = to.color
  if (el.pattern === from.pattern) patch.pattern = to.pattern
  if (el.label === '' || el.label === AREA_KIND_LABELS[el.kind]) patch.label = AREA_KIND_LABELS[kind]
  return patch
}

export interface HatchLine {
  x1: number
  y1: number
  x2: number
  y2: number
}

/**
 * Parallel hatch lines (local metres) that cover `box`; the renderer clips them to the shape.
 * Lines run at `angleDeg` (45 = bottom-left to top-right on screen). The spacing grows when the
 * box is so large that it would need more than MAX_HATCH_LINES.
 */
export function hatchLines(box: BBox, spacing = HATCH_SPACING_M, angleDeg = HATCH_ANGLE_DEG): HatchLine[] {
  const w = box.maxX - box.minX
  const h = box.maxY - box.minY
  if (!(w > 0) || !(h > 0) || !(spacing > 0)) return []
  const a = (-angleDeg * Math.PI) / 180
  const dx = Math.cos(a)
  const dy = Math.sin(a)
  const nx = -dy
  const ny = dx
  const cx = (box.minX + box.maxX) / 2
  const cy = (box.minY + box.maxY) / 2
  const half = Math.hypot(w, h) / 2
  let step = spacing
  if ((2 * half) / step > MAX_HATCH_LINES) step = (2 * half) / MAX_HATCH_LINES
  const count = Math.floor(half / step)
  const out: HatchLine[] = []
  for (let i = -count; i <= count; i++) {
    const px = cx + nx * i * step
    const py = cy + ny * i * step
    out.push({
      x1: r6(px - dx * half),
      y1: r6(py - dy * half),
      x2: r6(px + dx * half),
      y2: r6(py + dy * half),
    })
  }
  return out
}
