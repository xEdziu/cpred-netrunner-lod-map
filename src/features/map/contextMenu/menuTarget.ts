import type { TacticalMap } from '@/model'
import type { Point } from '../geometry'
import { allElements, isSelectable, selectionBBox, type GroupScope } from '../selection'
import type { MapMenuTarget } from './mapMenu'

export interface ResolvedMenuTarget {
  target: MapMenuTarget
  /** Selection to apply before the menu opens (undefined = leave it alone). */
  select?: string[]
}

/**
 * Menu target for a click. A hit inside the current selection targets the whole selection;
 * any other hit is selected first. No hit = empty canvas at `world`.
 */
export function resolveMenuTarget(
  hitId: string | null,
  selectedIds: readonly string[],
  world: Point,
  existing: ReadonlySet<string>,
): ResolvedMenuTarget {
  if (hitId === null) return { target: { kind: 'canvas', world } }
  const current = selectedIds.filter((id) => existing.has(id))
  if (current.includes(hitId)) return { target: { kind: 'elements', ids: current } }
  return { target: { kind: 'elements', ids: [hitId] }, select: [hitId] }
}

/**
 * Topmost visible element whose box contains `world`, locked ones included (the canvas does not
 * hit-test those, but the GM must be able to open the menu on them to unlock). Only elements
 * that cannot be picked normally are considered here.
 */
export function hitLockedElement(
  map: TacticalMap,
  world: Point,
  toleranceM: number,
  scope: GroupScope = [],
): string | null {
  const all = allElements(map)
  for (let i = all.length - 1; i >= 0; i--) {
    const x = all[i]
    if (!x.layer.visible || isSelectable(x)) continue
    // only elements at the level being edited (a locked group counts as one element)
    if (x.path.length !== scope.length || x.path.some((id, k) => id !== scope[k])) continue
    const b = selectionBBox(x.el, x.parent)
    if (
      world.x >= b.minX - toleranceM &&
      world.x <= b.maxX + toleranceM &&
      world.y >= b.minY - toleranceM &&
      world.y <= b.maxY + toleranceM
    ) {
      return x.el.id
    }
  }
  return null
}
