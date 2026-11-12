import { describe, expect, it } from 'vitest'
import {
  BUILT_IN_ARCHETYPES,
  createProject,
  createToken,
  listArchetypes,
  parseProject,
  parseProjectText,
  resolveArchetype,
  serializeProject,
  tokenElementSchema,
} from '@/model'
import type { Project } from '@/model'

const fresh = (): Project => structuredClone(createProject('T'))

describe('token model additions', () => {
  it('defaults size and vision', () => {
    const { size, vision } = createToken('enemy')
    expect(size).toBe(1.6)
    expect(vision).toBeNull()
    const parsed = tokenElementSchema.parse({
      id: 't',
      type: 'token',
      x: 0,
      y: 0,
      archetypeId: 'mook',
      label: '',
      side: 'enemy',
      hp: { current: 1, max: 1 },
      color: null,
    })
    expect(parsed).toMatchObject({ size: 1.6, vision: null })
  })

  it('still parses an old file whose token lacks size/vision and whose project lacks overrides', () => {
    const p = fresh()
    p.scenes[0].map.layers[0].elements.push(createToken('enemy', { id: 'old' }))
    const raw = JSON.parse(serializeProject(p)) as Record<string, unknown>
    delete raw.archetypeOverrides
    const scenes = raw.scenes as { map: { layers: { elements: Record<string, unknown>[] }[] } }[]
    const token = scenes[0].map.layers[0].elements[0]
    delete token.size
    delete token.vision
    const result = parseProject(raw)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.archetypeOverrides).toEqual({})
      expect(result.project.scenes[0].map.layers[0].elements[0]).toMatchObject({ size: 1.6, vision: null })
    }
  })

  it('validates the vision cone and the size', () => {
    const base = createToken('enemy')
    expect(tokenElementSchema.safeParse({ ...base, vision: { angleDeg: 30, rangeM: 40 } }).success).toBe(true)
    expect(tokenElementSchema.safeParse({ ...base, vision: { angleDeg: 5, rangeM: 40 } }).success).toBe(false)
    expect(tokenElementSchema.safeParse({ ...base, vision: { angleDeg: 400, rangeM: 40 } }).success).toBe(false)
    expect(tokenElementSchema.safeParse({ ...base, vision: { angleDeg: 90, rangeM: 0 } }).success).toBe(false)
    expect(tokenElementSchema.safeParse({ ...base, size: 0 }).success).toBe(false)
  })
})

describe('built-in archetypes', () => {
  it('lists the nine agreed archetypes', () => {
    expect(BUILT_IN_ARCHETYPES.map((a) => a.id)).toEqual([
      'mook',
      'armored',
      'sniper',
      'netrunner',
      'solo',
      'medtech',
      'drone',
      'heavy',
      'player',
    ])
  })
})

describe('archetype overrides', () => {
  it('survive a serialize / parse round trip', () => {
    const p = fresh()
    p.archetypeOverrides = { mook: { name: 'Ochroniarz', color: '#112233' }, solo: { hidden: true } }
    const result = parseProjectText(serializeProject(p))
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.project.archetypeOverrides).toEqual(p.archetypeOverrides)
  })

  it('accept only built-in ids and valid fields', () => {
    const p = fresh()
    p.archetypeOverrides = { dragon: { name: 'Smok' } }
    const bad = parseProject(p)
    expect(bad.ok).toBe(false)
    expect(bad.ok ? '' : bad.errors.join('\n')).toContain('archetypeOverrides')
    expect(parseProject({ ...fresh(), archetypeOverrides: { mook: { shape: 'blob' } } }).ok).toBe(false)
    expect(parseProject({ ...fresh(), archetypeOverrides: { mook: { color: 'red' } } }).ok).toBe(false)
    expect(parseProject({ ...fresh(), archetypeOverrides: { mook: { name: '' } } }).ok).toBe(false)
  })
})

