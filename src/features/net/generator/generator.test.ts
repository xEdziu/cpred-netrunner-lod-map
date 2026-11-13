import { describe, expect, it } from 'vitest'
import { DIFFICULTIES } from '@/model'
import type { NetArchitecture } from '@/model'
import { BOOK_CARDS } from '../../cyberdeck/seedCards'
import { bottomFloorId, buildTree, floorLabels, floorNumber, layoutTree } from '../netTree'
import { netHints } from '../netHints'
import { fillFloors, MAX_REROLLS, rollFloorContent } from './fill'
import { generateArchitecture } from './generate'
import { createDice, hashSeed, randomSeed } from './rng'
import { maxBranchesFor, rollShape } from './shape'
import {
  allTableRows,
  CONTENT_ROW_COUNT,
  contentResult,
  ICE_CARD_IDS,
  itemsKey,
  LOBBY_ROW_COUNT,
  lobbyResult,
} from './tables'

describe('rng', () => {
  it('is deterministic per seed and differs between seeds', () => {
    const a = createDice('abc')
    const b = createDice('abc')
    const c = createDice('abd')
    const seqA = Array.from({ length: 20 }, () => a.d(10))
    expect(Array.from({ length: 20 }, () => b.d(10))).toEqual(seqA)
    expect(Array.from({ length: 20 }, () => c.d(10))).not.toEqual(seqA)
    expect(hashSeed('x')).toBe(hashSeed('x'))
  })

  it('rolls stay in range and cover it', () => {
    const dice = createDice('range')
    const sums = new Set<number>()
    const tens = new Set<number>()
    for (let i = 0; i < 20000; i++) {
      const s = dice.roll(3, 6)
      const t = dice.d(10)
      expect(s).toBeGreaterThanOrEqual(3)
      expect(s).toBeLessThanOrEqual(18)
      expect(t).toBeGreaterThanOrEqual(1)
      expect(t).toBeLessThanOrEqual(10)
      sums.add(s)
      tens.add(t)
    }
    expect(sums.size).toBe(16)
    expect(tens.size).toBe(10)
  })

  it('3k6 averages about 10.5', () => {
    const dice = createDice('mean')
    let total = 0
    for (let i = 0; i < 20000; i++) total += dice.roll(3, 6)
    expect(total / 20000).toBeGreaterThan(10.3)
    expect(total / 20000).toBeLessThan(10.7)
  })

  it('random seeds are 8 base-36 characters', () => {
    expect(randomSeed()).toMatch(/^[0-9a-z]{8}$/)
  })
})

describe('tables', () => {
  it('has 16 content rows (3..18) x 4 columns and 6 lobby rows', () => {
    expect(CONTENT_ROW_COUNT).toBe(16)
    expect(LOBBY_ROW_COUNT).toBe(6)
    expect(allTableRows().filter((r) => r.table === 'content')).toHaveLength(64)
    for (let total = 3; total <= 18; total++) {
      for (const d of DIFFICULTIES) expect(contentResult(d, total).items.length).toBeGreaterThan(0)
    }
    for (let roll = 1; roll <= 6; roll++) expect(lobbyResult(roll).items.length).toBeGreaterThan(0)
  })

  it('every Black ICE id exists in the book seed as blackIce', () => {
    for (const [name, id] of Object.entries(ICE_CARD_IDS)) {
      const card = BOOK_CARDS.find((c) => c.id === id)
      expect(card?.type).toBe('blackIce')
      expect(card?.name).toBe(name)
    }
  })

  it('spot checks against the book', () => {
    expect(contentResult('standard', 3).items).toHaveLength(2)
    expect(contentResult('standard', 4).label).toBe('Piekielny ogar, Zabójca')
    expect(contentResult('advanced', 17).items).toHaveLength(3)
    expect(contentResult('basic', 11).items).toEqual([{ kind: 'controlNode', dv: 6 }])
    expect(contentResult('uncommon', 12).items).toEqual([{ kind: 'password', dv: 10 }])
    expect(lobbyResult(1).items).toEqual([{ kind: 'file', dv: 6 }])
    expect(lobbyResult(3).items).toEqual([{ kind: 'password', dv: 8 }])
    expect(contentResult('standard', 9).key).toBe(contentResult('standard', 12).key)
    expect(contentResult('standard', 3).key).not.toBe(contentResult('basic', 3).key)
  })
})

