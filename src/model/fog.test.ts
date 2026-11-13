import { describe, expect, it } from 'vitest'
import { createProject, createToken, parseProject } from '@/model'
import type { Project } from '@/model'

function errorsOf(raw: unknown): string {
  const result = parseProject(raw)
  expect(result.ok).toBe(false)
  return result.ok ? '' : result.errors.join('\n')
}

const fresh = (): Project => structuredClone(createProject('Test'))

describe('reveal.fog (presentation fields)', () => {
  it('a new scene has the additive defaults', () => {
    expect(fresh().scenes[0].reveal.fog).toEqual({
      enabled: false,
      reveals: [],
      hides: [],
      lineOfSight: true,
      sightTokenIds: null,
    })
  })

  it('parses an old file without hides / lineOfSight / sightTokenIds (defaults applied)', () => {
    const old = JSON.parse(JSON.stringify(fresh())) as { scenes: { reveal: { fog: Record<string, unknown> } }[] }
    old.scenes[0].reveal.fog = { enabled: true, reveals: [{ id: 'r', points: [0, 0, 4, 0, 4, 4] }] }
    const result = parseProject(old)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.project.scenes[0].reveal.fog).toEqual({
        enabled: true,
        reveals: [{ id: 'r', points: [0, 0, 4, 0, 4, 4] }],
        hides: [],
        lineOfSight: true,
        sightTokenIds: null,
      })
    }
  })

  it('round-trips hides, lineOfSight and sightTokenIds', () => {
    const p = fresh()
    const token = createToken('player', { id: 'pl' })
    p.scenes[0].map.layers[0].elements.push(token)
    p.scenes[0].reveal.fog = {
      enabled: true,
      reveals: [],
      hides: [{ id: 'h', points: [0, 0, 4, 0, 4, 4] }],
      lineOfSight: false,
      sightTokenIds: ['pl'],
    }
    const result = parseProject(JSON.parse(JSON.stringify(p)))
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.project).toEqual(p)
  })

  it('rejects a hidden region with fewer than three points', () => {
    const p = fresh()
    p.scenes[0].reveal.fog.hides.push({ id: 'h', points: [0, 0, 1, 1] })
    expect(errorsOf(p)).toContain('hides')
  })

  it('rejects sightTokenIds that do not point at a token of the scene (Polish message)', () => {
    const p = fresh()
    p.scenes[0].reveal.fog.sightTokenIds = ['ghost']
    expect(errorsOf(p)).toContain('scenes[0].reveal.fog.sightTokenIds[0]: na mapie sceny nie ma żetonu')
  })

  it('accepts sightTokenIds of a token inside a group', () => {
    const p = fresh()
    const token = createToken('player', { id: 'deep' })
    p.scenes[0].map.layers[0].elements.push({
      id: 'g',
      type: 'group',
      name: '',
      x: 0,
      y: 0,
      rotation: 0,
      locked: false,
      hiddenFromPlayers: false,
      children: [token],
    })
    p.scenes[0].reveal.fog.sightTokenIds = ['deep']
    expect(parseProject(p).ok).toBe(true)
  })
})
