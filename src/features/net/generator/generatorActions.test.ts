import { beforeEach, describe, expect, it } from 'vitest'
import { createCard, createDevice, createProject, projectSchema } from '@/model'
import type { Floor, FloorContent, Project, Scene } from '@/model'
import { useCyberdeckStore } from '@/store/cyberdeckStore'
import { useProjectStore } from '@/store/projectStore'
import { BOOK_CARDS } from '../../cyberdeck/seedCards'
import { applyGeneratedArchitecture, rerollFloor } from '../netActions'
import { buildTree } from '../netTree'
import { generateArchitecture } from './generate'
import { itemsKey, type GenItem } from './tables'

const project = (): Project => useProjectStore.getState().project as Project
const scene = (): Scene => project().scenes[0]
const steps = () => useProjectStore.temporal.getState().pastStates.length
const f = (id: string, parentId: string | null, contents: FloorContent[] = []): Floor => ({ id, parentId, contents })

beforeEach(() => {
  const p = createProject('Test')
  p.scenes[0].net.floors = [f('r', null), f('a', 'r'), f('b', 'a')]
  useProjectStore.setState({ project: p, status: 'ready' })
  useProjectStore.temporal.getState().clear()
  useCyberdeckStore.setState({ cards: [], status: 'ready' })
})

function withReferences(): void {
  useProjectStore.getState().updateProject((d) => {
    const s = d.scenes[0]
    s.net.floors.find((x) => x.id === 'b')?.contents.push({ id: 'node', type: 'controlNode', dv: 8, name: 'X' })
    s.reveal.floorIds = ['a', 'b']
    s.encounter.entries.push({
      id: 'en',
      ref: { kind: 'netContent', floorId: 'b', contentId: 'node' },
      initiative: 3,
      rez: { current: 1, max: 1 },
    })
    s.encounter.activeEntryId = 'en'
    s.map.layers[0].elements.push(createDevice({ id: 'dev', nodeRef: { floorId: 'b', contentId: 'node' } }))
  })
  useProjectStore.temporal.getState().clear()
}

describe('applyGeneratedArchitecture', () => {
  it('replaces the architecture in one undo step and keeps the project valid', () => {
    withReferences()
    const generated = generateArchitecture({ seed: 'apply', difficulty: 'advanced' })
    const before = steps()
    expect(applyGeneratedArchitecture(generated, { replace: true })).toBe(true)
    expect(steps()).toBe(before + 1)
    expect(projectSchema.safeParse(project()).success).toBe(true)
    expect(scene().net.difficulty).toBe('advanced')
    expect(scene().net.floors.map((x) => x.id)).toEqual(generated.net.floors.map((x) => x.id))
    expect(scene().reveal.floorIds).toEqual([])
    expect(scene().encounter.entries).toEqual([])
    expect(scene().encounter.activeEntryId).toBeNull()
    const dev = scene().map.layers[0].elements.find((e) => e.id === 'dev')
    expect(dev?.type === 'device' && dev.nodeRef).toBeNull()

    useProjectStore.temporal.getState().undo()
    expect(scene().net.floors.map((x) => x.id)).toEqual(['r', 'a', 'b'])
    expect(scene().encounter.entries).toHaveLength(1)
  })

  it('refuses to overwrite a non-empty architecture without replace, and works on an empty one', () => {
    const generated = generateArchitecture({ seed: 'x', difficulty: 'basic' })
    const before = steps()
    expect(applyGeneratedArchitecture(generated, { replace: false })).toBe(false)
    expect(steps()).toBe(before)
    useProjectStore.getState().updateProject((d) => {
      d.scenes[0].net.floors = []
    })
    expect(applyGeneratedArchitecture(generated, { replace: false })).toBe(true)
  })

  it('copies every used card once, from the seed when the library lacks it', () => {
    const generated = generateArchitecture({ seed: 'cards', difficulty: 'standard', floors: 18 })
    expect(generated.cardIds.length).toBeGreaterThan(0)
    applyGeneratedArchitecture(generated, { replace: true })
    const ids = project().cards.map((c) => c.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of generated.cardIds) {
      const copy = project().cards.find((c) => c.id === id)
      expect(copy?.type).toBe('blackIce')
      expect(copy?.name).toBe(BOOK_CARDS.find((b) => b.id === id)?.name)
    }
    applyGeneratedArchitecture(generated, { replace: true })
    expect(project().cards).toHaveLength(generated.cardIds.length)
  })

  it('takes the card from the library when it is there and visible', () => {
    const generated = generateArchitecture({ seed: 'cards', difficulty: 'standard', floors: 18 })
    const id = generated.cardIds[0]
    const edited = {
      ...BOOK_CARDS.find((b) => b.id === id)!,
      name: 'Zmieniony',
    }
    useCyberdeckStore.setState({ cards: [edited] })
    applyGeneratedArchitecture(generated, { replace: true })
    expect(project().cards.find((c) => c.id === id)?.name).toBe('Zmieniony')
    // hidden: back to the seed
    useCyberdeckStore.setState({ cards: [{ ...edited, hidden: true }] })
    useProjectStore.getState().updateProject((d) => {
      d.cards = []
    })
    applyGeneratedArchitecture(generated, { replace: true })
    expect(project().cards.find((c) => c.id === id)?.name).toBe(BOOK_CARDS.find((b) => b.id === id)?.name)
  })
})

