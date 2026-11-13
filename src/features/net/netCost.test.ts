import { describe, expect, it } from 'vitest'
import { createCard } from '@/model'
import type { Card, Floor, FloorContent, NetArchitecture } from '@/model'
import { dvPrice, floorPrice, formatEd, netCost, parsePrice } from './netCost'

const floor = (id: string, parentId: string | null, contents: FloorContent[] = []): Floor => ({ id, parentId, contents })
const net = (...floors: Floor[]): NetArchitecture => ({ difficulty: 'standard', floors })
const ice = (price: string, name = 'LOD'): Card => ({ ...createCard('blackIce', name), price })

/** A chain of `n` floors. */
const chain = (n: number): Floor[] =>
  Array.from({ length: n }, (_, i) => floor(`f${i}`, i === 0 ? null : `f${i - 1}`))

describe('floorPrice', () => {
  it.each([
    [3, 1000],
    [6, 1000],
    [7, 5000],
    [12, 5000],
    [13, 10_000],
    [18, 10_000],
  ])('%i floors → %i ed per floor', (count, price) => {
    expect(floorPrice(count)).toBe(price)
  })
})

describe('dvPrice', () => {
  it.each([
    [4, 500],
    [6, 500],
    [7, 500],
    [8, 1000],
    [9, 1000],
    [10, 5000],
    [11, 5000],
    [12, 10_000],
    [14, 10_000],
  ])('DV %i → %i ed', (dv, price) => {
    expect(dvPrice(dv)).toBe(price)
  })
})

describe('parsePrice / formatEd', () => {
  it('reads digits and ignores spaces', () => {
    expect(parsePrice('1000 ed')).toBe(1000)
    expect(parsePrice('10 000 ed')).toBe(10_000)
    expect(parsePrice('100 ed')).toBe(100)
    expect(parsePrice('')).toBeNull()
    expect(parsePrice('brak')).toBeNull()
  })
  it('formats with non-breaking spaces', () => {
    expect(formatEd(1234567)).toBe('1 234 567 ed')
    expect(formatEd(500)).toBe('500 ed')
  })
})

describe('netCost', () => {
  it('is zero for an empty architecture', () => {
    expect(netCost(net(), []).total).toBe(0)
  })

  it('adds the floors and the DV-priced items', () => {
    const floors = chain(3)
    floors[0].contents.push({ id: 'p', type: 'password', dv: 6 })
    floors[1].contents.push({ id: 'f', type: 'file', dv: 8, name: '', note: '' })
    floors[2].contents.push({ id: 'n', type: 'controlNode', dv: 12, name: '' }, { id: 'x', type: 'note', text: 'a' })
    const cost = netCost(net(...floors), [])
    expect(cost.floorsSubtotal).toBe(3000)
    expect(cost.total).toBe(3000 + 500 + 1000 + 10_000)
    expect(cost.items).toHaveLength(3) // notes are free
  })

  it('prices LOD from the card and doubles / triples identical ones on one floor', () => {
    const card = ice('100 ed')
    const floors = chain(3)
    floors[1].contents.push({ id: 'a', type: 'blackIce', cardId: card.id }, { id: 'b', type: 'blackIce', cardId: card.id })
    floors[2].contents.push(
      { id: 'c', type: 'blackIce', cardId: card.id },
      { id: 'd', type: 'blackIce', cardId: card.id },
      { id: 'e', type: 'blackIce', cardId: card.id },
    )
    floors[0].contents.push({ id: 'g', type: 'blackIce', cardId: card.id })
    const cost = netCost(net(...floors), [card])
    const byId = Object.fromEntries(cost.items.map((i) => [i.contentId, i.amount]))
    expect(byId).toEqual({ g: 100, a: 200, b: 200, c: 300, d: 300, e: 300 })
    expect(cost.total).toBe(3000 + 100 + 400 + 900)
  })

  it('excludes cards without a parsable price and counts them', () => {
    const cheap = ice('50 ed', 'A')
    const odd = ice('', 'B')
    const floors = chain(3)
    floors[0].contents.push({ id: 'a', type: 'blackIce', cardId: cheap.id }, { id: 'b', type: 'blackIce', cardId: odd.id })
    floors[1].contents.push({ id: 'c', type: 'demon', cardId: 'missing-card' })
    const cost = netCost(net(...floors), [cheap, odd])
    expect(cost.unpriced).toBe(2)
    expect(cost.total).toBe(3000 + 50)
    expect(cost.items.find((i) => i.contentId === 'b')?.amount).toBeNull()
  })
})
