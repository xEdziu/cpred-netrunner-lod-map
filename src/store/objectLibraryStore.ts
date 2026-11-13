import { create } from 'zustand'
import { toast } from 'sonner'
import type { LibraryObject } from '@/model'
import * as db from '@/storage/db'
import {
  applyObjectImportPlan,
  buildObjectExportText,
  normalizeTags,
  planObjectImport,
} from '@/features/library/objectLogic'
import type { ConflictResolution, ImportSummary } from '@/lib/importMerge'

export type ObjectLibraryStatus = 'loading' | 'ready' | 'error'

export interface ObjectLibraryState {
  objects: LibraryObject[]
  status: ObjectLibraryStatus
  /** Stored records that failed validation (skipped, left in the database). */
  invalid: string[]
  loadError: string | null

  load: () => Promise<void>
  /** Stores a new object; resolves to false (and shows a toast) when the write failed. */
  add: (object: LibraryObject) => Promise<boolean>
  /** Renames and / or re-tags an object. */
  update: (id: string, changes: { name?: string; tags?: readonly string[] }) => Promise<boolean>
  remove: (id: string) => Promise<boolean>
  importObjects: (incoming: readonly LibraryObject[], resolution: ConflictResolution) => Promise<ImportSummary | null>
  /** JSON text of the library, or of `ids` only. */
  exportObjects: (ids?: readonly string[]) => string
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function fail(what: string, error: unknown): false {
  console.error(what, error)
  toast.error(`${what}: ${errorMessage(error)}`)
  return false
}

/** Replaces objects with the same id and appends new ones (keeps order of existing). */
function mergeObjects(current: readonly LibraryObject[], changed: readonly LibraryObject[]): LibraryObject[] {
  const byId = new Map(changed.map((o) => [o.id, o]))
  const next = current.map((o) => byId.get(o.id) ?? o)
  const known = new Set(current.map((o) => o.id))
  for (const o of changed) if (!known.has(o.id)) next.push(o)
  return next
}

let inflight: Promise<void> | null = null

/**
 * The global GM object library. Separate from the project store: no undo history, every edit is
 * written to IndexedDB first and only then shown.
 */
export const useObjectLibraryStore = create<ObjectLibraryState>()((set, get) => ({
  objects: [],
  status: 'loading',
  invalid: [],
  loadError: null,

  load() {
    // concurrent callers (re-mounted panel, StrictMode) share one run
    if (inflight) return inflight
    set({ status: 'loading', loadError: null })
    const run = (async () => {
      try {
        const { objects, invalid } = await db.loadObjects()
        if (invalid.length > 0) console.warn('Pominięto uszkodzone obiekty biblioteki', invalid)
        set({ objects, invalid, status: 'ready' })
      } catch (error) {
        console.error('Nie udało się otworzyć biblioteki obiektów', error)
        set({ status: 'error', loadError: errorMessage(error), objects: [], invalid: [] })
      } finally {
        inflight = null
      }
    })()
    inflight = run
    return run
  },

  async add(object) {
    try {
      await db.putObject(object)
    } catch (error) {
      return fail('Nie udało się zapisać obiektu w bibliotece', error)
    }
    set({ objects: mergeObjects(get().objects, [object]) })
    return true
  },

  async update(id, changes) {
    const current = get().objects.find((o) => o.id === id)
    if (!current) return false
    const name = changes.name === undefined ? current.name : changes.name.trim()
    const tags = changes.tags === undefined ? current.tags : normalizeTags(changes.tags)
    if (name === '') return false
    const next: LibraryObject = { ...current, name, tags, updatedAt: new Date().toISOString() }
    try {
      await db.putObject(next)
    } catch (error) {
      return fail('Nie udało się zapisać obiektu', error)
    }
    set({ objects: mergeObjects(get().objects, [next]) })
    return true
  },

  async remove(id) {
    try {
      await db.deleteObject(id)
    } catch (error) {
      return fail('Nie udało się usunąć obiektu', error)
    }
    set({ objects: get().objects.filter((o) => o.id !== id) })
    return true
  },

  async importObjects(incoming, resolution) {
    const now = new Date().toISOString()
    const plan = planObjectImport(get().objects, incoming)
    const { toStore, summary } = applyObjectImportPlan(plan, resolution, now)
    try {
      await db.putObjects(toStore)
    } catch (error) {
      fail('Nie udało się zaimportować obiektów', error)
      return null
    }
    set({ objects: mergeObjects(get().objects, toStore) })
    return summary
  },

  exportObjects(ids) {
    const all = get().objects
    const picked = ids ? all.filter((o) => ids.includes(o.id)) : all
    return buildObjectExportText(picked, new Date().toISOString())
  },
}))
