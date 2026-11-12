import { describe, expect, it } from 'vitest'
import { createCard, createProject, createToken, newId } from '@/model'
import type { EncounterEntry, Project } from '@/model'
import {
  applyDamage,
  applyHealing,
  buildRows,
  clampHp,
  nextTurn,
  parseAmount,
  playerEncounterView,
  prevTurn,
  rollInitiative,
  sortEntries,
  topInitiative,
  woundState,
} from './encounter'

const entry = (id: string, initiative: number, tokenId = id): EncounterEntry => ({
  id,
  ref: { kind: 'token', tokenId },
  initiative,
  rez: null,
})

describe('woundState', () => {
  it('is seriously wounded strictly below half of max (rounded up)', () => {
    expect(woundState({ current: 5, max: 10 })).toBe('healthy') // exactly half
    expect(woundState({ current: 4, max: 10 })).toBe('seriouslyWounded')
    expect(woundState({ current: 5, max: 9 })).toBe('healthy') // ceil(4.5) = 5
    expect(woundState({ current: 4, max: 9 })).toBe('seriouslyWounded')
    expect(woundState({ current: 1, max: 1 })).toBe('healthy')
    expect(woundState({ current: 10, max: 10 })).toBe('healthy')
  })
  it('is mortally wounded below 1 HP (also negative)', () => {
    expect(woundState({ current: 0, max: 10 })).toBe('mortallyWounded')
    expect(woundState({ current: -3, max: 10 })).toBe('mortallyWounded')
    expect(woundState({ current: 0, max: 1 })).toBe('mortallyWounded')
  })
})

describe('hp helpers', () => {
  it('clamps to 0..max', () => {
    expect(clampHp(-4, 10)).toBe(0)
    expect(clampHp(14, 10)).toBe(10)
    expect(clampHp(3.6, 10)).toBe(4)
    expect(applyDamage({ current: 3, max: 10 }, 5)).toBe(0)
    expect(applyHealing({ current: 8, max: 10 }, 5)).toBe(10)
  })
  it('parses damage amounts', () => {
    expect(parseAmount(' 12 ')).toBe(12)
    expect(parseAmount('0')).toBeNull()
    expect(parseAmount('-3')).toBeNull()
    expect(parseAmount('2.5')).toBeNull()
    expect(parseAmount('')).toBeNull()
  })
})

describe('rollInitiative', () => {
  it('is REF + 1d10 without explosion', () => {
    expect(rollInitiative(7, () => 0)).toBe(8)
    expect(rollInitiative(7, () => 0.999)).toBe(17)
    expect(rollInitiative(0, () => 0.5)).toBe(6)
  })
})

describe('order', () => {
  it('sorts by initiative descending and keeps array order on ties', () => {
    const sorted = sortEntries([entry('a', 5), entry('b', 9), entry('c', 5), entry('d', 9)])
    expect(sorted.map((e) => e.id)).toEqual(['b', 'd', 'a', 'c'])
  })
  it('puts ICE on top: current maximum + 1', () => {
    expect(topInitiative([entry('a', 5), entry('b', 12)])).toBe(13)
    expect(topInitiative([])).toBe(1)
  })
  it('advances the turn and the round with wrap-around', () => {
    const entries = [entry('a', 9), entry('b', 5), entry('c', 1)]
    expect(nextTurn({ round: 1, activeEntryId: null, entries })).toEqual({ round: 1, activeEntryId: 'a' })
    expect(nextTurn({ round: 1, activeEntryId: 'a', entries })).toEqual({ round: 1, activeEntryId: 'b' })
    expect(nextTurn({ round: 1, activeEntryId: 'c', entries })).toEqual({ round: 2, activeEntryId: 'a' })
    expect(nextTurn({ round: 3, activeEntryId: 'gone', entries })).toEqual({ round: 3, activeEntryId: 'a' })
    expect(nextTurn({ round: 4, activeEntryId: null, entries: [] })).toEqual({ round: 4, activeEntryId: null })
  })
  it('goes back, never below round 1', () => {
    const entries = [entry('a', 9), entry('b', 5)]
    expect(prevTurn({ round: 1, activeEntryId: 'b', entries })).toEqual({ round: 1, activeEntryId: 'a' })
    expect(prevTurn({ round: 2, activeEntryId: 'a', entries })).toEqual({ round: 1, activeEntryId: 'b' })
    expect(prevTurn({ round: 1, activeEntryId: 'a', entries })).toEqual({ round: 1, activeEntryId: 'a' })
    expect(prevTurn({ round: 2, activeEntryId: null, entries })).toEqual({ round: 2, activeEntryId: null })
  })
  it('handles entries that are not sorted in the array', () => {
    const entries = [entry('low', 1), entry('high', 20)]
    expect(nextTurn({ round: 1, activeEntryId: null, entries }).activeEntryId).toBe('high')
  })
})

