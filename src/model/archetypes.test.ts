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
