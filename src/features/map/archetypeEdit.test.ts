import { describe, expect, it } from 'vitest'
import { BUILT_IN_ARCHETYPES, createToken } from '@/model'
import {
  archetypeNameFromLabel,
  defaultsFromToken,
  defaultsOverride,
  describeDefaultsChanges,
  groupArchetypes,
  isValidArchetypeDraft,
  overrideFromDraft,
} from './archetypeEdit'

const mook = BUILT_IN_ARCHETYPES[0]

describe('overrideFromDraft', () => {
  it('stores only the fields that differ from the built-in default', () => {
    expect(overrideFromDraft(mook, mook, false)).toEqual({})
    expect(overrideFromDraft(mook, { ...mook, name: ' Ochroniarz ', color: '#AABBCC' }, false)).toEqual({
      name: 'Ochroniarz',
      color: '#aabbcc',
    })
    expect(overrideFromDraft(mook, { ...mook, shape: 'octagon', icon: 'skull' }, true)).toEqual({
      shape: 'octagon',
      icon: 'skull',
      hidden: true,
    })
  })
  it('validates name length and colour', () => {
    expect(isValidArchetypeDraft({ ...mook, name: '' })).toBe(false)
    expect(isValidArchetypeDraft({ ...mook, name: 'x'.repeat(41) })).toBe(false)
    expect(isValidArchetypeDraft({ ...mook, color: 'red' })).toBe(false)
    expect(isValidArchetypeDraft(mook)).toBe(true)
  })
})


describe('defaults helpers', () => {
  it('takes the settings of a token, limited to the chosen keys', () => {
    const t = createToken('player', {
      hp: { current: 3, max: 30 },
      reflexes: 7,
      size: 2,
      notes: 'x',
      color: '#abcdef',
      vision: { angleDeg: 90, rangeM: 5 },
    })
    expect(defaultsFromToken(t)).toEqual({
      side: 'player',
      color: '#abcdef',
      size: 2,
      vision: { angleDeg: 90, rangeM: 5 },
      hpMax: 30,
      reflexes: 7,
      notes: 'x',
    })
    expect(defaultsFromToken(t, ['hpMax', 'side'])).toEqual({ hpMax: 30, side: 'player' })
    expect(defaultsFromToken(createToken('enemy'))).not.toHaveProperty('notes')
  })
  it('derives the archetype name from a label by dropping the trailing number', () => {
    expect(archetypeNameFromLabel('Vex 2')).toBe('Vex')
    expect(archetypeNameFromLabel('Ochroniarz Arasaki')).toBe('Ochroniarz Arasaki')
    expect(archetypeNameFromLabel('  ')).toBe('')
  })
  it('stores only differences from the built-in defaults, masking removed nullable ones', () => {
    const base = { vision: { angleDeg: 30, rangeM: 40 } }
    expect(defaultsOverride(base, base)).toEqual({})
    expect(defaultsOverride(base, { ...base, hpMax: 12 })).toEqual({ hpMax: 12 })
    expect(defaultsOverride(base, {})).toEqual({ vision: null })
  })
  it('puts defaults of the draft into the override', () => {
    expect(overrideFromDraft(mook, { ...mook, defaults: { hpMax: 20 } }, false)).toEqual({ defaults: { hpMax: 20 } })
    expect(overrideFromDraft(mook, { ...mook, defaults: {} }, false)).toEqual({})
  })
  it('lists what an update changes', () => {
    expect(describeDefaultsChanges({ hpMax: 10 }, { hpMax: 10 })).toEqual([])
    expect(describeDefaultsChanges({ hpMax: 10 }, { hpMax: 30, side: 'player' })).toEqual([
      'Strona: brak → Gracz',
      'PW maks.: 10 → 30',
    ])
  })
  it('groups into Gracze / Własne / Wbudowane and filters by name', () => {
    const list = [
      { name: 'Cieć', builtIn: true, defaults: {} },
      { name: 'Gracz', builtIn: true, defaults: { side: 'player' as const } },
      { name: 'Vex', builtIn: false, defaults: { side: 'player' as const } },
      { name: 'Smok', builtIn: false, defaults: {} },
    ]
    expect(groupArchetypes(list).map((g) => [g.label, g.items.map((i) => i.name)])).toEqual([
      ['Gracze', ['Gracz', 'Vex']],
      ['Własne', ['Smok']],
      ['Wbudowane', ['Cieć']],
    ])
    expect(groupArchetypes(list, 've').map((g) => g.label)).toEqual(['Gracze'])
  })
})