function sceneProject(): Project {
  const p = createProject('T')
  const scene = p.scenes[0]
  const layer = scene.map.layers[0]
  layer.elements = [
    createToken('player', { id: 'p1', label: 'Vex', hp: { current: 3, max: 10 } }),
    createToken('enemy', { id: 'e1', label: 'Cieć 1' }),
    createToken('enemy', { id: 'e2', label: 'Cieć 2', showHpToPlayers: true, hp: { current: 2, max: 10 } }),
    createToken('enemy', { id: 'e3', label: 'Ukryty', hiddenFromPlayers: true }),
  ]
  scene.net.floors = [{ id: 'f1', parentId: null, contents: [{ id: 'c1', type: 'blackIce', cardId: 'card1' }] }]
  p.cards = [{ ...createCard('blackIce', 'Hellhound'), id: 'card1' }]
  scene.encounter = {
    round: 2,
    activeEntryId: 'x2',
    entries: [
      entry('x1', 10, 'p1'),
      entry('x2', 14, 'e1'),
      entry('x3', 7, 'e2'),
      entry('x4', 5, 'e3'),
      { id: 'x5', ref: { kind: 'netContent', floorId: 'f1', contentId: 'c1' }, initiative: 20, rez: { current: 9, max: 12 } },
    ],
  }
  return p
}

describe('buildRows', () => {
  it('lists rows in turn order with wound state, REZ and ICE name', () => {
    const p = sceneProject()
    const rows = buildRows(p, p.scenes[0])
    expect(rows.map((r) => r.entry.id)).toEqual(['x5', 'x2', 'x1', 'x3', 'x4'])
    expect(rows[0]).toMatchObject({ kind: 'netContent', label: 'Hellhound', hp: { current: 9, max: 12 }, wound: 'healthy' })
    expect(rows[1].active).toBe(true)
    expect(rows[2]).toMatchObject({ label: 'Vex', wound: 'seriouslyWounded' })
  })
  it('falls back to Czarny LOD when the card is missing', () => {
    const p = sceneProject()
    p.cards = []
    expect(buildRows(p, p.scenes[0])[0].label).toBe('Czarny LOD')
  })
})

describe('playerEncounterView', () => {
  it('shows order, side and active flag; HP only for players and flagged tokens; drops hidden tokens and ICE', () => {
    const p = sceneProject()
    const view = playerEncounterView(p, p.scenes[0].id)!
    expect(view.round).toBe(2)
    expect(view.entries.map((e) => e.label)).toEqual(['Cieć 1', 'Vex', 'Cieć 2'])
    expect(view.entries[0]).toEqual({ id: 'x2', label: 'Cieć 1', side: 'enemy', active: true })
    expect(view.entries[1].hp).toEqual({ current: 3, max: 10 })
    expect(view.entries[2].hp).toEqual({ current: 2, max: 10 })
    expect(JSON.stringify(view)).not.toContain('Hellhound')
    expect(JSON.stringify(view)).not.toContain('Ukryty')
  })
  it('returns null for an unknown scene', () => {
    expect(playerEncounterView(createProject('x'), newId())).toBeNull()
  })
})
