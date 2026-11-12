import { describe, expect, it } from 'vitest'
import { BUILT_IN_ARCHETYPES, tokenElementSchema } from '@/model'
import {
  buildToken,
  nextTokenLabel,
  placementPoint,
  tokenFill,
  tokenInitials,
  tokenShapePoints,
  visionFor,
  visionWedgeRotation,
} from './tokens'

const grid = { enabled: true, cellM: 2 }

describe('label numbering', () => {
  it('starts at 1 and fills the smallest free number', () => {
    expect(nextTokenLabel('Cieć', [])).toBe('Cieć 1')
    expect(nextTokenLabel('Cieć', ['Cieć 1', 'Cieć 2'])).toBe('Cieć 3')
    expect(nextTokenLabel('Cieć', ['Cieć 1', 'Cieć 3'])).toBe('Cieć 2')
  })
  it('ignores other archetypes and non-numeric suffixes, and is case-insensitive', () => {
    expect(nextTokenLabel('Cieć', ['Snajper 1', 'Cieć Boss', 'cieć 1'])).toBe('Cieć 2')
    expect(nextTokenLabel('Gracz', ['Gracz 1'])).toBe('Gracz 2')
  })
})

describe('placement', () => {
  it('snaps to the centre of the cell under the pointer', () => {
    expect(placementPoint({ x: 0.2, y: 0.3 }, grid, false)).toEqual({ x: 1, y: 1 })
    expect(placementPoint({ x: 3.9, y: -0.1 }, grid, false)).toEqual({ x: 3, y: -1 })
    expect(placementPoint({ x: 2, y: 2 }, grid, false)).toEqual({ x: 3, y: 3 })
  })
  it('keeps the exact point without snapping or with Alt', () => {
    expect(placementPoint({ x: 0.2, y: 0.3 }, { enabled: false, cellM: 2 }, false)).toEqual({ x: 0.2, y: 0.3 })
    expect(placementPoint({ x: 0.2, y: 0.3 }, grid, true)).toEqual({ x: 0.2, y: 0.3 })
  })
})

describe('buildToken', () => {
  const input = { at: { x: 0.4, y: 0.4 }, grid, existingLabels: [] as string[] }
  it('creates a valid enemy token with a numbered label at the cell centre', () => {
    const t = buildToken({ ...input, archetypeId: 'mook', archetypeName: 'Cieć', existingLabels: ['Cieć 1'] })
    expect(tokenElementSchema.safeParse(t).success).toBe(true)
    expect(t).toMatchObject({ side: 'enemy', label: 'Cieć 2', x: 1, y: 1, size: 1.6, vision: null })
  })
  it('makes player archetype tokens player side and gives the sniper a vision cone', () => {
    expect(buildToken({ ...input, archetypeId: 'player', archetypeName: 'Gracz' })).toMatchObject({
      side: 'player',
      label: 'Gracz 1',
      showHpToPlayers: true,
    })
    expect(buildToken({ ...input, archetypeId: 'sniper', archetypeName: 'Snajper' }).vision).toEqual({
      angleDeg: 30,
      rangeM: 40,
    })
  })
})

describe('silhouettes', () => {
  it('has a distinct shape + glyph combination for every built-in archetype', () => {
    const keys = BUILT_IN_ARCHETYPES.map((a) => `${a.shape}/${a.icon}`)
    expect(new Set(keys).size).toBe(BUILT_IN_ARCHETYPES.length)
  })
  it('gives polygons the right vertex count and none for round shapes', () => {
    expect(tokenShapePoints('circle', 1)).toBeNull()
    expect(tokenShapePoints('ring', 1)).toBeNull()
    expect(tokenShapePoints('triangle', 1)).toHaveLength(6)
    expect(tokenShapePoints('square', 1)).toHaveLength(8)
    expect(tokenShapePoints('hexagon', 1)).toHaveLength(12)
    expect(tokenShapePoints('octagon', 1)).toHaveLength(16)
  })
})

describe('small helpers', () => {
  it('derives 1-2 letter initials', () => {
    expect(tokenInitials('Adam Kowal')).toBe('AK')
    expect(tokenInitials('Gracz 2')).toBe('G2')
    expect(tokenInitials('zed')).toBe('Z')
    expect(tokenInitials('  ')).toBe('')
  })
  it('colours by side', () => {
    const theme = { primary: '#CD2417' }
    expect(tokenFill('enemy', '#123456', theme)).toBe('#CD2417')
    expect(tokenFill('neutral', null, theme)).toBe('#8A8580')
    expect(tokenFill('player', '#123456', theme)).toBe('#123456')
    expect(tokenFill('player', null, theme)).toBe('#E8E2DC')
  })
  it('centres the vision wedge on the facing direction', () => {
    expect(visionWedgeRotation(90)).toBe(-45)
    expect(visionFor('sniper')).toEqual({ angleDeg: 30, rangeM: 40 })
    expect(visionFor('mook').angleDeg).toBe(90)
  })
})
