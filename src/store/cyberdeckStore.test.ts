import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import { BOOK_CARDS } from '@/features/cyberdeck/seedCards'
import { parseCyberdeckText } from '@/features/cyberdeck/cardLogic'
import { closeDb } from '@/storage/db'
import { useCyberdeckStore } from './cyberdeckStore'

const store = () => useCyberdeckStore.getState()

beforeEach(async () => {
  closeDb()
  globalThis.indexedDB = new IDBFactory()
  useCyberdeckStore.setState({ cards: [], status: 'loading', invalid: [], loadError: null })
  await store().load()
})

describe('cyberdeck store', () => {
  it('seeds the book cards on first load', () => {
    expect(store().status).toBe('ready')
    expect(store().cards).toHaveLength(BOOK_CARDS.length)
  })

  it('persists edits across a reload', async () => {
    const card = { ...store().cards[0], name: 'Zmieniona' }
    expect(await store().upsert(card)).toBe(true)
    await store().load()
    expect(store().cards.find((c) => c.id === card.id)?.name).toBe('Zmieniona')
  })

  it('duplicates, hides and removes', async () => {
    const original = store().cards[0]
    const copy = await store().duplicate(original.id)
    expect(copy?.source).toBe('user')
    expect(store().cards).toHaveLength(BOOK_CARDS.length + 1)
    expect(await store().setHidden(original.id, true)).toBe(true)
    expect(store().cards.find((c) => c.id === original.id)?.hidden).toBe(true)
    expect(await store().remove(original.id)).toBe(true)
    expect(store().cards.find((c) => c.id === original.id)).toBeUndefined()
  })

  it('restores deleted and edited book cards, keeping user cards', async () => {
    const mine = await store().duplicate('book:gumka')
    await store().remove('book:kraken')
    await store().upsert({ ...store().cards.find((c) => c.id === 'book:lisz')!, effect: 'x' })
    expect(await store().restoreBookCards()).toBe(2)
    expect(store().cards.find((c) => c.id === 'book:kraken')).toBeDefined()
    expect(store().cards.find((c) => c.id === 'book:lisz')?.effect).not.toBe('x')
    expect(store().cards.find((c) => c.id === mine?.id)).toBeDefined()
    expect(await store().restoreBookCards()).toBe(0)
  })

  it('exports and re-imports with merge rules', async () => {
    const parsed = parseCyberdeckText(store().exportCards())
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const summary = await store().importCards(parsed.cards, 'skip')
    expect(summary).toMatchObject({ added: 0, identical: BOOK_CARDS.length, skipped: 0 })

    const changed = { ...parsed.cards[0], effect: 'inny' }
    const kept = await store().importCards([changed], 'copy')
    expect(kept?.copied).toBe(1)
    expect(store().cards).toHaveLength(BOOK_CARDS.length + 1)
    const replaced = await store().importCards([changed], 'replace')
    expect(replaced?.replaced).toBe(1)
    expect(store().cards.find((c) => c.id === changed.id)?.effect).toBe('inny')
  })

  it('exports only the requested ids', () => {
    const parsed = parseCyberdeckText(store().exportCards(['book:gumka']))
    expect(parsed.ok && parsed.cards.map((c) => c.id)).toEqual(['book:gumka'])
  })
})
