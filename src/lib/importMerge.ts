/**
 * Merge rules shared by the global libraries (Cyberdeck cards, GM objects): same id and identical
 * content is skipped, same id with different content is asked about once (replace / keep both as
 * a copy / skip), a new id is added.
 */

export type ConflictResolution = 'replace' | 'copy' | 'skip'

export interface MergePlan<T> {
  add: T[]
  identical: number
  /** Same id, different content. */
  conflicts: T[]
}

export interface ImportSummary {
  added: number
  replaced: number
  copied: number
  skipped: number
  identical: number
}

export function planMerge<T extends { id: string }>(
  existing: readonly T[],
  incoming: readonly T[],
  same: (a: T, b: T) => boolean,
): MergePlan<T> {
  const byId = new Map(existing.map((item) => [item.id, item]))
  const plan: MergePlan<T> = { add: [], identical: 0, conflicts: [] }
  for (const item of incoming) {
    const current = byId.get(item.id)
    if (!current) plan.add.push(item)
    else if (same(current, item)) plan.identical += 1
    else plan.conflicts.push(item)
  }
  return plan
}

/** Items to store for a plan and the chosen conflict resolution (`makeCopy` builds the "keep both" item), plus the summary. */
export function applyMerge<T>(
  plan: MergePlan<T>,
  resolution: ConflictResolution,
  makeCopy: (item: T) => T,
): { toStore: T[]; summary: ImportSummary } {
  const toStore = [...plan.add]
  const summary: ImportSummary = {
    added: plan.add.length,
    replaced: 0,
    copied: 0,
    skipped: 0,
    identical: plan.identical,
  }
  for (const item of plan.conflicts) {
    if (resolution === 'replace') {
      toStore.push(item)
      summary.replaced += 1
    } else if (resolution === 'copy') {
      toStore.push(makeCopy(item))
      summary.copied += 1
    } else summary.skipped += 1
  }
  return { toStore, summary }
}

/** Polish fragments of an import summary ("dodano 2, pominięto 1"); empty when nothing happened. */
export function summaryParts(s: ImportSummary): string[] {
  const parts: string[] = []
  if (s.added) parts.push(`dodano ${s.added}`)
  if (s.replaced) parts.push(`zastąpiono ${s.replaced}`)
  if (s.copied) parts.push(`dodano kopie: ${s.copied}`)
  if (s.skipped) parts.push(`pominięto ${s.skipped}`)
  if (s.identical) parts.push(`bez zmian ${s.identical}`)
  return parts
}
