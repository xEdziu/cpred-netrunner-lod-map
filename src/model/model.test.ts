import { describe, expect, it } from 'vitest'
import {
  MAX_IMPORT_BYTES,
  createCard,
  createDevice,
  createFloor,
  createProject,
  createToken,
  migrate,
  parseProject,
  parseProjectText,
  projectFileName,
  serializeProject,
} from '@/model'
import type { Project } from '@/model'

/** Parses a (deliberately broken) project and returns the error text. */
function errorsOf(raw: unknown): string {
  const result = parseProject(raw)
  expect(result.ok).toBe(false)
  return result.ok ? '' : result.errors.join('\n')
}

function fresh(): Project {
  return structuredClone(createProject('Test'))
}

describe('createProject / round trip', () => {
  it('produces a project that passes parseProject', () => {
    const result = parseProject(createProject())
    expect(result.ok).toBe(true)
  })

  it('survives serialize -> JSON.parse -> parseProject unchanged', () => {
    const project = createProject('Żmija w Sieci')
    const layer = project.scenes[0].map.layers[0]
    layer.elements.push(createToken('player'), createDevice())
    const result = parseProject(JSON.parse(serializeProject(project)))
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.project).toEqual(project)
  })

  it('serializes with 2-space indent', () => {
    expect(serializeProject(createProject())).toContain('\n  "format": "cpred-netmap"')
  })
})

