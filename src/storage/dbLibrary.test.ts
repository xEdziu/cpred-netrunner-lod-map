import { openDB } from 'idb'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import { createProject } from '@/model'
import type { LibraryCard } from '@/model'
import { BOOK_CARDS, SEED_VERSION, seedCards } from '@/features/cyberdeck/seedCards'
import {
  DB_NAME,
  closeDb,
  deleteLibraryCard,
  getCyberdeckSeedVersion,
  loadLibrary,
  loadProject,
  putLibraryCard,
  putLibraryCards,
  seedLibrary,
} from './db'

beforeEach(() => {
  closeDb()
  globalThis.indexedDB = new IDBFactory()
})

const NOW = '2026-06-01T00:00:00.000Z'

function userCard(id: string, name = 'Moja'): LibraryCard {
  return { ...structuredClone(BOOK_CARDS[0]), id, name, source: 'user', updatedAt: NOW }
}

describe('db upgrade v1 -> v2', () => {
  it('keeps stored projects and adds the cyberdeck store', async () => {
    const project = createProject('Stary projekt')
    const v1 = await openDB(DB_NAME, 1, {
      upgrade(db) {
        db.createObjectStore('projects', { keyPath: 'id' })
        db.createObjectStore('meta')
      },
    })
    await v1.put('projects', project)
    await v1.put('meta', project.id, 'lastProjectId')
    v1.close()

    const result = await loadProject(project.id)
    expect(result).toEqual({ ok: true, project })
    expect((await loadLibrary()).cards).toEqual([])
    await putLibraryCard(userCard('user:a'))
    expect((await loadLibrary()).cards).toHaveLength(1)
  })
})

describe('cyberdeck library storage', () => {
  it('seeds once and is idempotent', async () => {
    expect(await getCyberdeckSeedVersion()).toBeNull()
    expect(await seedLibrary(seedCards(NOW), SEED_VERSION)).toBe(true)
    expect(await getCyberdeckSeedVersion()).toBe(SEED_VERSION)
    expect((await loadLibrary()).cards).toHaveLength(BOOK_CARDS.length)

    await deleteLibraryCard('book:zmija')
    expect(await seedLibrary(seedCards(NOW), SEED_VERSION)).toBe(false)
    expect((await loadLibrary()).cards).toHaveLength(BOOK_CARDS.length - 1)
  })

  it('does not overwrite an existing card while seeding', async () => {
    await putLibraryCard({ ...seedCards(NOW)[0], name: 'Zmieniona' })
    await seedLibrary(seedCards(NOW), SEED_VERSION)
    const cards = (await loadLibrary()).cards
    expect(cards.find((c) => c.id === BOOK_CARDS[0].id)?.name).toBe('Zmieniona')
  })

  it('skips and reports invalid records instead of crashing', async () => {
    await putLibraryCard(userCard('user:ok'))
    await putLibraryCards([{ ...userCard('user:bad'), name: '' }, userCard('user:ok2')])
    const { cards, invalid } = await loadLibrary()
    expect(cards.map((c) => c.id).sort()).toEqual(['user:ok', 'user:ok2'])
    expect(invalid).toHaveLength(1)
    expect(invalid[0]).toContain('user:bad')
  })

  it('rejects svg images and a non-null imageAssetId', async () => {
    await putLibraryCards([
      { ...userCard('user:svg'), image: { mime: 'image/svg+xml', dataUrl: 'data:image/svg+xml;base64,AA==' } } as never,
      { ...userCard('user:asset'), imageAssetId: 'x' } as never,
    ])
    const { cards, invalid } = await loadLibrary()
    expect(cards).toEqual([])
    expect(invalid).toHaveLength(2)
  })
})