describe('shape', () => {
  /** Checks the structural rules on the shape of 500 seeds. */
  it('keeps the rules for many seeds', () => {
    for (let i = 0; i < 500; i++) {
      const shape = rollShape(createDice(`shape-${i}`))
      const { floors } = shape
      expect(floors.length).toBeGreaterThanOrEqual(3)
      expect(floors.length).toBeLessThanOrEqual(18)
      const children = new Map<number, number>()
      floors.forEach((f, idx) => {
        if (f.parent !== null) {
          expect(f.parent).toBeLessThan(idx)
          expect(f.depth).toBe(floors[f.parent].depth + 1)
          children.set(f.parent, (children.get(f.parent) ?? 0) + 1)
        } else {
          expect(idx).toBe(0)
        }
      })
      for (const [parent, count] of children) {
        if (count > 1) expect(floors[parent].depth).toBeGreaterThanOrEqual(2)
      }
      const extra = [...children.values()].reduce((s, c) => s + c - 1, 0)
      expect(extra).toBe(shape.branches)
      const leaves = floors.filter((_, idx) => !children.has(idx))
      const max = Math.max(...leaves.map((f) => f.depth))
      expect(leaves.filter((f) => f.depth === max)).toHaveLength(1)
    }
  })

  it('honours overrides and a unique bottom for every feasible combination', () => {
    for (let n = 3; n <= 18; n++) {
      for (let b = 0; b <= maxBranchesFor(n); b++) {
        for (let k = 0; k < 6; k++) {
          const shape = rollShape(createDice(`o-${n}-${b}-${k}`), { floors: n, branches: b })
          expect(shape.floors).toHaveLength(n)
          expect(shape.branches).toBe(b)
          const parents = new Set(shape.floors.map((f) => f.parent))
          const leaves = shape.floors.filter((_, idx) => !parents.has(idx))
          const max = Math.max(...leaves.map((f) => f.depth))
          expect(leaves.filter((f) => f.depth === max)).toHaveLength(1)
        }
      }
    }
  })

  it('drops branches that do not fit and logs it', () => {
    const shape = rollShape(createDice('tiny'), { floors: 5, branches: 3 })
    expect(shape.floors).toHaveLength(5)
    expect(shape.branches).toBe(0)
    expect(shape.log.join('\n')).toMatch(/nie ma miejsca/)
    const some = rollShape(createDice('tiny'), { floors: 8, branches: 9 })
    expect(some.branches).toBe(3)
    expect(some.log.join('\n')).toMatch(/najwyżej 3/)
  })

  it('logs the rolls in Polish', () => {
    const log = rollShape(createDice('log')).log
    expect(log[0]).toMatch(/^3k6 = \d+ → \d+ pięter$/)
    expect(log[1]).toMatch(/^1k10 = \d+ → /)
  })
})

