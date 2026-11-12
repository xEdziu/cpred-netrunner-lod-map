import { describe, expect, it } from 'vitest'
import {
  cloneWithNewIds,
  collectElements,
  countLeaves,
  createDevice,
  createProject,
  createToken,
  findElementPath,
  flattenElements,
  mapElementsDeep,
  newId,
  parseProject,
  removeDeep,
  toAbsolute,
  toLocalDelta,
  toRelative,
  walkElements,
  type GroupElement,
  type ImageElement,
  type MapElement,
  type Project,
  type RectElement,
} from '@/model'

const rect = (x: number, y: number, over: Partial<RectElement> = {}): RectElement => ({
  id: newId(),
  type: 'rect',
  x,
  y,
  rotation: 0,
  locked: false,
  hiddenFromPlayers: false,
  width: 2,
  height: 1,
  stroke: '#ffffff',
  fill: null,
  strokeWidth: 0.1,
  ...over,
})

const group = (children: MapElement[], over: Partial<GroupElement> = {}): GroupElement => ({
  id: newId(),
  type: 'group',
  x: 0,
  y: 0,
  rotation: 0,
  locked: false,
  hiddenFromPlayers: false,
  name: '',
  children,
  ...over,
})

function projectWith(...elements: MapElement[]): Project {
  const project = structuredClone(createProject('Test'))
  project.scenes[0].map.layers[0].elements.push(...elements)
  return project
}

describe('group schema', () => {
  it('parses nested groups and keeps them unchanged on a round trip', () => {
    const inner = group([rect(1, 1), rect(2, 2)], { name: 'Wnętrze', x: 3, y: 4, rotation: 90 })
    const outer = group([inner, rect(0, 0)], { name: 'Budynek' })
    const result = parseProject(JSON.parse(JSON.stringify(projectWith(outer))))
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.project.scenes[0].map.layers[0].elements[0]).toEqual(outer)
  })

  it('still parses a project without any group (old files)', () => {
    expect(parseProject(createProject()).ok).toBe(true)
  })

  it('applies defaults and rejects empty groups and unknown keys', () => {
    const raw = JSON.parse(JSON.stringify(projectWith(group([rect(0, 0)]))))
    const el = raw.scenes[0].map.layers[0].elements[0]
    delete el.name
    delete el.rotation
    const ok = parseProject(raw)
    expect(ok.ok).toBe(true)
    if (ok.ok) {
      const parsed = ok.project.scenes[0].map.layers[0].elements[0] as GroupElement
      expect(parsed.name).toBe('')
      expect(parsed.rotation).toBe(0)
    }
    expect(parseProject(projectWith(group([]))).ok).toBe(false)
    expect(parseProject({ ...raw, scenes: [{ ...raw.scenes[0], map: { ...raw.scenes[0].map, layers: [{ ...raw.scenes[0].map.layers[0], elements: [{ ...el, extra: 1 }] }] } }] }).ok).toBe(false)
  })
})

describe('cross-field rules see nested elements', () => {
  it('accepts an encounter entry pointing at a token inside a group', () => {
    const token = createToken('enemy')
    const p = projectWith(group([rect(0, 0), group([token])]))
    p.scenes[0].encounter.entries.push({
      id: newId(),
      ref: { kind: 'token', tokenId: token.id },
      initiative: 5,
      rez: null,
    })
    expect(parseProject(p).ok).toBe(true)
  })

  it('rejects an encounter entry for a token that is not on the map', () => {
    const p = projectWith(group([rect(0, 0), rect(1, 1)]))
    p.scenes[0].encounter.entries.push({
      id: newId(),
      ref: { kind: 'token', tokenId: newId() },
      initiative: 5,
      rez: null,
    })
    expect(parseProject(p).ok).toBe(false)
  })

  it('reports a missing asset of a nested image with its path', () => {
    const image: ImageElement = { ...rect(0, 0), type: 'image', assetId: newId() } as unknown as ImageElement
    const result = parseProject(projectWith(group([rect(0, 0), image])))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.errors.join('\n')).toContain('elements[0].children[1].assetId')
  })

  it('validates the nodeRef of a nested device', () => {
    const device = createDevice()
    device.nodeRef = { floorId: newId(), contentId: newId() }
    const result = parseProject(projectWith(group([device, rect(0, 0)])))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.errors.join('\n')).toContain('children[0].nodeRef')
  })

  it('rejects an id used both inside and outside a group', () => {
    const a = rect(0, 0)
    const result = parseProject(projectWith(a, group([{ ...a }, rect(1, 1)])))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.errors.join('\n')).toContain('powtórzony identyfikator')
  })
})

describe('transforms', () => {
  it('toRelative inverts toAbsolute for rotated parents', () => {
    const parent = { x: 5, y: -3, rotation: 37 }
    const local = { x: 2.5, y: 1.25, rotation: 20 }
    const abs = toAbsolute(parent, local)
    const back = toRelative(parent, abs)
    expect(back.x).toBeCloseTo(local.x, 9)
    expect(back.y).toBeCloseTo(local.y, 9)
    expect(back.rotation).toBeCloseTo(local.rotation, 9)
  })

  it('rotates by 90 degrees clockwise (y axis down)', () => {
    const abs = toAbsolute({ x: 10, y: 10, rotation: 90 }, { x: 1, y: 0, rotation: 0 })
    expect(abs.x).toBeCloseTo(10)
    expect(abs.y).toBeCloseTo(11)
  })

  it('converts a world delta into the frame of a rotated parent', () => {
    const d = toLocalDelta(90, 0, 1)
    expect(d.x).toBeCloseTo(1)
    expect(d.y).toBeCloseTo(0)
  })
})