describe('rerollFloor', () => {
  function applyGenerated(seed = 'reroll'): void {
    applyGeneratedArchitecture(generateArchitecture({ seed, difficulty: 'standard' }), { replace: true })
    useProjectStore.temporal.getState().clear()
  }

  it('re-rolls one floor in one undo step, leaving the others untouched', () => {
    applyGenerated()
    const floors = scene().net.floors
    const target = floors[floors.length - 1]
    const others = floors.filter((x) => x.id !== target.id).map((x) => JSON.stringify(x.contents))
    const before = steps()
    const out = rerollFloor(target.id, 'seed-a')
    expect(out).not.toBeNull()
    expect(out?.log).toMatch(/^Piętro \d+B?: 3k6 = /)
    expect(steps()).toBe(before + 1)
    expect(projectSchema.safeParse(project()).success).toBe(true)
    expect(scene().net.floors.filter((x) => x.id !== target.id).map((x) => JSON.stringify(x.contents))).toEqual(others)
    expect(scene().net.floors.find((x) => x.id === target.id)?.contents.length).toBeGreaterThan(0)
    useProjectStore.temporal.getState().undo()
    expect(JSON.stringify(scene().net.floors.find((x) => x.id === target.id)?.contents)).toBe(JSON.stringify(target.contents))
  })

  it('is deterministic for the same seed and uses the lobby table on floors 1-2', () => {
    applyGenerated()
    const rootId = buildTree(scene().net).roots[0]
    const norm = () =>
      JSON.stringify(scene().net.floors.find((x) => x.id === rootId)?.contents.map((c) => ({ ...c, id: '' })))
    const out = rerollFloor(rootId, 'lobby-seed')
    expect(out?.log).toMatch(/^Piętro 1: 1k6 = /)
    const first = norm()
    useProjectStore.temporal.getState().undo()
    rerollFloor(rootId, 'lobby-seed')
    expect(norm()).toBe(first)
  })

  it('avoids passwords and Black ICE results present elsewhere', () => {
    const keyOf = (c: FloorContent[]) => {
      const items: GenItem[] = []
      for (const x of c) {
        if (x.type === 'password') items.push({ kind: 'password', dv: x.dv })
        else if (x.type === 'blackIce') items.push({ kind: 'ice', cardId: x.cardId })
      }
      return itemsKey(items)
    }
    for (let i = 0; i < 40; i++) {
      applyGenerated(`avoid-${i}`)
      const floors = scene().net.floors
      const target = floors[floors.length - 1]
      rerollFloor(target.id, `s-${i}`)
      const after = scene().net.floors
      const mine = after.find((x) => x.id === target.id)?.contents ?? []
      const unique = mine.some((c) => c.type === 'password' || c.type === 'blackIce')
      if (unique) {
        for (const other of after.filter((x) => x.id !== target.id)) {
          const otherUnique = other.contents.some((c) => c.type === 'password' || c.type === 'blackIce')
          if (otherUnique) expect(keyOf(other.contents)).not.toBe(keyOf(mine))
        }
      }
    }
  })

  it('keeps notes and Demons, drops dangling references of the old contents', () => {
    useProjectStore.getState().updateProject((d) => {
      const s = d.scenes[0]
      d.cards.push({ ...createCard('demon', 'Diablik'), id: 'dm' })
      s.net.floors = [
        f('r', null),
        f('a', 'r'),
        f('b', 'a', [
          { id: 'old', type: 'password', dv: 8 },
          { id: 'nt', type: 'note', text: 'x' },
          { id: 'dmc', type: 'demon', cardId: 'dm' },
        ]),
      ]
      s.encounter.entries.push({
        id: 'en',
        ref: { kind: 'netContent', floorId: 'b', contentId: 'old' },
        initiative: 1,
        rez: { current: 1, max: 1 },
      })
    })
    rerollFloor('b', 'keep')
    const contents = scene().net.floors.find((x) => x.id === 'b')?.contents ?? []
    expect(contents.some((c) => c.id === 'nt')).toBe(true)
    expect(contents.some((c) => c.id === 'dmc')).toBe(true)
    expect(contents.some((c) => c.id === 'old')).toBe(false)
    expect(scene().encounter.entries).toEqual([])
    expect(projectSchema.safeParse(project()).success).toBe(true)
  })

  it('returns null for an unknown floor', () => {
    const before = steps()
    expect(rerollFloor('nope')).toBeNull()
    expect(steps()).toBe(before)
  })
})
