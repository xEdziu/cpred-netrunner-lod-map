import type { Layer, MapElement, TacticalMap } from '@/model'
import { ACCESS_POINT_RADIUS, elementBBox, intersects, type BBox, type Point } from './geometry'

export interface Located {
  el: MapElement
  layer: Layer
}

/** All elements in z-order, bottom first (layers bottom to top, elements bottom to top). */
export function allElements(map: TacticalMap): Located[] {
  return map.layers.flatMap((layer) => layer.elements.map((el) => ({ el, layer })))
}

export function allElementIds(map: TacticalMap): Set<string> {
  return new Set(allElements(map).map((x) => x.el.id))
}

export function findElement(map: TacticalMap, id: string): Located | undefined {
  for (const layer of map.layers) {
    const el = layer.elements.find((e) => e.id === id)
    if (el) return { el, layer }
  }
  return undefined
}

/** Visible, unlocked layer and unlocked element. */
export function isSelectable({ el, layer }: Located): boolean {
  return layer.visible && !layer.locked && !el.locked
}

export function selectableElements(map: TacticalMap): Located[] {
  return allElements(map).filter(isSelectable)
}

export function selectableIds(map: TacticalMap): Set<string> {
  return new Set(selectableElements(map).map((x) => x.el.id))
}

/** The subset of `ids` that may be moved/edited on the canvas, in z-order. */
export function editableIds(map: TacticalMap, ids: readonly string[]): string[] {
  const wanted = new Set(ids)
  return selectableElements(map)
    .filter((x) => wanted.has(x.el.id))
    .map((x) => x.el.id)
}

/** Selected elements in z-order (ids that no longer exist are skipped). */
export function selectedElements(map: TacticalMap, ids: readonly string[]): MapElement[] {
  const wanted = new Set(ids)
  return allElements(map)
    .filter((x) => wanted.has(x.el.id))
    .map((x) => x.el)
}

/**
 * Layer new content goes to: the preferred (active) layer when it is visible and unlocked,
 * otherwise the topmost visible unlocked layer, otherwise null.
 */
export function pickEditableLayerId(map: TacticalMap, preferredId: string | null): string | null {
  const ok = (l: Layer) => l.visible && !l.locked
  const preferred = map.layers.find((l) => l.id === preferredId)
  if (preferred && ok(preferred)) return preferred.id
  for (let i = map.layers.length - 1; i >= 0; i--) {
    if (ok(map.layers[i])) return map.layers[i].id
  }
  return null
}

/** Active layer to show: the stored one when it still exists, otherwise the topmost layer. */
export function resolveActiveLayerId(map: TacticalMap, current: string | null): string {
  if (current && map.layers.some((l) => l.id === current)) return current
  return map.layers[map.layers.length - 1].id
}

export function toggleId(ids: readonly string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]
}

/** Box used for marquee selection; the access point range ring itself is not selectable. */
export function selectionBBox(el: MapElement): BBox {
  if (el.type === 'accessPoint') {
    return elementBBox({ ...el, rangeM: ACCESS_POINT_RADIUS as unknown as 6 })
  }
  return elementBBox(el)
}

/** Ids of selectable elements whose box intersects `box`. */
export function elementsInBox(map: TacticalMap, box: BBox): string[] {
  return selectableElements(map)
    .filter((x) => intersects(selectionBBox(x.el), box))
    .map((x) => x.el.id)
}

/** Marquee result: the hits, or the starting selection plus the hits when `additive`. */
export function marqueeSelection(
  map: TacticalMap,
  box: BBox,
  base: readonly string[],
  additive: boolean,
): string[] {
  const hits = elementsInBox(map, box)
  if (!additive) return hits
  return [...base, ...hits.filter((id) => !base.includes(id))]
}

export function boxFromPoints(a: Point, b: Point): BBox {
  return {
    minX: Math.min(a.x, b.x),
    minY: Math.min(a.y, b.y),
    maxX: Math.max(a.x, b.x),
    maxY: Math.max(a.y, b.y),
  }
}
