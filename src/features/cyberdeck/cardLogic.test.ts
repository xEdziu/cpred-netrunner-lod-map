import { describe, expect, it } from 'vitest'
import type { LibraryCard } from '@/model'
import {
  DEFAULT_FILTER,
  applyImportPlan,
  buildExportText,
  cardFromDraft,
  draftFromCard,
  duplicateCard,
  emptyDraft,
  filterCards,
  fold,
  parseCyberdeckText,
  planImport,
  planRestore,
} from './cardLogic'
import { BOOK_CARDS, seedCards } from './seedCards'

const NOW = '2026-06-01T00:00:00.000Z'
const byName = (name: string): LibraryCard => structuredClone(BOOK_CARDS.find((c) => c.name === name)!)

describe('filtering', () => {
  const cards = seedCards(NOW)

  it('folds diacritics', () => {
    expect(fold('Żmija Łódź')).toBe('zmija lodz')
  })

  it('searches name, subtype and effect', () => {
    expect(filterCards(cards, { ...DEFAULT_FILTER, query: 'zmija' }).map((c) => c.name)).toEqual(['Żmija'])
    expect(filterCards(cards, { ...DEFAULT_FILTER, query: 'przeciwprogramowy' }).length).toBeGreaterThan(3)
    expect(filterCards(cards, { ...DEFAULT_FILTER, query: 'maskowania' }).map((c) => c.name)).toEqual(['Gumka'])
  })

  it('filters by type and "own"', () => {
    expect(filterCards(cards, { ...DEFAULT_FILTER, type: 'demon' })).toHaveLength(3)
    expect(filterCards(cards, { ...DEFAULT_FILTER, type: 'mine' })).toHaveLength(0)
    const mine = { ...byName('Gumka'), id: 'user:1', source: 'user' as const }
    expect(filterCards([...cards, mine], { ...DEFAULT_FILTER, type: 'mine' })).toHaveLength(1)
  })

  it('hides hidden cards unless asked', () => {
    const list = [{ ...byName('Gumka'), hidden: true }, byName('Miecz')]
    expect(filterCards(list, DEFAULT_FILTER)).toHaveLength(1)
    expect(filterCards(list, { ...DEFAULT_FILTER, showHidden: true })).toHaveLength(2)
  })

  it('sorts by type then name', () => {
    const sorted = filterCards(cards, DEFAULT_FILTER)
    expect(sorted[0].type).toBe('blackIce')
    expect(sorted.at(-1)?.type).toBe('program')
  })
})

describe('editor draft', () => {
  it('requires a name and numeric stats', () => {
    const d = { ...emptyDraft('blackIce'), name: '  ', stats: { ...emptyDraft().stats, per: 'x', spd: '100' } }
    const r = cardFromDraft(d, null, NOW)
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.errors.name).toBeTruthy()
      expect(r.errors.per).toContain('liczbę')
      expect(r.errors.spd).toContain('0 do 99')
    }
  })

  it('builds a user card, nulling stats irrelevant for the type', () => {
    const d = { ...emptyDraft('floor'), name: 'Piętro 1', effect: 'Tekst', stats: { ...emptyDraft().stats, atk: '5' } }
    const r = cardFromDraft(d, null, NOW)
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.card.source).toBe('user')
      expect(r.card.id).toMatch(/^user:/)
      expect(r.card.stats.atk).toBeNull()
      expect(r.card.imageAssetId).toBeNull()
    }
  })

  it('keeps id, source and visibility when editing', () => {
    const base = { ...byName('Tarcza'), hidden: true }
    const r = cardFromDraft({ ...draftFromCard(base), effect: 'Nowy' }, base, NOW)
    expect(r.ok && r.card).toMatchObject({ id: 'book:tarcza', source: 'book', hidden: true, effect: 'Nowy', updatedAt: NOW })
  })

  it('duplicates as a visible user copy', () => {
    const copy = duplicateCard({ ...byName('Tarcza'), hidden: true }, NOW)
    expect(copy).toMatchObject({ source: 'user', hidden: false, name: 'Tarcza (kopia)' })
    expect(copy.id).not.toBe('book:tarcza')
  })
})

describe('restore book cards', () => {
  it('is empty for a pristine library', () => {
    const plan = planRestore(seedCards(NOW), NOW)
    expect(plan.missing).toHaveLength(0)
    expect(plan.edited).toHaveLength(0)
  })

  it('finds missing and edited cards and keeps scan/visibility', () => {
    const image = { mime: 'image/png' as const, dataUrl: 'data:image/png;base64,AA==' }
    const stored = seedCards(NOW)
      .filter((c) => c.id !== 'book:kraken')
      .map((c) => (c.id === 'book:lisz' ? { ...c, stats: { ...c.stats, atk: 9 }, image, hidden: true } : c))
    const plan = planRestore(stored, NOW)
    expect(plan.missing.map((c) => c.id)).toEqual(['book:kraken'])
    expect(plan.edited).toHaveLength(1)
    expect(plan.edited[0]).toMatchObject({ id: 'book:lisz', image, hidden: true })
    expect(plan.edited[0].stats.atk).toBe(6)
  })

  it('ignores user cards', () => {
    const plan = planRestore([...seedCards(NOW), { ...byName('Gumka'), id: 'user:x', source: 'user' }], NOW)
    expect(plan.missing.length + plan.edited.length).toBe(0)
  })
})

describe('import / export', () => {
  const existing = seedCards(NOW)

  it('round-trips an export', () => {
    const parsed = parseCyberdeckText(buildExportText(existing, NOW))
    expect(parsed).toEqual({ ok: true, cards: existing })
  })

  it('reports bad files in Polish', () => {
    expect(parseCyberdeckText('nie json')).toEqual({ ok: false, errors: ['Plik nie jest poprawnym JSON-em.'] })
    const wrong = parseCyberdeckText(JSON.stringify({ format: 'x', version: 1, exportedAt: NOW, cards: [] }))
    expect(wrong.ok).toBe(false)
    const dup = parseCyberdeckText(buildExportText([existing[0], existing[0]], NOW))
    expect(dup.ok).toBe(false)
    if (!dup.ok) expect(dup.errors[0]).toContain('powtórzony')
  })

  it('skips identical, adds new and flags conflicts', () => {
    const changed = { ...existing[1], effect: 'inny' }
    const fresh = { ...existing[2], id: 'user:new' }
    const plan = planImport(existing, [existing[0], changed, fresh])
    expect(plan.identical).toBe(1)
    expect(plan.conflicts).toEqual([changed])
    expect(plan.add).toEqual([fresh])
  })

  it('ignores updatedAt when comparing', () => {
    const plan = planImport(existing, [{ ...existing[0], updatedAt: '2030-01-01T00:00:00.000Z' }])
    expect(plan.identical).toBe(1)
  })

  it('applies replace / copy / skip', () => {
    const changed = { ...existing[1], effect: 'inny' }
    const plan = planImport(existing, [changed])
    const replace = applyImportPlan(plan, 'replace', NOW)
    expect(replace.toStore).toEqual([changed])
    expect(replace.summary.replaced).toBe(1)
    const copy = applyImportPlan(plan, 'copy', NOW)
    expect(copy.toStore[0].id).toMatch(/^user:/)
    expect(copy.toStore[0].name).toContain('(kopia)')
    expect(copy.toStore[0].source).toBe('user')
    const skip = applyImportPlan(plan, 'skip', NOW)
    expect(skip.toStore).toEqual([])
    expect(skip.summary.skipped).toBe(1)
  })
})
