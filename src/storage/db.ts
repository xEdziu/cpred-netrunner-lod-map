import { openDB } from 'idb'
import type { DBSchema, IDBPDatabase } from 'idb'
import { parseProject } from '@/model'
import type { ParseResult, Project } from '@/model'

export const DB_NAME = 'cpred-netmap'
export const DB_VERSION = 1
const LAST_PROJECT_KEY = 'lastProjectId'

interface NetmapDB extends DBSchema {
  projects: { key: string; value: Project }
  meta: { key: string; value: string }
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
      upgrade(db) {
        db.createObjectStore('projects', { keyPath: 'id' })
        db.createObjectStore('meta')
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