describe('resolveArchetype', () => {
  const source = (p: Partial<Pick<Project, 'customArchetypes' | 'archetypeOverrides'>> = {}) => ({
    customArchetypes: [],
    archetypeOverrides: {},
    ...p,
  })

  it('returns the built-in defaults without overrides', () => {
    expect(resolveArchetype(source(), 'sniper')).toMatchObject({
      name: 'Snajper',
      shape: 'circle',
      icon: 'crosshair',
      builtIn: true,
      hidden: false,
      overridden: false,
    })
  })

  it('merges overrides over the defaults field by field', () => {
    const r = resolveArchetype(
      source({ archetypeOverrides: { mook: { name: 'Ochroniarz', shape: 'octagon' } } }),
      'mook',
    )
    expect(r).toMatchObject({ name: 'Ochroniarz', shape: 'octagon', icon: '', overridden: true })
    expect(r.color).toBe('#8a94a6')
  })

  it('resolves custom archetypes and falls back to the plain mook for unknown ids', () => {
    const custom = { id: 'c1', name: 'Smok', shape: 'hexagon' as const, icon: 'flame', color: '#ff0000' }
    expect(resolveArchetype(source({ customArchetypes: [custom] }), 'c1')).toMatchObject({
      name: 'Smok',
      builtIn: false,
    })
    expect(resolveArchetype(source(), 'nope').id).toBe('mook')
  })

  it('hides built-ins from lists unless asked, but still resolves them', () => {
    const s = source({ archetypeOverrides: { solo: { hidden: true } } })
    expect(listArchetypes(s).some((a) => a.id === 'solo')).toBe(false)
    expect(listArchetypes(s, true).some((a) => a.id === 'solo')).toBe(true)
    expect(resolveArchetype(s, 'solo')).toMatchObject({ name: 'Solo', hidden: true })
  })
})


describe('archetype defaults', () => {
  const source = (p: Partial<Pick<Project, 'customArchetypes' | 'archetypeOverrides'>> = {}) => ({
    customArchetypes: [],
    archetypeOverrides: {},
    ...p,
  })
  const vex = { id: 'vex', name: 'Vex', shape: 'hexagon' as const, icon: 'skull', color: '#112233' }

  it('moves the sniper vision into the built-in definition and gives players the player side', () => {
    expect(resolveArchetype(source(), 'sniper').defaults).toEqual({ vision: { angleDeg: 30, rangeM: 40 } })
    expect(resolveArchetype(source(), 'player').defaults).toEqual({ side: 'player' })
    expect(resolveArchetype(source(), 'mook').defaults).toEqual({})
  })

  it('merges built-in definition < override key by key, with null masking a default', () => {
    const o = { sniper: { defaults: { hpMax: 20, vision: null } } }
    expect(resolveArchetype(source({ archetypeOverrides: o }), 'sniper').defaults).toEqual({ hpMax: 20, vision: null })
    const o2 = { sniper: { defaults: { vision: { angleDeg: 60, rangeM: 10 } } } }
    expect(resolveArchetype(source({ archetypeOverrides: o2 }), 'sniper').defaults.vision).toEqual({
      angleDeg: 60,
      rangeM: 10,
    })
    const o3 = { player: { defaults: { hpMax: 30 } } }
    expect(resolveArchetype(source({ archetypeOverrides: o3 }), 'player').defaults).toEqual({
      side: 'player',
      hpMax: 30,
    })
  })

  it('returns the defaults of a custom archetype (a copy)', () => {
    const custom = { ...vex, defaults: { side: 'player' as const, hpMax: 25, color: '#abcdef' } }
    const r = resolveArchetype(source({ customArchetypes: [custom] }), 'vex')
    expect(r.defaults).toEqual(custom.defaults)
    expect(r.defaults).not.toBe(custom.defaults)
    expect(resolveArchetype(source({ customArchetypes: [vex] }), 'vex').defaults).toEqual({})
  })

  it('validates defaults with the token field constraints and round-trips them', () => {
    const p = fresh()
    p.customArchetypes = [
      {
        ...vex,
        defaults: {
          side: 'player',
          size: 2,
          vision: { angleDeg: 90, rangeM: 12 },
          hpMax: 30,
          reflexes: 7,
          notes: 'n',
          color: null,
        },
      },
    ]
    p.archetypeOverrides = { mook: { defaults: { hpMax: 12 } } }
    const result = parseProjectText(serializeProject(p))
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.project.customArchetypes).toEqual(p.customArchetypes)
    const bads = [
      { size: 0 },
      { hpMax: 0 },
      { side: 'boss' },
      { vision: { angleDeg: 5, rangeM: 1 } },
      { color: 'red' },
      { extra: 1 },
    ]
    for (const bad of bads) {
      expect(parseProject({ ...fresh(), customArchetypes: [{ ...vex, defaults: bad }] }).ok).toBe(false)
    }
  })

  it('parses old files whose archetypes have no defaults', () => {
    const p = fresh()
    p.customArchetypes = [vex]
    const result = parseProject(JSON.parse(serializeProject(p)))
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.project.customArchetypes[0].defaults).toBeUndefined()
  })
})