describe('tree walkers', () => {
  const leafA = rect(1, 0)
  const leafB = rect(0, 2)
  const inner = group([leafB], { x: 10, y: 0 })
  const outer = group([leafA, inner], { x: 100, y: 100, rotation: 90 })
  const loose = rect(7, 7)
  const map = { layers: [{ id: 'l1', name: 'A', visible: true, locked: false, elements: [loose, outer] }] }

  it('walks parents before children with ancestor paths', () => {
    const seen: string[] = []
    walkElements(map.layers[0].elements, (el, path) => {
      seen.push(`${el.id}:${path.length}`)
    })
    expect(seen).toEqual([loose.id, outer.id, leafA.id, inner.id, leafB.id].map((id, i) => `${id}:${[0, 0, 1, 1, 2][i]}`))
  })

  it('skips the children when the visitor returns false', () => {
    const ids: string[] = []
    walkElements(map.layers[0].elements, (el) => {
      ids.push(el.id)
      if (el.id === outer.id) return false
    })
    expect(ids).toEqual([loose.id, outer.id])
  })

  it('flattens with absolute transforms and finds nested ids', () => {
    const flat = flattenElements(map)
    expect(flat).toHaveLength(5)
    const found = findElementPath({ map }, leafB.id)
    expect(found?.path).toEqual([outer.id, inner.id])
    // inner origin: outer (100,100, rot 90) + (10,0) -> (100,110); leafB (0,2) rotated 90 -> (-2,0)
    expect(found?.abs.x).toBeCloseTo(98)
    expect(found?.abs.y).toBeCloseTo(110)
    expect(found?.abs.rotation).toBeCloseTo(90)
    expect(findElementPath(map, 'nope')).toBeUndefined()
  })

  it('collects and counts nested elements', () => {
    expect(collectElements(map, (e) => e.type === 'rect')).toHaveLength(3)
    expect(countLeaves(map.layers[0].elements)).toBe(3)
  })

  it('flags descendants of a locked group', () => {
    const locked = group([rect(0, 0), rect(1, 1)], { locked: true })
    const flat = flattenElements({ layers: [{ id: 'l', name: 'l', visible: true, locked: false, elements: [locked] }] })
    expect(flat.map((x) => x.ancestorLocked)).toEqual([false, true, true])
  })
})

describe('mapElementsDeep / removeDeep / cloneWithNewIds', () => {
  it('returns the same references when nothing changes', () => {
    const list = [group([rect(0, 0), rect(1, 1)])]
    expect(mapElementsDeep(list, (e) => e)).toBe(list)
  })

  it('maps nested elements immutably', () => {
    const a = rect(0, 0)
    const g = group([a, rect(1, 1)])
    const out = mapElementsDeep([g], (e) => (e.id === a.id ? { ...e, x: 9 } : e))
    expect((out[0] as GroupElement).children[0].x).toBe(9)
    expect(a.x).toBe(0)
    expect(g.children[0].x).toBe(0)
  })

  it('removes at any depth, reports transforms and prunes emptied groups', () => {
    const only = rect(0, 0)
    const keep = rect(5, 5)
    const emptied = group([only], { x: 3, y: 4 })
    const tree = [emptied, group([keep, rect(1, 1)])]
    const out = removeDeep(tree, new Set([only.id]))
    expect(out.elements).toHaveLength(1)
    expect(out.removed[0].el.id).toBe(only.id)
    expect(out.removed[0].parent).toEqual({ x: 3, y: 4, rotation: 0 })
    expect(out.removed[0].path).toEqual([emptied.id])
    expect(removeDeep(tree, new Set(['none'])).elements).toBe(tree)
  })

  it('removes a whole group with its descendants', () => {
    const g = group([rect(0, 0), rect(1, 1)])
    const out = removeDeep([g, rect(2, 2)], new Set([g.id]))
    expect(out.elements).toHaveLength(1)
    expect(out.removed).toHaveLength(1)
  })

  it('clones with unique ids everywhere and unlinks devices', () => {
    const device = createDevice()
    device.nodeRef = { floorId: 'f', contentId: 'c' }
    const original = group([rect(0, 0), group([device, createToken()])])
    const copy = cloneWithNewIds(original) as GroupElement
    const ids = (el: MapElement): string[] => [el.id, ...(el.type === 'group' ? el.children.flatMap(ids) : [])]
    const all = [...ids(original), ...ids(copy)]
    expect(new Set(all).size).toBe(all.length)
    const copiedDevice = (copy.children[1] as GroupElement).children[0]
    expect(copiedDevice.type === 'device' && copiedDevice.nodeRef).toBeNull()
    expect(device.nodeRef).not.toBeNull()
  })
})
