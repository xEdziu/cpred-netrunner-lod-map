import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import { createProject, createToken } from '@/model'
import type { LibraryObject } from '@/model'
import { buildLibraryObject, parseObjectLibraryText } from '@/features/library/objectLogic'
import { closeDb } from '@/storage/db'
import { useObjectLibraryStore } from './objectLibraryStore'

const store = () => useObjectLibraryStore.getState()

function makeObject(name: string): LibraryObject {
  const p = createProject('Źródło')
  p.scenes[0].map.layers[0].elements = [createToken('enemy', { id: 'tok', label: name })]
  const object = buildLibraryObject(p, p.scenes[0], ['tok'], { name, tags: ['wróg'], thumbnail: null })
  if (!object) throw new Error('build failed')
  return object
}

beforeEach(async () => {
  closeDb()
  globalThis.indexedDB = new IDBFactory()
  useObjectLibraryStore.setState({ objects: [], status: 'loading', invalid: [], loadError: null })
  await store().load()
})

describe('object library store', () => {
  it('starts empty and persists adds across a reload', async () => {
    expect(store().status).toBe('ready')
    expect(store().objects).toEqual([])
    const o = makeObject('Strażnik')
    expect(await store().add(o)).toBe(true)
    await store().load()
    expect(store().objects.map((x) => x.id)).toEqual([o.id])
  })

  it('renames, re-tags and removes', async () => {
    const o = makeObject('Strażnik')
    await store().add(o)
    expect(await store().update(o.id, { name: '  Wartownik ', tags: ['A', 'a', 'B'] })).toBe(true)
    expect(store().objects[0]).toMatchObject({ name: 'Wartownik', tags: ['A', 'B'] })
    expect(await store().update(o.id, { name: '   ' })).toBe(false)
    expect(await store().remove(o.id)).toBe(true)
    expect(store().objects).toEqual([])
  })

  it('imports with the merge rules and round-trips an export', async () => {
    const one = makeObject('Jeden')
    const two = makeObject('Dwa')
    await store().add(one)
    await store().add(two)
    const text = store().exportObjects()
    const parsed = parseObjectLibraryText(text)
    if (!parsed.ok) throw new Error('parse failed')

    // importing the same file: everything identical
    let summary = await store().importObjects(parsed.objects, 'skip')
    expect(summary).toMatchObject({ added: 0, identical: 2 })

    // a changed copy of "one" conflicts; "copy" keeps both
    const changed = { ...structuredClone(one), name: 'Jeden v2' }
    summary = await store().importObjects([changed], 'copy')
    expect(summary).toMatchObject({ copied: 1 })
    expect(store().objects).toHaveLength(3)

    summary = await store().importObjects([changed], 'replace')
    expect(summary).toMatchObject({ replaced: 1 })
    expect(store().objects.find((o) => o.id === one.id)?.name).toBe('Jeden v2')

    // export of a subset, imported into an empty library
    const subset = parseObjectLibraryText(store().exportObjects([two.id]))
    if (!subset.ok) throw new Error('parse failed')
    expect(subset.objects.map((o) => o.id)).toEqual([two.id])
    closeDb()
    globalThis.indexedDB = new IDBFactory()
    useObjectLibraryStore.setState({ objects: [], status: 'loading', invalid: [], loadError: null })
    await store().load()
    summary = await store().importObjects(subset.objects, 'skip')
    expect(summary).toMatchObject({ added: 1 })
    expect(store().objects[0]).toEqual(two)
  })
})
