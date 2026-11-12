import { create } from 'zustand'
import { toast } from 'sonner'
import type { LibraryCard } from '@/model'
import * as db from '@/storage/db'
import {
  applyImportPlan,
  buildExportText,
  duplicateCard,
  planImport,
  planRestore,
  type ConflictResolution,
  type ImportSummary,
} from '@/features/cyberdeck/cardLogic'
import { SEED_VERSION, seedCards } from '@/features/cyberdeck/seedCards'

export type LibraryStatus = 'loading' | 'ready' | 'error'

export interface CyberdeckState {
  cards: LibraryCard[]
  status: LibraryStatus
  /** Stored records that failed validation (skipped, left in the database). */
  invalid: string[]
  loadError: string | null

  load: () => Promise<void>
  /** Insert or replace; resolves to false (and shows a toast) when the write failed. */
  upsert: (card: LibraryCard) => Promise<boolean>
  duplicate: (id: string) => Promise<LibraryCard | null>
  remove: (id: string) => Promise<boolean>
  setHidden: (id: string, hidden: boolean) => Promise<boolean>
  restoreBookCards: () => Promise<number>
  importCards: (incoming: readonly LibraryCard[], resolution: ConflictResolution) => Promise<ImportSummary | null>
  /** JSON text of the library, or of `ids` only. */
  exportCards: (ids?: readonly string[]) => string
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function fail(what: string, error: unknown): false {
  console.error(what, error)
  toast.error(`${what}: ${errorMessage(error)}`)
  return false
}

/** Replaces cards with the same id and appends new ones (keeps order of existing). */
function mergeCards(current: readonly LibraryCard[], changed: readonly LibraryCard[]): LibraryCard[] {
  const byId = new Map(changed.map((c) => [c.id, c]))
  const next = current.map((c) => byId.get(c.id) ?? c)
  const known = new Set(current.map((c) => c.id))
  for (const c of changed) if (!known.has(c.id)) next.push(c)
  return next
}

let inflight: Promise<void> | null = null

/**
 * The global card library. Separate from the project store: no undo history, every edit is
 * written to IndexedDB first and only then shown.
 */
export const useCyberdeckStore = create<CyberdeckState>()((set, get) => ({
  cards: [],
  status: 'loading',
  invalid: [],
  loadError: null,

  load() {
    // concurrent callers (re-mounted view, StrictMode) share one run
    if (inflight) return inflight
    set({ status: 'loading', loadError: null })
    const run = (async () => {
      try {
        await db.seedLibrary(seedCards(new Date().toISOString()), SEED_VERSION)
        const { cards, invalid } = await db.loadLibrary()
        if (invalid.length > 0) console.warn('Pominięto uszkodzone karty Cyberdecku', invalid)
        set({ cards, invalid, status: 'ready' })
      } catch (error) {
        console.error('Nie udało się otworzyć biblioteki kart', error)
        set({ status: 'error', loadError: errorMessage(error), cards: [], invalid: [] })
      } finally {
        inflight = null
      }
    })()
    inflight = run
    return run
  },

  async upsert(card) {
    try {
      await db.putLibraryCard(card)
    } catch (error) {
      return fail('Nie udało się zapisać karty', error)
    }
    set({ cards: mergeCards(get().cards, [card]) })
    return true
  },

  async duplicate(id) {
    const original = get().cards.find((c) => c.id === id)
    if (!original) return null
    const copy = duplicateCard(original, new Date().toISOString())
    return (await get().upsert(copy)) ? copy : null
  },

  async remove(id) {
    try {
      await db.deleteLibraryCard(id)
    } catch (error) {
      return fail('Nie udało się usunąć karty', error)
    }
    set({ cards: get().cards.filter((c) => c.id !== id) })
    return true
  },

  async setHidden(id, hidden) {
    const card = get().cards.find((c) => c.id === id)
    if (!card) return false
    return get().upsert({ ...card, hidden, updatedAt: new Date().toISOString() })
  },

  async restoreBookCards() {
    const plan = planRestore(get().cards, new Date().toISOString())
    const changed = [...plan.missing, ...plan.edited]
    if (changed.length === 0) return 0
    try {
      await db.putLibraryCards(changed)
    } catch (error) {
      fail('Nie udało się przywrócić kart z podręcznika', error)
      return 0
    }
    set({ cards: mergeCards(get().cards, changed) })
    return changed.length
  },

  async importCards(incoming, resolution) {
    const now = new Date().toISOString()
    const plan = planImport(get().cards, incoming)
    const { toStore, summary } = applyImportPlan(plan, resolution, now)
    try {
      await db.putLibraryCards(toStore)
    } catch (error) {
      fail('Nie udało się zaimportować kart', error)
      return null
    }
    set({ cards: mergeCards(get().cards, toStore) })
    return summary
  },

  exportCards(ids) {
    const all = get().cards
    const picked = ids ? all.filter((c) => ids.includes(c.id)) : all
    return buildExportText(picked, new Date().toISOString())
  },
}))