describe('cross-field rules', () => {
  it('rejects duplicate ids', () => {
    const p = fresh()
    const layer = p.scenes[0].map.layers[0]
    const token = createToken()
    layer.elements.push(token, { ...token })
    const text = errorsOf(p)
    expect(text).toContain('scenes[0].map.layers[0].elements[1].id')
    expect(text).toContain('powtórzony identyfikator')
  })

  it('rejects missing activeSceneId', () => {
    const p = fresh()
    p.activeSceneId = 'nope'
    expect(errorsOf(p)).toContain('activeSceneId: nie istnieje scena')
  })

  it('rejects a parent cycle', () => {
    const p = fresh()
    const root = p.scenes[0].net.floors[0]
    const a = createFloor(root.id)
    const b = createFloor(a.id)
    a.parentId = b.id
    p.scenes[0].net.floors.push(a, b)
    const text = errorsOf(p)
    expect(text).toContain('scenes[0].net.floors[1].parentId')
    expect(text).toContain('cykl')
  })

  it('rejects two root floors', () => {
    const p = fresh()
    p.scenes[0].net.floors.push(createFloor(null))
    const text = errorsOf(p)
    expect(text).toContain('scenes[0].net.floors[1].parentId')
    expect(text).toContain('tylko jedno piętro główne')
  })

  it('rejects a missing parent floor', () => {
    const p = fresh()
    p.scenes[0].net.floors.push(createFloor('ghost'))
    expect(errorsOf(p)).toContain('scenes[0].net.floors[1].parentId: nie istnieje piętro nadrzędne')
  })

  it('rejects an image with a missing asset', () => {
    const p = fresh()
    p.scenes[0].map.layers[0].elements.push({
      id: 'img1',
      type: 'image',
      x: 0,
      y: 0,
      rotation: 0,
      locked: false,
      hiddenFromPlayers: false,
      assetId: 'missing',
      width: 4,
      height: 4,
    })
    expect(errorsOf(p)).toContain('scenes[0].map.layers[0].elements[0].assetId: nie istnieje zasób')
  })

  it('rejects a card with a missing imageAssetId', () => {
    const p = fresh()
    const card = createCard('program', 'Sword')
    card.imageAssetId = 'missing'
    p.cards.push(card)
    expect(errorsOf(p)).toContain('cards[0].imageAssetId')
  })

  it('rejects a blackIce content whose card has the wrong type', () => {
    const p = fresh()
    const card = createCard('demon', 'Imp')
    p.cards.push(card)
    p.scenes[0].net.floors[0].contents.push({ id: 'c1', type: 'blackIce', cardId: card.id })
    const text = errorsOf(p)
    expect(text).toContain('scenes[0].net.floors[0].contents[0].cardId')
    expect(text).toContain('wymaga typu')
  })

  it('rejects a blackIce content whose card does not exist', () => {
    const p = fresh()
    p.scenes[0].net.floors[0].contents.push({ id: 'c1', type: 'blackIce', cardId: 'x' })
    expect(errorsOf(p)).toContain('contents[0].cardId: nie istnieje karta')
  })

  it('rejects device.nodeRef pointing to a non-controlNode', () => {
    const p = fresh()
    const floor = p.scenes[0].net.floors[0]
    floor.contents.push({ id: 'pw', type: 'password', dv: 8 })
    p.scenes[0].map.layers[0].elements.push(
      createDevice({ nodeRef: { floorId: floor.id, contentId: 'pw' } }),
    )
    const text = errorsOf(p)
    expect(text).toContain('scenes[0].map.layers[0].elements[0].nodeRef.contentId')
    expect(text).toContain('węzłem kontrolnym')
  })

  it('accepts device.nodeRef pointing to a controlNode', () => {
    const p = fresh()
    const floor = p.scenes[0].net.floors[0]
    floor.contents.push({ id: 'cn', type: 'controlNode', dv: 8, name: '' })
    p.scenes[0].map.layers[0].elements.push(
      createDevice({ nodeRef: { floorId: floor.id, contentId: 'cn' } }),
    )
    expect(parseProject(p).ok).toBe(true)
  })

  it('rejects an unknown token archetype and accepts a custom one', () => {
    const p = fresh()
    p.scenes[0].map.layers[0].elements.push(createToken('enemy', { archetypeId: 'dragon' }))
    const text = errorsOf(p)
    expect(text).toContain('scenes[0].map.layers[0].elements[0].archetypeId')
    expect(text).toContain('nieznany archetyp')

    p.customArchetypes.push({
      id: 'dragon',
      name: 'Smok',
      shape: 'hexagon',
      icon: 'flame',
      color: '#ff0000',
    })
    expect(parseProject(p).ok).toBe(true)
  })

  it('parses archetype defaults with and without stance (old files)', () => {
    const p = fresh()
    const base = { id: 'a1', name: 'A', shape: 'hexagon' as const, icon: '', color: '#ff0000' }
    p.customArchetypes.push({ ...base, defaults: { hpMax: 5 } })
    expect(parseProject(p).ok).toBe(true)
    p.customArchetypes.push({ ...base, id: 'a2', defaults: { stance: 'custom', eyeHeightM: 2 } })
    expect(parseProject(p).ok).toBe(true)
  })

  it('rejects an encounter ref to a missing token', () => {
    const p = fresh()
    p.scenes[0].encounter.entries.push({
      id: 'e1',
      ref: { kind: 'token', tokenId: 'ghost' },
      initiative: 10,
      rez: null,
    })
    const text = errorsOf(p)
    expect(text).toContain('scenes[0].encounter.entries[0].ref.tokenId')
    expect(text).toContain('nie ma żetonu')
  })

  it('rejects an encounter ref to missing net content and a bad activeEntryId', () => {
    const p = fresh()
    const floor = p.scenes[0].net.floors[0]
    p.scenes[0].encounter.entries.push({
      id: 'e1',
      ref: { kind: 'netContent', floorId: floor.id, contentId: 'ghost' },
      initiative: 1,
      rez: { current: 5, max: 5 },
    })
    p.scenes[0].encounter.activeEntryId = 'zzz'
    const text = errorsOf(p)
    expect(text).toContain('entries[0].ref.contentId')
    expect(text).toContain('encounter.activeEntryId')
  })

  it('rejects reveal.floorIds referencing a missing floor', () => {
    const p = fresh()
    p.scenes[0].reveal.floorIds.push('ghost')
    expect(errorsOf(p)).toContain('scenes[0].reveal.floorIds[0]: nie istnieje piętro')
  })
})

describe('assets', () => {
  it('rejects svg assets', () => {
    const p = fresh()
    p.assets.a = { mime: 'image/svg+xml', dataUrl: 'data:image/svg+xml;base64,AAAA' } as never
    expect(errorsOf(p)).toContain('assets.a.mime')
  })

  it('rejects a dataUrl that does not match the mime', () => {
    const p = fresh()
    p.assets.a = { mime: 'image/png', dataUrl: 'data:image/jpeg;base64,AAAA' }
    const text = errorsOf(p)
    expect(text).toContain('assets.a.dataUrl')
    expect(text).toContain('niezgodność')
  })

  it('accepts a matching asset', () => {
    const p = fresh()
    p.assets.a = { mime: 'image/png', dataUrl: 'data:image/png;base64,AAAA' }
    expect(parseProject(p).ok).toBe(true)
  })
})

