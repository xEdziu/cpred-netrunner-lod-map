import {
  COMPOUND_CHILD_TYPES,
  IDENTITY_TRANSFORM,
  flattenElements,
  isContainer,
  type FlatElement,
  type ContainerElement,
  type Layer,
  type MapElement,
  type TacticalMap,
  type Transform,
} from '@/model'
import { ACCESS_POINT_RADIUS, elementBBox, intersects, type BBox, type Point } from './geometry'

/** An element anywhere in the tree with its layer, ancestor path and transforms. */
export type Located = FlatElement

/** Path of group ids the editor is "inside" (empty = layer level). */
export type GroupScope = readonly string[]

const sameScope = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((id, i) => id === b[i])

/** All elements (groups and their descendants too) in z-order, bottom first. */
export function allElements(map: TacticalMap): Located[] {
  return flattenElements(map)
}

export function allElementIds(map: TacticalMap): Set<string> {
  return new Set(allElements(map).map((x) => x.el.id))
}

export function findElement(map: TacticalMap, id: string): Located | undefined {
  return allElements(map).find((x) => x.el.id === id)
}

/** Visible, unlocked layer, unlocked element and no locked ancestor group. */
export function isSelectable({ el, layer, ancestorLocked }: Located): boolean {
  return layer.visible && !layer.locked && !el.locked && !ancestorLocked
}

/**
 * Elements the pointer can pick right now: only those at the level of `scope` (layer level, or the
 * direct children of the group the editor is inside).
 */
export function selectableElements(map: TacticalMap, scope: GroupScope = []): Located[] {
  return allElements(map).filter((x) => isSelectable(x) && sameScope(x.path, scope))
}

export function selectableIds(map: TacticalMap, scope: GroupScope = []): Set<string> {
  return new Set(selectableElements(map, scope).map((x) => x.el.id))
}

/** The subset of `ids` that may be moved/edited on the canvas (any depth), in z-order. */
export function editableIds(map: TacticalMap, ids: readonly string[]): string[] {
  const wanted = new Set(ids)
  return allElements(map)
    .filter((x) => wanted.has(x.el.id) && isSelectable(x))
    .map((x) => x.el.id)
}

/** Selected elements in z-order (ids that no longer exist are skipped). */
export function selectedElements(map: TacticalMap, ids: readonly string[]): MapElement[] {
  const wanted = new Set(ids)
  return allElements(map)
    .filter((x) => wanted.has(x.el.id))
    .map((x) => x.el)
}

/** The group the scope ends in with its frame, or null when the scope is empty / stale. */
export function scopeGroup(
  map: TacticalMap,
  scope: GroupScope,
): { group: ContainerElement; layer: Layer; frame: Transform; parent: Transform } | null {
  if (scope.length === 0) return null
  const found = findElement(map, scope[scope.length - 1])
  if (!found || !isContainer(found.el) || !sameScope(found.path, scope.slice(0, -1))) return null
  return { group: found.el, layer: found.layer, frame: found.abs, parent: found.parent }
}

/** Absolute frame of the scope (identity at layer level). */
export function scopeFrame(map: TacticalMap, scope: GroupScope): Transform {
  return scopeGroup(map, scope)?.frame ?? IDENTITY_TRANSFORM
}

/** Longest prefix of `scope` that still exists and can be entered (groups gone / locked are cut off). */
export function validScope(map: TacticalMap, scope: GroupScope): string[] {
  const all = allElements(map)
  const out: string[] = []
  for (const id of scope) {
    const x = all.find((e) => e.el.id === id)
    if (!x || !isContainer(x.el) || !sameScope(x.path, out) || !x.layer.visible || x.layer.locked) break
    if (x.el.locked || x.ancestorLocked) break
    out.push(id)
  }
  return out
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

/**
 * Where new content goes: the group the editor is inside (when it can still be edited), otherwise
 * the active / topmost editable layer. Null when nothing is editable.
 */
export function pickInsertTarget(
  map: TacticalMap,
  preferredLayerId: string | null,
  scope: GroupScope,
  /** Type of the element to insert: a compound only takes shapes, anything else goes to the layer. */
  insertType?: MapElement['type'],
): { layerId: string; parentId: string | null } | null {
  const inside = scopeGroup(map, scope)
  const accepts = inside?.group.type !== 'compound' || (insertType !== undefined && COMPOUND_CHILD_TYPES.includes(insertType))
  if (inside && accepts && validScope(map, scope).length === scope.length) {
    return { layerId: inside.layer.id, parentId: inside.group.id }
  }
  const layerId = pickEditableLayerId(map, preferredLayerId)
  return layerId ? { layerId, parentId: null } : null
}

/** Active layer to show: the stored one when it still exists, otherwise the topmost layer. */
export function resolveActiveLayerId(map: TacticalMap, current: string | null): string {
  if (current && map.layers.some((l) => l.id === current)) return current
  return map.layers[map.layers.length - 1].id
}

export function toggleId(ids: readonly string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]
}

/**
 * Box (world metres) used for marquee / locked hit tests; the access point range ring itself is
 * not selectable. `parent` = absolute frame the element lives in.
 */
export function selectionBBox(el: MapElement, parent: Transform = IDENTITY_TRANSFORM): BBox {
  if (el.type === 'accessPoint') {
    return elementBBox({ ...el, rangeM: ACCESS_POINT_RADIUS as unknown as 6 }, parent)
  }
  return elementBBox(el, parent)
}

/** Ids of selectable elements (at the level of `scope`) whose box intersects `box`. */
export function elementsInBox(map: TacticalMap, box: BBox, scope: GroupScope = []): string[] {
  return selectableElements(map, scope)
    .filter((x) => intersects(selectionBBox(x.el, x.parent), box))
    .map((x) => x.el.id)
}

/** Marquee result: the hits, or the starting selection plus the hits when `additive`. */
export function marqueeSelection(
  map: TacticalMap,
  box: BBox,
  base: readonly string[],
  additive: boolean,
  scope: GroupScope = [],
): string[] {
  const hits = elementsInBox(map, box, scope)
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

/** Absolute position of an element's origin (for focusing the view, snapping anchors). */
export function absolutePosition(map: TacticalMap, id: string): Point | null {
  const found = findElement(map, id)
  return found ? { x: found.abs.x, y: found.abs.y } : null
}
