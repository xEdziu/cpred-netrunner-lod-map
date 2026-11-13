import { describe, expect, it } from 'vitest'
import {
  createAccessPoint,
  createDevice,
  createProject,
  createToken,
  type Floor,
  type FloorContent,
  type MapElement,
  type NetArchitecture,
  type TacticalMap,
} from '@/model'
import {
  allDevices,
  controlNodeLabel,
  controlNodes,
  devicesOfNode,
  linkCandidates,
  linkCounts,
  nodeLabel,
  occupiedAccessPoints,
  tokensInRange,
} from './links'

const node = (id: string, dv = 8, name = ''): FloorContent => ({ id, type: 'controlNode', dv, name })
const floor = (id: string, parentId: string | null, contents: FloorContent[] = []): Floor => ({ id, parentId, contents })

/** r(1) -> a(2) -> b(3) -> (c(4) | e(4B)) */
const net = (): NetArchitecture => ({
  difficulty: 'standard',
  floors: [
    floor('r', null, [node('n1', 6, 'Brama')]),
    floor('a', 'r'),
    floor('b', 'a', [{ id: 'pw', type: 'password', dv: 8 }, node('n3')]),
    floor('c', 'b'),
    floor('e', 'b', [node('n4b', 10)]),
  ],
})

const group = (id: string, x: number, y: number, rotation: number, children: MapElement[]): MapElement => ({
  id,
  type: 'group',
  x,
  y,
  rotation,
  locked: false,
  hiddenFromPlayers: false,
  name: '',
  children,
})

function mapOf(elements: MapElement[], hidden: MapElement[] = []): TacticalMap {
  const map = structuredClone(createProject('T').scenes[0].map)
  map.layers[0].elements = elements
  map.layers.push({ id: 'L2', name: 'Ukryta', visible: false, locked: false, elements: hidden })
  return map
}

describe('controlNodes', () => {
  it('lists the nodes in tree order with floor labels', () => {
    expect(controlNodes(net()).map((n) => [n.contentId, n.floorLabel, n.dv, n.name])).toEqual([
      ['n1', '1', 6, 'Brama'],
      ['n3', '3', 8, ''],
      ['n4b', '4B', 10, ''],
    ])
  })

  it('is empty without control nodes', () => {
    expect(controlNodes({ difficulty: 'standard', floors: [floor('r', null, [{ id: 'x', type: 'note', text: '' }])] })).toEqual([])
  })

  it('still lists nodes of floors the layout cannot reach', () => {
    const cyclic: NetArchitecture = {
      difficulty: 'standard',
      floors: [floor('p', 'q', [node('np')]), floor('q', 'p', [node('nq')])],
    }
    expect(controlNodes(cyclic).map((n) => n.contentId).sort()).toEqual(['np', 'nq'])
  })
})

describe('labels', () => {
  it('formats floor, kind, DV and name', () => {
    const [first, second] = controlNodes(net())
    expect(controlNodeLabel(first)).toBe('Piętro 1 · Węzeł kontrolny PT 6 – Brama')
    expect(controlNodeLabel(second)).toBe('Piętro 3 · Węzeł kontrolny PT 8')
  })

  it('resolves a reference and gives null for null or dangling ones', () => {
    expect(nodeLabel(net(), { floorId: 'e', contentId: 'n4b' })).toBe('Piętro 4B · Węzeł kontrolny PT 10')
    expect(nodeLabel(net(), null)).toBeNull()
    expect(nodeLabel(net(), { floorId: 'e', contentId: 'gone' })).toBeNull()
    expect(nodeLabel(net(), { floorId: 'gone', contentId: 'n4b' })).toBeNull()
    // a password is not a control node
    expect(nodeLabel(net(), { floorId: 'b', contentId: 'pw' })).toBeNull()
  })
})

describe('devicesOfNode', () => {
  it('finds linked devices at layer level and inside groups with absolute positions', () => {
    const ref = { floorId: 'b', contentId: 'n3' }
    const map = mapOf([
      createDevice({ id: 'd1', x: 1, y: 2, nodeRef: ref }),
      group('g', 10, 0, 90, [createDevice({ id: 'd2', x: 2, y: 0, nodeRef: ref })]),
      createDevice({ id: 'd3', x: 5, y: 5, nodeRef: { floorId: 'r', contentId: 'n1' } }),
      createDevice({ id: 'd4', x: 6, y: 6 }),
    ])
    const found = devicesOfNode(map, 'n3')
    expect(found.map((d) => d.el.id)).toEqual(['d1', 'd2'])
    expect(found[0].abs).toMatchObject({ x: 1, y: 2 })
    // a child at (2, 0) of a group at (10, 0) rotated 90 degrees clockwise lands at (10, 2)
    expect(found[1].abs.x).toBeCloseTo(10, 6)
    expect(found[1].abs.y).toBeCloseTo(2, 6)
    expect(allDevices(map)).toHaveLength(4)
    expect([...linkCounts(map)]).toEqual([
      ['n3', 2],
      ['n1', 1],
    ])
  })
})

