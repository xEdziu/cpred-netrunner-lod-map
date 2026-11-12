import { describe, expect, it } from 'vitest'
import { libraryCardSchema } from '@/model'
import { BOOK_CARDS, BOOK_CARD_IDS } from './seedCards'
import { statKeysFor } from './cardLogic'

describe('seed cards', () => {
  it('has the book cards with valid, unique ids', () => {
    expect(BOOK_CARDS).toHaveLength(30)
    expect(BOOK_CARD_IDS.size).toBe(30)
    for (const card of BOOK_CARDS) {
      expect(card.id).toBe(`book:${card.id.slice(5)}`)
      expect(card.source).toBe('book')
      expect(libraryCardSchema.safeParse(card).success).toBe(true)
    }
  })

  it('counts per type and only fills the relevant stats', () => {
    const count = (type: string) => BOOK_CARDS.filter((c) => c.type === type).length
    expect(count('blackIce')).toBe(12)
    expect(count('demon')).toBe(3)
    expect(count('program')).toBe(15)
    expect(count('floor')).toBe(0)
    for (const card of BOOK_CARDS) {
      const relevant = new Set<string>(statKeysFor(card.type))
      for (const [key, value] of Object.entries(card.stats)) {
        expect(value !== null).toBe(relevant.has(key))
      }
    }
  })

  it('spot-checks stats from the rulebook table', () => {
    const kraken = BOOK_CARDS.find((c) => c.name === 'Kraken')
    expect(kraken?.stats).toMatchObject({ per: 6, spd: 2, atk: 8, def: 4, rez: 30 })
    const balron = BOOK_CARDS.find((c) => c.name === 'Balron')
    expect(balron?.stats).toMatchObject({ rez: 30, interface: 7, netActions: 4, combatValue: 14 })
  })
})