describe('fill', () => {
  const slots = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `f${i}`, depth: i, label: String(i + 1) }))

  it('uses the lobby table on floors 1-2 and the difficulty column below', () => {
    for (let i = 0; i < 100; i++) {
      const dice = createDice(`lobby-${i}`)
      const { log } = fillFloors(dice, slots(6), 'standard')
      expect(log[0]).toMatch(/^Piętro 1: 1k6 = /)
      expect(log[1]).toMatch(/^Piętro 2: 1k6 = /)
      expect(log[2]).toMatch(/^Piętro 3: 3k6 = /)
    }
  })

  it('never repeats passwords or Black ICE results, files and nodes may repeat', () => {
    for (let i = 0; i < 300; i++) {
      const { results } = fillFloors(createDice(`dup-${i}`), slots(18), 'standard')
      const seen = new Set<string>()
      for (const r of results.values()) {
        const unique = r.items.some((it) => it.kind === 'password' || it.kind === 'ice')
        if (unique) {
          expect(seen.has(r.key)).toBe(false)
          seen.add(r.key)
        }
      }
    }
  })

  it('logs a repeat and re-rolls', () => {
    let found = false
    for (let i = 0; i < 200 && !found; i++) {
      const { log } = fillFloors(createDice(`rr-${i}`), slots(18), 'basic')
      found = log.some((l) => l.includes('(powtórka, przerzut)'))
    }
    expect(found).toBe(true)
  })

  it('accepts a repeat after the re-roll cap', () => {
    const stuck = { ...createDice('cap'), roll: () => 9 }
    const taken = new Set<string>([contentResult('basic', 9).key])
    const rolled = rollFloorContent(stuck, 5, 'basic', taken, '6')
    expect(rolled.log).toMatch(/limit przerzutów/)
    expect((rolled.log.match(/powtórka/g) ?? []).length).toBe(MAX_REROLLS + 1)
  })

  it('fills in tree order, top-down', () => {
    const order: number[] = []
    const result = fillFloors(
      createDice('order'),
      [
        { id: 'a', depth: 0, label: '1' },
        { id: 'c', depth: 2, label: '3' },
        { id: 'b', depth: 1, label: '2' },
      ],
      'basic',
    )
    result.log.forEach((l) => order.push(Number(/^Piętro (\d)/.exec(l)?.[1])))
    expect(order).toEqual([1, 2, 3])
  })
})

/** Shape + contents with the generated ids replaced by labels. */
function summary(net: NetArchitecture): string[] {
  const labels = floorLabels(net)
  return net.floors.map(
    (f) =>
      `${labels.get(f.id)}:${f.contents
        .map((c) => (c.type === 'blackIce' ? c.cardId : c.type === 'demon' || c.type === 'note' ? c.type : `${c.type}${c.dv}`))
        .join(',')}`,
  )
}

describe('generateArchitecture', () => {
  it('is deterministic for the same seed and options', () => {
    for (const difficulty of DIFFICULTIES) {
      const a = generateArchitecture({ seed: 'repeat', difficulty })
      const b = generateArchitecture({ seed: 'repeat', difficulty })
      expect(summary(a.net)).toEqual(summary(b.net))
      expect(a.log).toEqual(b.log)
      expect(a.cardIds).toEqual(b.cardIds)
    }
    const other = generateArchitecture({ seed: 'repeat2', difficulty: 'standard' })
    expect(summary(other.net)).not.toEqual(summary(generateArchitecture({ seed: 'repeat', difficulty: 'standard' }).net))
  })

  it('builds a valid architecture: unique ids, lobby on top, one bottom, book cards only', () => {
    for (let i = 0; i < 200; i++) {
      const difficulty = DIFFICULTIES[i % 4]
      const result = generateArchitecture({ seed: `gen-${i}`, difficulty })
      const { net } = result
      expect(net.difficulty).toBe(difficulty)
      expect(new Set(net.floors.map((f) => f.id)).size).toBe(net.floors.length)
      const tree = buildTree(net)
      expect(tree.roots).toHaveLength(1)
      expect(bottomFloorId(tree)).not.toBeNull()
      for (const f of net.floors) {
        expect(f.contents.length).toBeGreaterThan(0)
        for (const c of f.contents) if (c.type === 'blackIce') expect(result.cardIds).toContain(c.cardId)
        if (floorNumber(tree, f.id) <= 2) {
          // lobby rows only
          expect(f.contents.length).toBe(1)
        }
      }
      // no „branch in the lobby” / „longest tie” warnings
      expect(netHints(net).filter((h) => h.id.startsWith('lobby-branch') || h.id.startsWith('longest-tie'))).toEqual([])
      expect(layoutTree(net).nodes).toHaveLength(net.floors.length)
    }
  })

  it('logs every floor and respects overrides', () => {
    const result = generateArchitecture({ seed: 'ov', difficulty: 'uncommon', floors: 12, branches: 2 })
    expect(result.net.floors).toHaveLength(12)
    expect(result.log.filter((l) => l.startsWith('Piętro '))).toHaveLength(12)
    expect(result.log[0]).toBe('Liczba pięter: 12 (ustawiona ręcznie)')
    expect(itemsKey([{ kind: 'password', dv: 8 }])).toBe('password:8')
  })
})
