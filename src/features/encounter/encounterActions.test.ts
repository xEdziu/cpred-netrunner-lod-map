import { beforeEach, describe, expect, it } from 'vitest'
import { createCard, createProject, createToken, projectSchema } from '@/model'
import type { Project } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { addElement, deleteElements } from '../map/mapActions'
import {
  addAllTokensToEncounter,
  addNetContentToEncounter,
  addTokensToEncounter,
  clearEncounter,
  damage,
  heal,
  moveEntry,
  nextTurnAction,
  prevTurnAction,
  removeEntry,
  removeTokensFromEncounter,
  resetEncounter,
  rollAll,
  rollAllMissing,
  rollFor,
  rollForTokens,
  setActiveEntry,
  setHp,
  setInitiative,
} from './encounterActions'

const steps = () => useProjectStore.temporal.getState().pastStates.length
const project = (): Project => useProjectStore.getState().project!
const enc = () => project().scenes[0].encounter
const valid = () => expect(projectSchema.safeParse(project()).success).toBe(true)
const tokenOf = (id: string) => {
  const el = project().scenes[0].map.layers[0].elements.find((e) => e.id === id)
  if (!el || el.type !== 'token') throw new Error('no token')
  return el
}
const idOf = (tokenId: string) => {
  const entry = enc().entries.find((e) => e.ref.kind === 'token' && e.ref.tokenId === tokenId)
  if (!entry) throw new Error('no entry')
  return entry.id
}
const initOf = (tokenId: string) => enc().entries.find((e) => e.id === idOf(tokenId))?.initiative
const fixed = (v: number) => () => v

beforeEach(() => {
  const p = createProject('Test')
  const scene = p.scenes[0]
  scene.map.layers[0].id = 'L1'
  scene.map.layers[0].elements = [
    createToken('player', { id: 'a', label: 'A', reflexes: 8 }),
    createToken('enemy', { id: 'b', label: 'B', reflexes: 5 }),
    createToken('enemy', { id: 'c', label: 'C' }),
  ]
  scene.net.floors = [{ id: 'f1', parentId: null, contents: [{ id: 'c1', type: 'blackIce', cardId: 'k1' }] }]
  p.cards = [{ ...createCard('blackIce', 'Hellhound'), id: 'k1' }]
  useProjectStore.setState({ project: p, status: 'ready' })
  useProjectStore.temporal.getState().clear()
})

describe('adding and removing', () => {
  it('adds tokens in one undo step, skips those already in', () => {
    expect(addTokensToEncounter(['a', 'b', 'nope'])).toBe(2)
    expect(steps()).toBe(1)
    expect(addTokensToEncounter(['a'])).toBe(0)
    expect(steps()).toBe(1)
    expect(enc().entries).toHaveLength(2)
    valid()
    useProjectStore.temporal.getState().undo()
    expect(enc().entries).toHaveLength(0)
  })

  it('rolls on add only for tokens with REF', () => {
    addTokensToEncounter(['a', 'c'], { roll: true, rng: fixed(0) })
    expect(initOf('a')).toBe(9)
    expect(initOf('c')).toBe(0)
  })

  it('adds all tokens and removes entries handing the turn on', () => {
    expect(addAllTokensToEncounter()).toBe(3)
    setInitiative(idOf('a'), 10)
    setInitiative(idOf('b'), 8)
    setInitiative(idOf('c'), 6)
    setActiveEntry(idOf('b'))
    const before = steps()
    expect(removeEntry(idOf('b'))).toBe(true)
    expect(steps()).toBe(before + 1)
    expect(enc().activeEntryId).toBe(idOf('c'))
    expect(removeEntry('nope')).toBe(false)
    valid()
  })

  it('removes entries by token id', () => {
    addAllTokensToEncounter()
    expect(removeTokensFromEncounter(['a', 'c'])).toBe(true)
    expect(enc().entries).toHaveLength(1)
    expect(removeTokensFromEncounter(['a'])).toBe(false)
  })

  it('deleting a token from the map drops its entry', () => {
    addAllTokensToEncounter()
    deleteElements(['a'])
    expect(enc().entries).toHaveLength(2)
    valid()
  })

  it('adds NET content on top with REZ and refuses duplicates', () => {
    addAllTokensToEncounter()
    setInitiative(idOf('a'), 12)
    expect(addNetContentToEncounter('f1', 'c1', { current: 12, max: 12 })).toBe(true)
    expect(enc().entries[0]).toMatchObject({ ref: { kind: 'netContent', contentId: 'c1' }, initiative: 13, rez: { current: 12, max: 12 } })
    expect(addNetContentToEncounter('f1', 'c1', { current: 12, max: 12 })).toBe(false)
    expect(addNetContentToEncounter('f1', 'nope', { current: 1, max: 1 })).toBe(false)
    valid()
  })

  it('clears and resets', () => {
    addAllTokensToEncounter()
    setInitiative(idOf('a'), 9)
    nextTurnAction()
    expect(enc().activeEntryId).not.toBeNull()
    expect(resetEncounter()).toBe(true)
    expect(enc()).toMatchObject({ round: 1, activeEntryId: null })
    expect(enc().entries).toHaveLength(3)
    expect(resetEncounter()).toBe(false)
    const before = steps()
    expect(clearEncounter()).toBe(true)
    expect(steps()).toBe(before + 1)
    expect(enc().entries).toHaveLength(0)
    valid()
  })
})

