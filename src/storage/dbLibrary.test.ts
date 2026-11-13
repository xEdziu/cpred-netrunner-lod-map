import { openDB } from 'idb'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import { createProject, createToken } from '@/model'
import type { LibraryCard, LibraryObject } from '@/model'
import { buildLibraryObject } from '@/features/library/objectLogic'
import { BOOK_CARDS, SEED_VERSION, seedCards } from '@/features/cyberdeck/seedCards'
import {
  DB_NAME,
  closeDb,
  deleteLibraryCard,
  deleteObject,
  getCyberdeckSeedVersion,
  loadLibrary,
  loadObjects,
  loadProject,
  putLibraryCard,
  putLibraryCards,
  putObject,
  putObjects,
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

function makeObject(id: string, name = 'Obiekt'): LibraryObject {
  const p = createProject('Źródło')
  p.scenes[0].map.layers[0].elements = [createToken('enemy', { id: 'tok' })]
  const object = buildLibraryObject(p, p.scenes[0], ['tok'], { name, tags: ['a'], thumbnail: null, now: NOW })
  if (!object) throw new Error('build failed')
  return { ...object, id }
}

describe('db upgrade v2 -> v3', () => {
  it('keeps projects and cyberdeck cards and adds the objects store', async () => {
    const project = createProject('Projekt v2')
    const v2 = await openDB(DB_NAME, 2, {
      upgrade(db) {
        db.createObjectStore('projects', { keyPath: 'id' })
        db.createObjectStore('meta')
        db.createObjectStore('cyberdeck', { keyPath: 'id' })
      },
    })
    await v2.put('projects', project)
    await v2.put('cyberdeck', userCard('user:keep'))
    v2.close()

    expect(await loadProject(project.id)).toEqual({ ok: true, project })
    expect((await loadLibrary()).cards.map((c) => c.id)).toEqual(['user:keep'])
    expect((await loadObjects()).objects).toEqual([])
    await putObject(makeObject('o1'))
    expect((await loadObjects()).objects.map((o) => o.id)).toEqual(['o1'])
  })
})

describe('object library storage', () => {
  it('stores, overwrites and deletes objects', async () => {
    await putObjects([makeObject('a', 'A'), makeObject('b', 'B')])
    expect((await loadObjects()).objects.map((o) => o.name).sort()).toEqual(['A', 'B'])
    await putObject(makeObject('a', 'A2'))
    expect((await loadObjects()).objects.find((o) => o.id === 'a')?.name).toBe('A2')
    await deleteObject('b')
    expect((await loadObjects()).objects.map((o) => o.id)).toEqual(['a'])
    await putObjects([])
  })

  it('skips and reports records that fail validation without deleting them', async () => {
    await putObject(makeObject('good'))
    const db = await openDB(DB_NAME)
    await db.put('objects', { id: 'broken', name: '' })
    db.close()
    closeDb()
    const { objects, invalid } = await loadObjects()
    expect(objects.map((o) => o.id)).toEqual(['good'])
    expect(invalid).toHaveLength(1)
    expect(invalid[0]).toContain('Obiekt "broken"')
    // the broken record is still there
    const again = await openDB(DB_NAME)
    expect(await again.count('objects')).toBe(2)
    again.close()
  })
})
