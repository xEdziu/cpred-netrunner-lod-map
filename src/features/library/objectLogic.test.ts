import { describe, expect, it } from 'vitest'
import {
  createDevice,
  createProject,
  createToken,
  libraryObjectSchema,
  projectSchema,
  walkElements,
} from '@/model'
import type { Asset, GroupElement, ImageElement, LibraryObject, MapElement, Project, TokenArchetype } from '@/model'
import {
  applyObjectImportPlan,
  buildLibraryObject,
  buildObjectExportText,
  defaultObjectName,
  filterObjects,
  normalizeTags,
  parseObjectLibraryText,
  planInsertion,
  planObjectImport,
} from './objectLogic'

const NOW = '2026-06-01T00:00:00.000Z'
const PNG_A: Asset = { mime: 'image/png', dataUrl: 'data:image/png;base64,AAAA' }
const PNG_B: Asset = { mime: 'image/png', dataUrl: 'data:image/png;base64,BBBB' }
const GOON: TokenArchetype = { id: 'arch-goon', name: 'Goon', shape: 'circle', icon: '', color: '#aa0000' }

const rect = (id: string, x: number, y: number): MapElement => ({
  id,
  type: 'rect',
  x,
  y,
  rotation: 0,
  locked: false,
  hiddenFromPlayers: false,
  width: 2,
  height: 2,
  stroke: '#ffffff',
  fill: null,
  strokeWidth: 0.1,
})

const image = (id: string, assetId: string, x = 0, y = 0): ImageElement => ({
  id,
  type: 'image',
  x,
  y,
  rotation: 0,
  locked: false,
  hiddenFromPlayers: false,
  assetId,
  width: 2,
  height: 1,
})

const group = (id: string, x: number, y: number, children: MapElement[], rotation = 0): GroupElement => ({
  id,
  type: 'group',
  x,
  y,
  rotation,
  locked: false,
  hiddenFromPlayers: false,
  name: 'Posterunek',
  children,
})

/** Layer: group G at (10,20) with [rect, image, nested group with a custom-archetype token], plus a loose rect. */
function makeProject(): Project {
  const p = createProject('Źródło')
  const token = createToken('enemy', { id: 'tok', archetypeId: GOON.id, x: 1, y: 1, label: 'Strażnik' })
  const inner = group('inner', 1, 1, [token])
  p.customArchetypes.push(structuredClone(GOON), { ...GOON, id: 'arch-unused', name: 'Unused' })
  p.assets.imgA = structuredClone(PNG_A)
  p.assets.unused = structuredClone(PNG_B)
  p.scenes[0].map.layers[0].elements = [
    group('G', 10, 20, [rect('r', 0, 0), image('img', 'imgA', 3, 0), inner]),
    rect('outside', 100, 100),
  ]
  return p
}

const build = (
  p: Project,
  ids: string[],
  extra: Partial<{ name: string; tags: string[]; thumbnail: Asset | null }> = {},
) => buildLibraryObject(p, p.scenes[0], ids, { name: 'Obiekt', tags: [], thumbnail: null, now: NOW, ...extra })

