import { describe, expect, it } from 'vitest'
import type { Floor, NetArchitecture } from '@/model'
import {
  bottomFloorId,
  buildTree,
  deepestLeaves,
  floorLabels,
  floorNumber,
  isLobbyFloor,
  layoutTree,
  subtreeIds,
} from './netTree'

const floor = (id: string, parentId: string | null): Floor => ({ id, parentId, contents: [] })
const net = (...floors: Floor[]): NetArchitecture => ({ difficulty: 'standard', floors })

/** 1 → 2 → 3 → (4, 4B → 5B) ; 4 → 5 */
const sample = net(
  floor('f1', null),
  floor('f2', 'f1'),
  floor('f3', 'f2'),
  floor('f4', 'f3'),
  floor('f4b', 'f3'),
  floor('f5', 'f4'),
  floor('f5b', 'f4b'),
)

describe('tree structure', () => {
  it('numbers floors by depth, the lobby root being 1', () => {
    const tree = buildTree(sample)
    expect(['f1', 'f2', 'f3', 'f4', 'f4b', 'f5b'].map((id) => floorNumber(tree, id))).toEqual([1, 2, 3, 4, 4, 5])
    expect(floorNumber(tree, 'nope')).toBe(0)
    expect(isLobbyFloor(tree, 'f2')).toBe(true)
    expect(isLobbyFloor(tree, 'f3')).toBe(false)
  })

  it('lists children in floors order and subtrees parents first', () => {
    const tree = buildTree(sample)
    expect(tree.children.get('f3')).toEqual(['f4', 'f4b'])
    expect(subtreeIds(tree, 'f3')).toEqual(['f3', 'f4', 'f5', 'f4b', 'f5b'])
  })

  it('finds the deepest leaves and the unique bottom', () => {
    const tree = buildTree(sample)
    expect(deepestLeaves(tree)).toEqual(['f5', 'f5b'])
    expect(bottomFloorId(tree)).toBeNull()
    const longer = buildTree(net(...sample.floors, floor('f6', 'f5')))
    expect(bottomFloorId(longer)).toBe('f6')
    expect(bottomFloorId(buildTree(net()))).toBeNull()
  })
})

describe('layoutTree', () => {
  it('keeps the trunk straight and puts branches to the right', () => {
    const layout = layoutTree(sample)
    const at = (id: string) => layout.nodes.find((n) => n.id === id)
    expect([at('f1')?.col, at('f2')?.col, at('f3')?.col, at('f4')?.col, at('f5')?.col]).toEqual([0, 0, 0, 0, 0])
    expect([at('f1')?.row, at('f2')?.row, at('f3')?.row, at('f4')?.row, at('f5')?.row]).toEqual([0, 1, 2, 3, 4])
    expect(at('f4b')).toMatchObject({ col: 1, row: 3 })
    expect(at('f5b')).toMatchObject({ col: 1, row: 4 })
    expect(layout.cols).toBe(2)
    expect(layout.rows).toBe(5)
  })

  it('never overlaps subtrees, whatever the shape', () => {
    const wide = net(
      floor('r', null),
      floor('a', 'r'),
      floor('b', 'a'),
      floor('c1', 'b'),
      floor('c2', 'b'),
      floor('c3', 'b'),
      floor('d1', 'c1'),
      floor('d2', 'c1'),
      floor('e', 'd1'),
      floor('x', 'c3'),
    )
    const layout = layoutTree(wide)
    const cells = layout.nodes.map((n) => `${n.col},${n.row}`)
    expect(new Set(cells).size).toBe(cells.length)
    const byId = new Map(layout.nodes.map((n) => [n.id, n]))
    // a child sits one row below its parent and never left of it
    for (const n of layout.nodes) {
      if (n.parentId === null) continue
      const parent = byId.get(n.parentId)
      expect(n.row).toBe((parent?.row ?? 0) + 1)
      expect(n.col).toBeGreaterThanOrEqual(parent?.col ?? 0)
    }
  })

  it('is deterministic and handles an empty architecture', () => {
    expect(layoutTree(sample)).toEqual(layoutTree(structuredClone(sample)))
    expect(layoutTree(net())).toEqual({ nodes: [], cols: 0, rows: 0 })
  })
})

describe('labels', () => {
  it('shows the number, plus a branch letter off the trunk', () => {
    const labels = floorLabels(sample)
    expect(labels.get('f1')).toBe('1')
    expect(labels.get('f4')).toBe('4')
    expect(labels.get('f4b')).toBe('4B')
    expect(labels.get('f5b')).toBe('5B')
  })

  it('gives every branch its own letter', () => {
    const tree = net(floor('r', null), floor('a', 'r'), floor('b', 'a'), floor('c1', 'b'), floor('c2', 'b'), floor('c3', 'b'), floor('d2', 'c2'))
    const labels = floorLabels(tree)
    expect([labels.get('c1'), labels.get('c2'), labels.get('c3'), labels.get('d2')]).toEqual(['4', '4B', '4C', '5B'])
  })
})