describe('initiative', () => {
  it('keeps entries sorted and manual order on ties', () => {
    addAllTokensToEncounter()
    setInitiative(idOf('c'), 5)
    setInitiative(idOf('a'), 5)
    expect(enc().entries.map((e) => e.initiative)).toEqual([5, 5, 0])
    expect(setInitiative(idOf('a'), 5)).toBe(false)
    expect(setInitiative(idOf('a'), Number.NaN)).toBe(false)
    valid()
  })

  it('rollFor rolls tokens with REF and reports the rest as skipped, in one step', () => {
    addAllTokensToEncounter()
    const before = steps()
    const report = rollFor([idOf('a'), idOf('c')], fixed(0.5))
    expect(report).toEqual({ rolled: 1, skipped: 1 })
    expect(steps()).toBe(before + 1)
    expect(enc().entries[0].initiative).toBe(14)
    expect(initOf('c')).toBe(0)
    valid()
  })

  it('rollAllMissing only touches entries without initiative; rollAll touches all with REF', () => {
    addAllTokensToEncounter()
    setInitiative(idOf('a'), 3)
    expect(rollAllMissing(fixed(0))).toEqual({ rolled: 1, skipped: 1 }) // b rolled, c has no REF
    expect(initOf('a')).toBe(3)
    expect(initOf('b')).toBe(6)
    expect(rollAll(fixed(0.99)).rolled).toBe(2)
    expect(initOf('a')).toBe(18)
  })

  it('rollForTokens adds missing entries and rolls in a single undo step', () => {
    const report = rollForTokens(['a', 'b'], fixed(0))
    expect(report.rolled).toBe(2)
    expect(steps()).toBe(1)
    expect(enc().entries.map((e) => e.initiative)).toEqual([9, 6])
    valid()
  })

  it('moveEntry swaps order and takes over the neighbour initiative', () => {
    addAllTokensToEncounter()
    setInitiative(idOf('a'), 9)
    setInitiative(idOf('b'), 5)
    setInitiative(idOf('c'), 2)
    expect(moveEntry(idOf('c'), 'up')).toBe(true)
    expect(enc().entries.map((e) => e.ref.kind === 'token' && e.ref.tokenId)).toEqual(['a', 'c', 'b'])
    expect(enc().entries[1].initiative).toBe(5)
    expect(moveEntry(idOf('a'), 'up')).toBe(false)
    expect(moveEntry(idOf('b'), 'down')).toBe(false)
    valid()
  })
})

describe('turns', () => {
  it('next / prev walk the order and the round', () => {
    expect(nextTurnAction()).toBe(false) // empty
    addAllTokensToEncounter()
    setInitiative(idOf('a'), 9)
    setInitiative(idOf('b'), 5)
    setInitiative(idOf('c'), 2)
    nextTurnAction()
    expect(enc().activeEntryId).toBe(idOf('a'))
    nextTurnAction()
    nextTurnAction()
    nextTurnAction()
    expect(enc()).toMatchObject({ round: 2, activeEntryId: idOf('a') })
    prevTurnAction()
    expect(enc()).toMatchObject({ round: 1, activeEntryId: idOf('c') })
    valid()
  })

  it('setActiveEntry refuses unknown entries', () => {
    addAllTokensToEncounter()
    expect(setActiveEntry('nope')).toBe(false)
    expect(setActiveEntry(idOf('a'))).toBe(true)
    expect(setActiveEntry(null)).toBe(true)
  })
})

describe('hp', () => {
  it('damages and heals the token (by token or entry id), clamped, one step each', () => {
    addAllTokensToEncounter()
    const before = steps()
    expect(damage('a', 4)).toBe(true)
    expect(steps()).toBe(before + 1)
    expect(tokenOf('a').hp.current).toBe(6)
    expect(damage(idOf('a'), 99)).toBe(true)
    expect(tokenOf('a').hp.current).toBe(0)
    expect(damage('a', 1)).toBe(false)
    expect(heal('a', 3)).toBe(true)
    expect(heal('a', 99)).toBe(true)
    expect(tokenOf('a').hp.current).toBe(10)
    expect(heal('a', 1)).toBe(false)
    expect(damage('a', 0)).toBe(false)
    expect(damage('a', -2)).toBe(false)
    expect(setHp('a', 7)).toBe(true)
    expect(tokenOf('a').hp.current).toBe(7)
    expect(setHp('a', 70)).toBe(true)
    expect(tokenOf('a').hp.current).toBe(10)
    valid()
  })

  it('works without an encounter entry and fails for unknown ids', () => {
    expect(damage('b', 2)).toBe(true)
    expect(tokenOf('b').hp.current).toBe(8)
    expect(damage('nope', 2)).toBe(false)
  })

  it('tracks REZ on NET entries', () => {
    addNetContentToEncounter('f1', 'c1', { current: 12, max: 12 })
    const id = enc().entries[0].id
    expect(damage(id, 5)).toBe(true)
    expect(enc().entries[0].rez).toEqual({ current: 7, max: 12 })
    expect(heal(id, 100)).toBe(true)
    expect(enc().entries[0].rez).toEqual({ current: 12, max: 12 })
    valid()
  })

  it('undo restores HP in one step', () => {
    damage('a', 4)
    useProjectStore.temporal.getState().undo()
    expect(tokenOf('a').hp.current).toBe(10)
  })
})

describe('integrity with other map edits', () => {
  it('a token added to the map later can join the encounter', () => {
    addElement(project().scenes[0].id, 'L1', createToken('enemy', { id: 'late', label: 'Late' }))
    expect(addTokensToEncounter(['late'])).toBe(1)
    valid()
  })
})
