import type { Card, FloorContentType, NetArchitecture } from '@/model'

/**
 * Informative price of a NET architecture, after the core rulebook (PL): every floor costs by the
 * size band of the architecture, Hasło / Plik / Węzeł kontrolny by their DV, Black ICE / Demon by
 * the price printed on their card (identical LOD on one floor cost ×2 / ×3 each).
 */

/** Price of one floor for an architecture of `floorCount` floors. */
export function floorPrice(floorCount: number): number {
  if (floorCount >= 13) return 10_000
  if (floorCount >= 7) return 5_000
  return 1_000
}

/** Price by DV: 6 → 500, 8 → 1000, 10 → 5000, 12 → 10 000; other values take the nearest lower. */
export function dvPrice(dv: number): number {
  if (dv >= 12) return 10_000
  if (dv >= 10) return 5_000
  if (dv >= 8) return 1_000
  return 500
}

/** "10 000 eb" → 10000; null when the text holds no number. */
export function parsePrice(text: string): number | null {
  const match = /\d[\d\s00a0]*/.exec(text)
  if (!match) return null
  const digits = match[0].replace(/\D/g, '')
  return digits === '' ? null : Number(digits)
}

export interface CostItem {
  floorId: string
  contentId: string
  type: FloorContentType
  /** null = the price could not be determined (card without a parsable price); excluded from the total. */
  amount: number | null
  /** 2 or 3 for identical LOD sharing a floor, else 1. */
  multiplier: number
}

export interface NetCost {
  total: number
  floorCount: number
  perFloor: number
  floorsSubtotal: number
  items: CostItem[]
  /** Black ICE / Demons whose price is unknown. */
  unpriced: number
}

export function netCost(net: NetArchitecture, cards: readonly Card[]): NetCost {
  const cardById = new Map(cards.map((c) => [c.id, c]))
  const floorCount = net.floors.length
  const perFloor = floorCount === 0 ? 0 : floorPrice(floorCount)
  const floorsSubtotal = perFloor * floorCount
  const items: CostItem[] = []
  let unpriced = 0
  let total = floorsSubtotal
  for (const floor of net.floors) {
    const iceCount = new Map<string, number>()
    for (const c of floor.contents) {
      if (c.type === 'blackIce') iceCount.set(c.cardId, (iceCount.get(c.cardId) ?? 0) + 1)
    }
    for (const c of floor.contents) {
      if (c.type === 'note') continue
      let amount: number | null
      let multiplier = 1
      if (c.type === 'blackIce' || c.type === 'demon') {
        const base = parsePrice(cardById.get(c.cardId)?.price ?? '')
        multiplier = c.type === 'blackIce' ? Math.max(1, iceCount.get(c.cardId) ?? 1) : 1
        amount = base === null ? null : base * multiplier
        if (amount === null) unpriced++
      } else {
        amount = dvPrice(c.dv)
      }
      if (amount !== null) total += amount
      items.push({ floorId: floor.id, contentId: c.id, type: c.type, amount, multiplier })
    }
  }
  return { total, floorCount, perFloor, floorsSubtotal, items, unpriced }
}

/** "12 500 eb" (non-breaking spaces between the groups of three digits). */
export function formatEb(amount: number): string {
  const digits = String(Math.round(amount))
  const nbsp = String.fromCharCode(160)
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, nbsp)
  return grouped + nbsp + 'eb'
}
