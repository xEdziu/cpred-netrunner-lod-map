import { describe, expect, it } from 'vitest'
import {
  BUILT_IN_ARCHETYPES,
  createProject,
  createToken,
  parseProject,
  resolveArchetype,
  serializeProject,
  tokenElementSchema,
  type MapElement,
} from '@/model'

const base = { rotation: 0, locked: false, hiddenFromPlayers: false }

function projectWith(elements: unknown[]): unknown {
  const raw = JSON.parse(serializeProject(createProject('T'))) as { scenes: { map: { layers: { elements: unknown[] }[] } }[] }
  raw.scenes[0].map.layers[0].elements = elements
  return raw
}

describe('line of sight model', () => {
  it('parses an old file without occluder / stance fields and fills the token defaults', () => {
    const token = createToken('player', { id: 't' }) as Record<string, unknown>
    delete token.stance
    delete token.eyeHeightM
    const rect = { ...base, id: 'r', type: 'rect', x: 0, y: 0, width: 2, height: 2, stroke: '#ffffff', fill: null, strokeWidth: 0.1 }
    const result = parseProject(projectWith([token, rect]))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const [t, r] = result.project.scenes[0].map.layers[0].elements as MapElement[]
    expect(t.type === 'token' && t.stance).toBe('standing')
    expect(t.type === 'token' && t.eyeHeightM).toBeNull()
    // absent occluder stays absent = does not block
    expect(r.type === 'rect' && r.occluder).toBeFalsy()
  })

  it('accepts occluders on rect, ellipse, line and area and round-trips them', () => {
    const elements = [
      { ...base, id: 'r', type: 'rect', x: 0, y: 0, width: 2, height: 2, stroke: '#ffffff', fill: null, strokeWidth: 0.1, occluder: { heightM: null } },
      { ...base, id: 'e', type: 'ellipse', x: 0, y: 0, radiusX: 1, radiusY: 1, stroke: '#ffffff', fill: null, strokeWidth: 0.1, occluder: { heightM: 2 } },
      { ...base, id: 'l', type: 'line', x: 0, y: 0, points: [0, 0, 3, 0], stroke: '#ffffff', strokeWidth: 0.25, dashed: false, closed: false, fill: null, occluder: { heightM: 1 } },
      { ...base, id: 'a', type: 'area', x: 0, y: 0, label: '', kind: 'cover', color: '#c9a227', pattern: 'hatched', geometry: { shape: 'circle', radius: 1 }, occluder: { heightM: 0.5 } },
    ]
    const result = parseProject(projectWith(elements))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const again = parseProject(JSON.parse(serializeProject(result.project)))
    expect(again.ok && again.project.scenes[0].map.layers[0].elements).toEqual(result.project.scenes[0].map.layers[0].elements)
  })

  it('rejects non-positive and absurd heights', () => {
    const rect = (occluder: unknown) => ({ ...base, id: 'r', type: 'rect', x: 0, y: 0, width: 2, height: 2, stroke: '#ffffff', fill: null, strokeWidth: 0.1, occluder })
    expect(parseProject(projectWith([rect({ heightM: 0 })])).ok).toBe(false)
    expect(parseProject(projectWith([rect({ heightM: 101 })])).ok).toBe(false)
    expect(parseProject(projectWith([rect({ heightM: -1 })])).ok).toBe(false)
  })

  it('validates stance and eye height of tokens', () => {
    const token = createToken('enemy', { id: 't' })
    expect(tokenElementSchema.safeParse({ ...token, stance: 'prone' }).success).toBe(true)
    expect(tokenElementSchema.safeParse({ ...token, stance: 'flying' }).success).toBe(false)
    expect(tokenElementSchema.safeParse({ ...token, stance: 'custom', eyeHeightM: 5 }).success).toBe(true)
    expect(tokenElementSchema.safeParse({ ...token, eyeHeightM: 0 }).success).toBe(false)
  })

  it('gives the built-in drone a custom 3 m eye height', () => {
    expect(BUILT_IN_ARCHETYPES.find((a) => a.id === 'drone')?.defaults).toMatchObject({ stance: 'custom', eyeHeightM: 3 })
    expect(resolveArchetype(createProject(), 'drone').defaults.stance).toBe('custom')
  })
})
