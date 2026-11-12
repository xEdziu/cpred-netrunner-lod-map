import { isSeparator, isSubmenu, type MenuItem } from './types'

/** A feature's contribution to a menu for a given target. */
export type MenuContributor<T> = (target: T) => MenuItem[]

export const SEPARATOR: MenuItem = { type: 'separator' }

/** Drops leading / trailing / doubled separators and empty submenus (recursively). */
export function normalizeMenu(items: readonly MenuItem[]): MenuItem[] {
  const cleaned = items
    .map((item) => (isSubmenu(item) ? { ...item, items: normalizeMenu(item.items) } : item))
    .filter((item) => !isSubmenu(item) || item.items.length > 0)
  const out: MenuItem[] = []
  for (const item of cleaned) {
    if (isSeparator(item) && (out.length === 0 || isSeparator(out[out.length - 1]))) continue
    out.push(item)
  }
  while (out.length > 0 && isSeparator(out[out.length - 1])) out.pop()
  return out
}

/**
 * Builds a menu from contributors. `sections` is a list of sections, each a list of contributors;
 * a plain contributor list is one section. Non-empty sections are divided by separators.
 */
export function buildMenu<T>(
  target: T,
  sections: readonly MenuContributor<T>[] | readonly (readonly MenuContributor<T>[])[],
): MenuItem[] {
  const groups: readonly (readonly MenuContributor<T>[])[] =
    sections.length > 0 && Array.isArray(sections[0])
      ? (sections as readonly (readonly MenuContributor<T>[])[])
      : [sections as readonly MenuContributor<T>[]]
  const out: MenuItem[] = []
  for (const group of groups) {
    const items = group.flatMap((contribute) => contribute(target))
    if (items.length === 0) continue
    if (out.length > 0) out.push(SEPARATOR)
    out.push(...items)
  }
  return normalizeMenu(out)
}

/** Registry features add contributors to; sections are ordered by `order`, then registration. */
export interface MenuRegistry<T> {
  register: (contributor: MenuContributor<T>, options?: { order?: number }) => () => void
  build: (target: T) => MenuItem[]
}

export function createMenuRegistry<T>(): MenuRegistry<T> {
  const entries: { contributor: MenuContributor<T>; order: number; seq: number }[] = []
  let seq = 0
  return {
    register(contributor, options) {
      const entry = { contributor, order: options?.order ?? 0, seq: seq++ }
      entries.push(entry)
      return () => {
        const i = entries.indexOf(entry)
        if (i >= 0) entries.splice(i, 1)
      }
    },
    build(target) {
      const sorted = [...entries].sort((a, b) => a.order - b.order || a.seq - b.seq)
      const orders = [...new Set(sorted.map((e) => e.order))]
      return buildMenu(
        target,
        orders.map((o) => sorted.filter((e) => e.order === o).map((e) => e.contributor)),
      )
    },
  }
}
