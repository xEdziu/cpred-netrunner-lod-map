import type { TacticalMap } from '@/model'
import { findElement } from './selection'

export const UNNAMED_GROUP_LABEL = 'bez nazwy'

/** Name of a group for UI (empty name = „bez nazwy”). */
export function groupDisplayName(name: string): string {
  return name.trim() || UNNAMED_GROUP_LABEL
}

/** „Grupa: nazwa › nazwa” label of the groups being edited. */
export function groupScopeLabel(map: TacticalMap, scope: readonly string[]): string {
  const names = scope.map((id) => {
    const found = findElement(map, id)
    return groupDisplayName(found && (found.el.type === 'group' || found.el.type === 'compound') ? found.el.name : '')
  })
  const last = scope.length > 0 ? findElement(map, scope[scope.length - 1])?.el.type : undefined
  return `${last === 'compound' ? 'Kształt złożony' : 'Grupa'}: ${names.join(' › ')}`
}
