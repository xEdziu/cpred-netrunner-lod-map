import { describe, expect, it } from 'vitest'
import { BUILT_IN_ARCHETYPES, resolveArchetype, tokenElementSchema } from '@/model'
import type { ArchetypeSource } from '@/model'
import {
  archetypeTokenLabel,
  createTokenFromArchetype,
  nextTokenLabel,
  placementPoint,
  tokenFill,
  tokenInitials,
  tokenRingColor,
  tokenRingShape,
  tokenRingWidth,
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

const none: ArchetypeSource = { customArchetypes: [], archetypeOverrides: {} }
const withCustom = (extra: Partial<ArchetypeSource['customArchetypes'][number]> = {}): ArchetypeSource => ({
  customArchetypes: [{ id: 'vex', name: 'Vex', shape: 'hexagon', icon: 'skull', color: '#112233', ...extra }],
  archetypeOverrides: {},
})

describe('createTokenFromArchetype', () => {
  const input = { at: { x: 0.4, y: 0.4 }, grid, existingLabels: [] as string[] }
  const make = (id: string, source: ArchetypeSource = none, over: Partial<typeof input> = {}) =>
    createTokenFromArchetype(resolveArchetype(source, id), { ...input, ...over })

  it('creates a valid enemy token with a numbered label at the cell centre', () => {
    const t = make('mook', none, { existingLabels: ['Cieć 1'] })
    expect(tokenElementSchema.safeParse(t).success).toBe(true)
    expect(t).toMatchObject({ side: 'enemy', label: 'Cieć 2', x: 1, y: 1, size: 1.6, vision: null })
  })
  it('makes player archetype tokens player side and gives the sniper its default vision via defaults', () => {
    expect(make('player')).toMatchObject({ side: 'player', label: 'Gracz 1', showHpToPlayers: true })
    expect(make('sniper').vision).toEqual({ angleDeg: 30, rangeM: 40 })
  })
  it('applies every stored default (side, colour, size, vision, HP, REF, notes)', () => {
    const source = withCustom({
      defaults: {
        side: 'player',
        color: '#abcdef',
        size: 2.4,
        vision: { angleDeg: 120, rangeM: 15 },
        hpMax: 35,
        reflexes: 8,
        notes: 'Runner',
      },
    })
    const t = make('vex', source)
    expect(tokenElementSchema.safeParse(t).success).toBe(true)
    expect(t).toMatchObject({
      side: 'player',
      color: '#abcdef',
      size: 2.4,
      vision: { angleDeg: 120, rangeM: 15 },
      hp: { current: 35, max: 35 },
      reflexes: 8,
      notes: 'Runner',
      showHpToPlayers: true,
    })
  })
  it('applies stance and eye height, and the built-in drone keeps flying', () => {
    const t = make('vex', withCustom({ defaults: { stance: 'custom', eyeHeightM: 2.2 } }))
    expect(tokenElementSchema.safeParse(t).success).toBe(true)
    expect(t).toMatchObject({ stance: 'custom', eyeHeightM: 2.2 })
    expect(make('vex', withCustom({ defaults: { stance: 'prone' } }))).toMatchObject({ stance: 'prone', eyeHeightM: null })
    expect(make('vex', withCustom())).toMatchObject({ stance: 'standing', eyeHeightM: null })
    expect(make('drone')).toMatchObject({ stance: 'custom', eyeHeightM: 3 })
  })
  it('does not share the vision object with the archetype', () => {
    const t = make('sniper')
    expect(t.vision).not.toBe(resolveArchetype(none, 'sniper').defaults.vision)
  })
})

describe('archetypeTokenLabel', () => {
  const player = { id: 'vex', name: 'Vex', builtIn: false, defaults: { side: 'player' as const } }
  it('uses the bare name for a named player archetype, numbering only on a clash', () => {
    expect(archetypeTokenLabel(player, [])).toBe('Vex')
    expect(archetypeTokenLabel(player, ['Vex'])).toBe('Vex 2')
    expect(archetypeTokenLabel(player, ['vex', 'Vex 2'])).toBe('Vex 3')
  })
  it('numbers enemy customs and the generic built-in player archetype', () => {
    expect(archetypeTokenLabel({ ...player, defaults: {} }, [])).toBe('Vex 1')
    expect(archetypeTokenLabel({ id: 'player', name: 'Gracz', builtIn: true, defaults: { side: 'player' } }, [])).toBe('Gracz 1')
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
    expect(visionFor(none, 'sniper')).toEqual({ angleDeg: 30, rangeM: 40 })
    expect(visionFor(none, 'mook').angleDeg).toBe(90)
  })
})

describe('archetype ring', () => {
  const source = (over: Partial<ArchetypeSource> = {}): ArchetypeSource => ({
    customArchetypes: [],
    archetypeOverrides: {},
    ...over,
  })

  it('uses the built-in archetype colour by default', () => {
    expect(tokenRingColor(source(), 'mook')).toBe('#8a94a6')
    expect(tokenRingColor(source(), 'solo')).toBe('#d94a4a')
  })

  it('lets a project override of a built-in win over the default', () => {
    expect(tokenRingColor(source({ archetypeOverrides: { mook: { color: '#112233' } } }), 'mook')).toBe('#112233')
    // an override of another field keeps the default colour
    expect(tokenRingColor(source({ archetypeOverrides: { mook: { name: 'Szef' } } }), 'mook')).toBe('#8a94a6')
  })

  it('uses the colour of a custom archetype and falls back to mook for an unknown id', () => {
    const custom = { id: 'boss', name: 'Boss', shape: 'hexagon' as const, icon: '', color: '#aa00ff' }
    expect(tokenRingColor(source({ customArchetypes: [custom] }), 'boss')).toBe('#aa00ff')
    expect(tokenRingColor(source(), 'gone')).toBe('#8a94a6')
  })

  it('is about 0.12 m wide on a default token and scales with the size', () => {
    expect(tokenRingWidth(1.6)).toBeCloseTo(0.12, 6)
    expect(tokenRingWidth(3.2)).toBeCloseTo(0.24, 6)
    expect(tokenRingWidth(0.1)).toBe(0.05) // never thinner than a hairline
  })

  it('sits outside the body: circle centreline at r + width / 2', () => {
    expect(tokenRingShape('circle', 0.8, 0.12)).toEqual({ kind: 'circle', radius: 0.86 })
    expect(tokenRingShape('ring', 1, 0.2)).toEqual({ kind: 'circle', radius: 1.1 })
  })

  it('follows polygon silhouettes: every edge sits width / 2 beyond the body edge', () => {
    const body = tokenShapePoints('square', 1)!
    const ring = tokenRingShape('square', 1, 0.1)
    expect(ring.kind).toBe('polygon')
    if (ring.kind !== 'polygon') return
    const apothem = (pts: number[]) => {
      const [x1, y1, x2, y2] = pts
      return Math.abs(x1 * y2 - x2 * y1) / Math.hypot(x2 - x1, y2 - y1)
    }
    expect(apothem(ring.points) - apothem(body)).toBeCloseTo(0.05, 4)
  })
})
