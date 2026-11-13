import { openDB } from 'idb'
import type { DBSchema, IDBPDatabase } from 'idb'
import { formatIssues, libraryCardSchema, libraryObjectSchema, parseProject } from '@/model'
import type { LibraryCard, LibraryObject, ParseResult, Project } from '@/model'

export const DB_NAME = 'cpred-netmap'
export const DB_VERSION = 3
const LAST_PROJECT_KEY = 'lastProjectId'
const CYBERDECK_SEED_KEY = 'cyberdeckSeedVersion'

interface NetmapDB extends DBSchema {
  projects: { key: string; value: Project }
  meta: { key: string; value: string }
  cyberdeck: { key: string; value: LibraryCard }
  objects: { key: string; value: LibraryObject }
}

export interface ProjectSummary {
  id: string
  name: string
  updatedAt: string
}

let dbPromise: Promise<IDBPDatabase<NetmapDB>> | null = null

function getDb(): Promise<IDBPDatabase<NetmapDB>> {
  if (!dbPromise) {
    const opened = openDB<NetmapDB>(DB_NAME, DB_VERSION, {
      // Incremental: every step only runs for databases older than it, so existing projects survive.
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          db.createObjectStore('projects', { keyPath: 'id' })
          db.createObjectStore('meta')
        }
        if (oldVersion < 2) {
          db.createObjectStore('cyberdeck', { keyPath: 'id' })
        }
        if (oldVersion < 3) {
          db.createObjectStore('objects', { keyPath: 'id' })
        }
      },
      blocking() {
        // another tab wants to upgrade/delete the DB: release our connection
        closeDb()
      },
      terminated() {
        if (dbPromise === opened) dbPromise = null
      },
    })
    dbPromise = opened
    opened.catch(() => {
      if (dbPromise === opened) dbPromise = null
    })
  }
  return dbPromise
}

/** Closes the shared connection (it is reopened lazily on next use). */
export function closeDb(): void {
  const current = dbPromise
  dbPromise = null
  current?.then((db) => db.close()).catch(() => undefined)
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const db = await getDb()
  const all = await db.getAll('projects')
  return all
    .map((p) => ({ id: p.id, name: p.name, updatedAt: p.updatedAt }))
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0))
}

/** `null` = no such project. Stored data is re-validated, never trusted. */
export async function loadProject(id: string): Promise<ParseResult | null> {
  const db = await getDb()
  const raw: unknown = await db.get('projects', id)
  if (raw === undefined) return null
  return parseProject(raw)
}

export async function saveProject(project: Project): Promise<void> {
  const db = await getDb()
  await db.put('projects', project)
}

export async function deleteProject(id: string): Promise<void> {
  const db = await getDb()
  await db.delete('projects', id)
}

export async function getLastProjectId(): Promise<string | null> {
  const db = await getDb()
  return (await db.get('meta', LAST_PROJECT_KEY)) ?? null
}

export async function setLastProjectId(id: string): Promise<void> {
  const db = await getDb()
  await db.put('meta', id, LAST_PROJECT_KEY)
}

export interface LoadedLibrary {
  cards: LibraryCard[]
  /** Polish descriptions of stored records that failed validation (they are skipped, not deleted). */
  invalid: string[]
}

/** Reads the whole Cyberdeck library; every record is re-validated and bad ones are reported. */
export async function loadLibrary(): Promise<LoadedLibrary> {
  const db = await getDb()
  const raw: unknown[] = await db.getAll('cyberdeck')
  const cards: LibraryCard[] = []
  const invalid: string[] = []
  for (const record of raw) {
    const result = libraryCardSchema.safeParse(record)
    if (result.success) {
      cards.push(result.data)
      continue
    }
    const id =
      typeof record === 'object' && record !== null && 'id' in record ? String((record as { id: unknown }).id) : '?'
    invalid.push(`Karta "${id}": ${formatIssues(result.error.issues).slice(0, 3).join('; ')}`)
  }
  return { cards, invalid }
}

export async function putLibraryCard(card: LibraryCard): Promise<void> {
  const db = await getDb()
  await db.put('cyberdeck', card)
}

/** Writes all cards in one transaction (all or nothing). */
export async function putLibraryCards(cards: readonly LibraryCard[]): Promise<void> {
  if (cards.length === 0) return
  const db = await getDb()
  const tx = db.transaction('cyberdeck', 'readwrite')
  await Promise.all([...cards.map((card) => tx.store.put(card)), tx.done])
}

export async function deleteLibraryCard(id: string): Promise<void> {
  const db = await getDb()
  await db.delete('cyberdeck', id)
}

export async function getCyberdeckSeedVersion(): Promise<string | null> {
  const db = await getDb()
  return (await db.get('meta', CYBERDECK_SEED_KEY)) ?? null
}

/**
 * First-run seeding, atomic: when no seed version is recorded yet, inserts the cards that are not
 * stored yet and records `version`. Returns true when it seeded (false = already done, e.g. by
 * another tab), so it is idempotent.
 */
export async function seedLibrary(cards: readonly LibraryCard[], version: string): Promise<boolean> {
  const db = await getDb()
  const tx = db.transaction(['cyberdeck', 'meta'], 'readwrite')
  const meta = tx.objectStore('meta')
  const store = tx.objectStore('cyberdeck')
  if ((await meta.get(CYBERDECK_SEED_KEY)) !== undefined) {
    await tx.done
    return false
  }
  for (const card of cards) {
    if ((await store.get(card.id)) === undefined) await store.put(card)
  }
  await meta.put(version, CYBERDECK_SEED_KEY)
  await tx.done
  return true
}

export interface LoadedObjects {
  objects: LibraryObject[]
  /** Polish descriptions of stored records that failed validation (they are skipped, not deleted). */
  invalid: string[]
}

/** Reads the whole GM object library; every record is re-validated and bad ones are reported. */
export async function loadObjects(): Promise<LoadedObjects> {
  const db = await getDb()
  const raw: unknown[] = await db.getAll('objects')
  const objects: LibraryObject[] = []
  const invalid: string[] = []
  for (const record of raw) {
    const result = libraryObjectSchema.safeParse(record)
    if (result.success) {
      objects.push(result.data)
      continue
    }
    const id =
      typeof record === 'object' && record !== null && 'id' in record ? String((record as { id: unknown }).id) : '?'
    invalid.push(`Obiekt "${id}": ${formatIssues(result.error.issues).slice(0, 3).join('; ')}`)
  }
  return { objects, invalid }
}

export async function putObject(object: LibraryObject): Promise<void> {
  const db = await getDb()
  await db.put('objects', object)
}

/** Writes all objects in one transaction (all or nothing). */
export async function putObjects(objects: readonly LibraryObject[]): Promise<void> {
  if (objects.length === 0) return
  const db = await getDb()
  const tx = db.transaction('objects', 'readwrite')
  await Promise.all([...objects.map((object) => tx.store.put(object)), tx.done])
}

export async function deleteObject(id: string): Promise<void> {
  const db = await getDb()
  await db.delete('objects', id)
}