describe('buildLibraryObject', () => {
  it('bakes the group in, lists nested picks once and normalises to the origin', () => {
    const o = build(makeProject(), ['G', 'inner'])!
    expect(o).not.toBeNull()
    expect(libraryObjectSchema.safeParse(o).success).toBe(true)
    // `inner` sits below the picked group: it is part of the group, not a second element
    expect(o.elements).toHaveLength(1)
    expect(o.elements[0]).toMatchObject({ id: 'G', x: 0, y: 0 })
    expect((o.elements[0] as GroupElement).children.map((c) => c.id)).toEqual(['r', 'img', 'inner'])
    expect(o.size.w).toBeGreaterThan(0)
    expect(o.size.h).toBeGreaterThan(0)
  })

  it('translates several picked elements so the union box starts at (0, 0)', () => {
    const o = build(makeProject(), ['G', 'outside'])!
    expect(o.elements.map((e) => e.id)).toEqual(['G', 'outside'])
    expect(o.elements[0]).toMatchObject({ x: 0, y: 0 })
    expect(o.elements[1]).toMatchObject({ x: 90, y: 80 })
    expect(o.size).toEqual({ w: 92, h: 82 })
  })

  it('bakes the ancestor transform of an element picked from inside a rotated group', () => {
    const p = createProject('R')
    p.scenes[0].map.layers[0].elements = [group('G', 5, 5, [rect('c', 4, 0)], 90)]
    const o = build(p, ['c'])!
    expect(o.elements[0].rotation).toBe(90)
    expect(o.size.w).toBeCloseTo(2, 6)
    expect(o.size.h).toBeCloseTo(2, 6)
    expect(o.elements[0].x).toBeCloseTo(2, 6)
    expect(o.elements[0].y).toBeCloseTo(0, 6)
  })

  it('collects only the used assets and custom archetypes (any depth)', () => {
    const o = build(makeProject(), ['G'])!
    expect(Object.keys(o.assets)).toEqual(['imgA'])
    expect(o.archetypes.map((a) => a.id)).toEqual(['arch-goon'])
  })

  it('does not store built-in archetypes and unlinks devices', () => {
    const p = createProject('D')
    p.scenes[0].map.layers[0].elements = [
      createToken('player', { id: 't' }),
      createDevice({ id: 'dev', nodeRef: { floorId: 'f', contentId: 'c' } }),
    ]
    const o = build(p, ['t', 'dev'])!
    expect(o.archetypes).toEqual([])
    const dev = o.elements.find((e) => e.id === 'dev')
    expect(dev?.type === 'device' && dev.nodeRef).toBeNull()
  })

  it('keeps hp and reflexes on tokens and carries no encounter', () => {
    const p = createProject('T')
    p.scenes[0].map.layers[0].elements = [createToken('enemy', { id: 't', reflexes: 7, hp: { current: 3, max: 9 } })]
    const o = build(p, ['t'])!
    expect(o.elements[0]).toMatchObject({ reflexes: 7, hp: { current: 3, max: 9 } })
    expect(Object.keys(o)).not.toContain('encounter')
  })

  it('returns null for nothing picked or an invalid name', () => {
    const p = makeProject()
    expect(build(p, [])).toBeNull()
    expect(build(p, ['nope'])).toBeNull()
    expect(build(p, ['outside'], { name: '   ' })).toBeNull()
  })

  it('normalises tags and proposes names', () => {
    expect(normalizeTags(' meble, Biuro ,MEBLE,, ')).toEqual(['meble', 'Biuro'])
    expect(normalizeTags(Array.from({ length: 30 }, (_, i) => `t${i}`))).toHaveLength(20)
    expect(defaultObjectName([group('G', 0, 0, [rect('a', 0, 0)])])).toBe('Posterunek')
    expect(defaultObjectName([createToken('enemy', { label: 'Strażnik' })])).toBe('Strażnik')
    expect(defaultObjectName([rect('a', 0, 0)])).toBe('Obiekt')
    expect(defaultObjectName([rect('a', 0, 0), rect('b', 0, 0)])).toBe('Obiekt')
  })
})

function target(): Project {
  const p = createProject('Cel')
  p.scenes[0].map.layers[0].elements = []
  return p
}

function apply(p: Project, object: LibraryObject, offset = { x: 0, y: 0 }): void {
  const plan = planInsertion(p, object, offset)
  p.scenes[0].map.layers[0].elements.push(...plan.elements)
  Object.assign(p.assets, plan.assets)
  p.customArchetypes.push(...plan.archetypes)
}

describe('planInsertion', () => {
  const object = build(makeProject(), ['G'])!

  it('gives every element at every depth a fresh id and moves by the offset', () => {
    const plan = planInsertion(target(), object, { x: 5, y: 7 })
    const before = new Set<string>()
    walkElements(object.elements, (e) => void before.add(e.id))
    const after: string[] = []
    walkElements(plan.elements, (e) => void after.push(e.id))
    expect(after).toHaveLength(before.size)
    expect(after.some((id) => before.has(id))).toBe(false)
    expect(new Set(after).size).toBe(after.length)
    expect(plan.elements[0]).toMatchObject({ x: object.elements[0].x + 5, y: object.elements[0].y + 7 })
  })

  it('adds the asset and the custom archetype to a bare project; the result is schema-valid', () => {
    const p = target()
    const plan = planInsertion(p, object)
    expect(Object.values(plan.assets)).toEqual([PNG_A])
    expect(plan.archetypes.map((a) => a.id)).toEqual(['arch-goon'])
    apply(p, object)
    expect(projectSchema.safeParse(p).success).toBe(true)
  })

  it('inserting twice adds the asset and the archetype once', () => {
    const p = target()
    apply(p, object)
    apply(p, object, { x: 10, y: 0 })
    expect(Object.keys(p.assets)).toHaveLength(1)
    expect(p.customArchetypes).toHaveLength(1)
    expect(p.scenes[0].map.layers[0].elements).toHaveLength(2)
    expect(projectSchema.safeParse(p).success).toBe(true)
  })

  it('reuses an identical asset under the project id and keeps the project archetype as is', () => {
    const p = target()
    p.assets.mine = structuredClone(PNG_A)
    p.customArchetypes.push({ ...GOON, color: '#00aa00' })
    const plan = planInsertion(p, object)
    expect(plan.assets).toEqual({})
    expect(plan.archetypes).toEqual([])
    apply(p, object)
    const inserted = p.scenes[0].map.layers[0].elements[0] as GroupElement
    expect((inserted.children[1] as ImageElement).assetId).toBe('mine')
    expect(p.customArchetypes[0].color).toBe('#00aa00')
  })

  it('gives an asset with a clashing id and different content a new id', () => {
    const p = target()
    p.assets.imgA = structuredClone(PNG_B)
    const plan = planInsertion(p, object)
    const [newKey] = Object.keys(plan.assets)
    expect(newKey).not.toBe('imgA')
    expect(plan.assets[newKey]).toEqual(PNG_A)
    apply(p, object)
    expect(p.assets.imgA).toEqual(PNG_B)
    expect(projectSchema.safeParse(p).success).toBe(true)
  })
})