describe('linkCandidates', () => {
  it('offers unlinked devices and ones linked elsewhere, not those already on the node', () => {
    const map = mapOf([
      createDevice({ id: 'mine', label: 'Kamera 1', nodeRef: { floorId: 'b', contentId: 'n3' } }),
      createDevice({ id: 'free', kind: 'door' }),
      createDevice({ id: 'other', label: 'Wieża', kind: 'turret', nodeRef: { floorId: 'e', contentId: 'n4b' } }),
    ])
    expect(linkCandidates(map, net(), 'n3')).toEqual([
      { id: 'free', kind: 'door', name: 'Drzwi', linkedFloorLabel: null },
      { id: 'other', kind: 'turret', name: 'Wieża', linkedFloorLabel: '4B' },
    ])
  })
})

describe('tokensInRange', () => {
  it('includes a token exactly at the range and excludes one just beyond', () => {
    const map = mapOf([
      createAccessPoint({ id: 'ap', x: 0, y: 0, rangeM: 6 }),
      createToken('player', { id: 'edge', x: 6, y: 0, label: 'Brzeg' }),
      createToken('player', { id: 'out', x: 6.01, y: 0 }),
      createToken('enemy', { id: 'near', x: 3, y: 4, label: 'Blisko' }),
    ])
    expect(tokensInRange(map, 'ap').map((t) => t.el.id)).toEqual(['near', 'edge'])
    const wide = mapOf([createAccessPoint({ id: 'ap', rangeM: 8 }), createToken('player', { id: 'far', x: 7.9, y: 0 })])
    expect(tokensInRange(wide, 'ap').map((t) => t.el.id)).toEqual(['far'])
  })

  it('uses absolute positions of grouped tokens and access points (rotated parent)', () => {
    // inside a group rotated by 90 degrees everything keeps its mutual distance
    const map = mapOf([
      group('g', 10, 0, 90, [
        createAccessPoint({ id: 'ap', x: 0, y: 0, rangeM: 6 }),
        createToken('player', { id: 'in', x: 0, y: 5.9 }),
        createToken('player', { id: 'out', x: 0, y: 6.1 }),
      ]),
    ])
    expect(tokensInRange(map, 'ap').map((t) => t.el.id)).toEqual(['in'])
    // a token on the layer level against an access point inside the rotated group:
    // the grouped point (0, 0) sits at world (10, 0); the token at world (4.1, 0) is 5.9 m away
    const mixed = mapOf([
      group('g', 10, 0, 90, [createAccessPoint({ id: 'ap', x: 0, y: 0, rangeM: 6 })]),
      createToken('player', { id: 'layer', x: 4.1, y: 0 }),
      createToken('player', { id: 'far', x: 3.9, y: 0 }),
    ])
    expect(tokensInRange(mixed, 'ap').map((t) => t.el.id)).toEqual(['layer'])
    // and a token inside the rotated group: local (0, 5.9) -> world (10 - 5.9, 0) = (4.1, 0)
    const grouped = mapOf([
      createAccessPoint({ id: 'ap', x: 10, y: 0, rangeM: 6 }),
      group('g', 10, 0, 90, [createToken('player', { id: 'grouped', x: 0, y: 5.9 })]),
    ])
    expect(tokensInRange(grouped, 'ap').map((t) => t.el.id)).toEqual(['grouped'])
  })

  it('ignores tokens on hidden layers and non access points', () => {
    const map = mapOf([createAccessPoint({ id: 'ap' }), createDevice({ id: 'dev' })], [createToken('player', { id: 'ghost', x: 1, y: 0 })])
    expect(tokensInRange(map, 'ap')).toEqual([])
    expect(tokensInRange(map, 'dev')).toEqual([])
    expect(tokensInRange(map, 'missing')).toEqual([])
  })

  it('lists occupied access points in one pass', () => {
    const map = mapOf([
      createAccessPoint({ id: 'a1', x: 0, y: 0 }),
      createAccessPoint({ id: 'a2', x: 50, y: 0 }),
      createToken('player', { id: 't', x: 2, y: 0 }),
    ])
    const occupied = occupiedAccessPoints(map)
    expect(occupied.map((o) => o.ap.el.id)).toEqual(['a1'])
    expect(occupied[0].tokens.map((t) => t.el.id)).toEqual(['t'])
  })
})
