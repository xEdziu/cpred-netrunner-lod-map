import { describe, expect, it } from 'vitest'
import type { Difficulty, Floor, FloorContent, NetArchitecture } from '@/model'
import { maxDemons, netHints } from './netHints'

const filler: FloorContent = { id: 'fill', type: 'note', text: 'x' }
const floor = (id: string, parentId: string | null, contents: FloorContent[] = [filler]): Floor => ({ id, parentId, contents })
const net = (floors: Floor[], difficulty: Difficulty = 'standard'): NetArchitecture => ({ difficulty, floors })
const chain = (n: number, contents?: (i: number) => FloorContent[]): Floor[] =>
  Array.from({ length: n }, (_, i) => floor(`f${i + 1}`, i === 0 ? null : `f${i}`, contents ? contents(i) : undefined))
const keys = (n: NetArchitecture) => netHints(n, []).map((h) => h.id.split(':')[0])

describe('floor count', () => {
  it('warns below 3 and above 18, never inside', () => {
    expect(keys(net(chain(2)))).toContain('few-floors')
    expect(keys(net(chain(3)))).not.toContain('few-floors')
    expect(keys(net(chain(18)))).not.toContain('many-floors')
    expect(keys(net(chain(19)))).toContain('many-floors')
  })
  it('has no hints for an empty architecture', () => {
    expect(netHints(net([]), [])).toEqual([])
  })
})

describe('branches', () => {
  it('flags a branch starting in the lobby', () => {
    const n = net([floor('r', null), floor('a', 'r'), floor('b', 'r'), floor('c', 'a')])
    const hint = netHints(n, []).find((h) => h.id.startsWith('lobby-branch'))
    expect(hint).toMatchObject({ severity: 'warning', floorId: 'r' })
    const second = net([floor('r', null), floor('a', 'r'), floor('b', 'a'), floor('c', 'a'), floor('d', 'b')])
    expect(keys(second)).toContain('lobby-branch') // floor 2 is still the lobby
    const third = net([floor('r', null), floor('a', 'r'), floor('b', 'a'), floor('c', 'b'), floor('d', 'b'), floor('e', 'c')])
    expect(keys(third)).not.toContain('lobby-branch')
  })

  it('warns when the longest branch is tied', () => {
    const tie = net([...chain(3), floor('x', 'f3'), floor('y', 'f3')])
    expect(keys(tie)).toContain('longest-tie')
    const unique = net([...chain(3), floor('x', 'f3'), floor('y', 'x'), floor('z', 'f3')])
    expect(keys(unique)).not.toContain('longest-tie')
    expect(keys(net(chain(1)))).not.toContain('longest-tie')
  })
})

describe('demons', () => {
  const demon = (id: string): FloorContent => ({ id, type: 'demon', cardId: 'c' })
  it('allows one per 6 floors, at least one', () => {
    expect([maxDemons(3), maxDemons(6), maxDemons(11), maxDemons(12), maxDemons(18)]).toEqual([1, 1, 1, 2, 3])
    const ok = net(chain(6, (i) => (i === 1 ? [demon('d1')] : [filler])))
    expect(keys(ok)).not.toContain('too-many-demons')
    const bad = net(chain(11, (i) => (i === 1 || i === 4 ? [demon(`d${i}`)] : [filler])))
    expect(keys(bad)).toContain('too-many-demons')
    const twelve = net(chain(12, (i) => (i === 1 || i === 4 ? [demon(`d${i}`)] : [filler])))
    expect(keys(twelve)).not.toContain('too-many-demons')
  })
  it('flags two demons on one floor', () => {
    const n = net(chain(12, (i) => (i === 2 ? [demon('a'), demon('b')] : [filler])))
    expect(netHints(n, []).find((h) => h.id.startsWith('demons-on-floor'))).toMatchObject({ floorId: 'f3' })
  })
})

describe('DV and empty floors', () => {
  const pw = (dv: number): FloorContent => ({ id: `p${dv}`, type: 'password', dv })
  it('is quiet for the difficulty DV and one tier up (boss), informs otherwise', () => {
    const at = (dv: number, difficulty: Difficulty = 'standard') => net(chain(3, (i) => (i === 2 ? [pw(dv)] : [filler])), difficulty)
    expect(keys(at(8))).not.toContain('dv-p8')
    expect(keys(at(10))).not.toContain('dv-p10')
    expect(netHints(at(12), []).find((h) => h.id.startsWith('dv-'))).toMatchObject({ severity: 'info', floorId: 'f3' })
    expect(keys(at(6))).toContain('dv-p6')
    expect(keys(at(12, 'advanced'))).not.toContain('dv-p12')
  })
  it('accepts the Lobby table DVs (6 and 8) on floors 1–2 at any difficulty', () => {
    const lobby = (dv: number) => net(chain(3, (i) => (i === 0 ? [pw(dv)] : [filler])), 'advanced')
    expect(keys(lobby(6))).not.toContain('dv-p6')
    expect(keys(lobby(8))).not.toContain('dv-p8')
    expect(keys(lobby(10))).toContain('dv-p10')
  })
  it('informs about empty floors', () => {
    const n = net(chain(3, (i) => (i === 1 ? [] : [filler])))
    expect(netHints(n, []).filter((h) => h.id.startsWith('empty'))).toEqual([
      expect.objectContaining({ severity: 'info', floorId: 'f2' }),
    ])
  })
})

describe('control nodes without devices', () => {
  const node = (id: string): FloorContent => ({ id, type: 'controlNode', dv: 8, name: '' })
  const n = net(chain(3, (i) => (i === 1 ? [node('a'), node('b')] : [filler])))

  it('stays silent unless the map devices are passed in', () => {
    expect(keys(n)).not.toContain('node-unlinked-a')
  })

  it('flags (as info) the nodes that no device points at', () => {
    const hints = netHints(n, [], new Set(['a'])).filter((h) => h.id.startsWith('node-unlinked'))
    expect(hints).toEqual([
      expect.objectContaining({ severity: 'info', floorId: 'f2', message: 'Węzeł kontrolny bez urządzeń (piętro 2).' }),
    ])
    expect(netHints(n, [], new Set(['a', 'b'])).some((h) => h.id.startsWith('node-unlinked'))).toBe(false)
  })
})