describe('search and filter', () => {
  const a = { ...build(makeProject(), ['G'], { name: 'Żmijowisko', tags: ['Wróg', 'miasto'] })!, id: 'a' }
  const b = { ...build(makeProject(), ['outside'], { name: 'Samochód', tags: ['pojazd'] })!, id: 'b' }

  it('matches name and tags ignoring case and diacritics, sorted by name', () => {
    expect(filterObjects([a, b], { query: 'zmij', tags: [] }).map((o) => o.id)).toEqual(['a'])
    expect(filterObjects([a, b], { query: 'WROG', tags: [] }).map((o) => o.id)).toEqual(['a'])
    expect(filterObjects([a, b], { query: '', tags: ['pojazd'] }).map((o) => o.id)).toEqual(['b'])
    expect(filterObjects([a, b], { query: 'samo', tags: ['miasto'] })).toEqual([])
    expect(filterObjects([a, b], { query: '', tags: [] }).map((o) => o.id)).toEqual(['b', 'a'])
  })
})

describe('import / export', () => {
  const one = { ...build(makeProject(), ['G'], { name: 'Jeden' })!, id: 'one' }
  const two = { ...build(makeProject(), ['outside'], { name: 'Dwa' })!, id: 'two' }

  it('round-trips through the file format', () => {
    const parsed = parseObjectLibraryText(buildObjectExportText([one, two], NOW))
    expect(parsed).toEqual({ ok: true, objects: [one, two] })
  })

  it('reports Polish errors for broken files', () => {
    expect(parseObjectLibraryText('nie json')).toEqual({ ok: false, errors: ['Plik nie jest poprawnym JSON-em.'] })
    const bad = parseObjectLibraryText(
      JSON.stringify({ format: 'cpred-library', version: 1, exportedAt: NOW, objects: [{}] }),
    )
    expect(bad.ok).toBe(false)
    expect(parseObjectLibraryText(buildObjectExportText([one, one], NOW)).ok).toBe(false)
    const dangling = structuredClone(one)
    dangling.assets = {}
    expect(parseObjectLibraryText(buildObjectExportText([dangling], NOW)).ok).toBe(false)
  })

  it('merges: new added, identical skipped, differing asked once', () => {
    const changed = { ...structuredClone(one), name: 'Zmieniony' }
    const sameButTime = { ...structuredClone(two), updatedAt: '2030-01-01T00:00:00.000Z' }
    const plan = planObjectImport([one, two], [changed, sameButTime, { ...structuredClone(two), id: 'three' }])
    expect(plan.add.map((o) => o.id)).toEqual(['three'])
    expect(plan.identical).toBe(1)
    expect(plan.conflicts.map((o) => o.id)).toEqual(['one'])

    const replace = applyObjectImportPlan(plan, 'replace', NOW)
    expect(replace.summary).toMatchObject({ added: 1, replaced: 1 })
    expect(replace.toStore.map((o) => o.id)).toEqual(['three', 'one'])
    const copy = applyObjectImportPlan(plan, 'copy', NOW)
    expect(copy.summary).toMatchObject({ added: 1, copied: 1 })
    expect(copy.toStore[1].id).not.toBe('one')
    expect(copy.toStore[1].name).toBe('Zmieniony (kopia)')
    const skip = applyObjectImportPlan(plan, 'skip', NOW)
    expect(skip.summary).toMatchObject({ added: 1, skipped: 1 })
    expect(skip.toStore).toHaveLength(1)
  })
})