describe('schema strictness and formatting', () => {
  it('rejects unknown keys', () => {
    const raw = { ...fresh(), foo: 1 }
    expect(errorsOf(raw)).toContain('nieznane pola: foo')
  })

  it('reports nested type errors with a Polish message', () => {
    const raw = fresh() as unknown as Record<string, unknown>
    raw.name = 5
    expect(errorsOf(raw)).toContain('name: nieprawidłowy typ (oczekiwano: tekst)')
  })

  it('limits output to 20 lines plus a remainder line', () => {
    const p = fresh()
    for (let i = 0; i < 30; i++) p.scenes[0].reveal.floorIds.push(`ghost${i}`)
    const result = parseProject(p)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors).toHaveLength(21)
      expect(result.errors[20]).toBe('…i 10 więcej')
    }
  })
})

describe('migrate', () => {
  it('rejects a missing or foreign format', () => {
    for (const raw of [{}, { format: 'other', version: 1 }, null, [], 'x']) {
      const r = migrate(raw)
      expect(r).toEqual({ ok: false, error: 'To nie jest plik projektu CPRED Netmap.' })
    }
    expect(errorsOf({ version: 1 })).toContain('To nie jest plik projektu CPRED Netmap.')
  })

  it('rejects a newer version', () => {
    const text = errorsOf({ ...fresh(), version: 2 })
    expect(text).toBe('Plik pochodzi z nowszej wersji aplikacji (wersja 2).')
  })

  it('rejects a missing version', () => {
    expect(errorsOf({ format: 'cpred-netmap' })).toContain('numer wersji')
  })

  it('passes version 1 through', () => {
    expect(migrate(fresh()).ok).toBe(true)
  })
})

describe('parseProjectText', () => {
  it('handles invalid JSON', () => {
    expect(parseProjectText('{not json')).toEqual({
      ok: false,
      errors: ['Plik nie jest poprawnym JSON-em.'],
    })
  })

  it('rejects files over MAX_IMPORT_BYTES', () => {
    const result = parseProjectText('a'.repeat(MAX_IMPORT_BYTES + 1))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.errors[0]).toContain('za duży')
  })

  it('counts bytes, not characters, near the limit', () => {
    // 2-byte chars: character count under the limit, byte size over it
    const text = 'ł'.repeat(MAX_IMPORT_BYTES / 2 + 1)
    expect(text.length).toBeLessThan(MAX_IMPORT_BYTES)
    const result = parseProjectText(text)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.errors[0]).toContain('za duży')
  })

  it('parses a valid project text', () => {
    const result = parseProjectText(serializeProject(createProject('A')))
    expect(result.ok).toBe(true)
  })
})

describe('projectFileName', () => {
  it('transliterates Polish diacritics', () => {
    expect(projectFileName({ name: 'Żmija w Sieci' })).toBe('zmija-w-sieci.cpred.json')
    expect(projectFileName({ name: 'Łódź, ąęśćźńó!' })).toBe('lodz-aesczno.cpred.json')
  })

  it('falls back to "projekt" for empty or odd names', () => {
    expect(projectFileName({ name: '' })).toBe('projekt.cpred.json')
    expect(projectFileName({ name: '  !!! ' })).toBe('projekt.cpred.json')
    expect(projectFileName({ name: '日本語' })).toBe('projekt.cpred.json')
  })
})

describe('card currency', () => {
  it('rewrites the legacy eb unit to ed when parsing', async () => {
    const { cardSchema, normalizeCurrency } = await import('./schema/cards')
    expect(normalizeCurrency('10 000 eb')).toBe('10 000 ed')
    expect(normalizeCurrency('Webinar 5 EB')).toBe('Webinar 5 ed')
    const card = cardSchema.parse({
      id: 'c1', type: 'blackIce', name: 'Kruk', stats: {}, price: '50 eb', imageAssetId: null, source: 'book',
    })
    expect(card.price).toBe('50 ed')
  })
})
