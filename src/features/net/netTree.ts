import type { Floor, NetArchitecture } from '@/model'

/**
 * Pure structure of the NET architecture: depth / floor numbers, sibling order, the tidy vertical
 * layout and the branch letters. The tree lives in `net.floors`: `parentId` links, sibling order =
 * order in the array. Lobby = floors 1 and 2 (they may not branch).
 */

/** Floors numbered up to this are the Lobby (floor 1 = root). */
export const LOBBY_FLOORS = 2

export interface NetTree {
  byId: Map<string, Floor>
  roots: string[]
  /** Children in `floors` order. */
  children: Map<string, string[]>
  /** Root = 0. Floors unreachable from a root (invalid data) are absent. */
  depth: Map<string, number>
}

export function buildTree(net: NetArchitecture): NetTree {
  const byId = new Map(net.floors.map((f) => [f.id, f]))
  const children = new Map<string, string[]>()
  const roots: string[] = []
  for (const f of net.floors) {
    if (f.parentId === null || !byId.has(f.parentId)) {
      roots.push(f.id)
      continue
    }
    const list = children.get(f.parentId)
    if (list) list.push(f.id)
    else children.set(f.parentId, [f.id])
  }
  const depth = new Map<string, number>()
  const stack: [string, number][] = roots.map((id) => [id, 0])
  while (stack.length > 0) {
    const [id, d] = stack.pop() as [string, number]
    if (depth.has(id)) continue
    depth.set(id, d)
    for (const c of children.get(id) ?? []) stack.push([c, d + 1])
  }
  return { byId, roots, children, depth }
}

/** Floor number as the players count it (the lobby root is floor 1); 0 for an unknown id. */
export function floorNumber(tree: NetTree, id: string): number {
  const d = tree.depth.get(id)
  return d === undefined ? 0 : d + 1
}

export function isLobbyFloor(tree: NetTree, id: string): boolean {
  const n = floorNumber(tree, id)
  return n > 0 && n <= LOBBY_FLOORS
}

/** Ids of the floor and every descendant, parents before children. */
export function subtreeIds(tree: NetTree, id: string): string[] {
  const out: string[] = []
  const stack = [id]
  while (stack.length > 0) {
    const cur = stack.pop() as string
    out.push(cur)
    const kids = tree.children.get(cur) ?? []
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i])
  }
  return out
}

/** Leaves at the maximum depth (several = the longest branch is not unique). */
export function deepestLeaves(tree: NetTree): string[] {
  let max = -1
  for (const d of tree.depth.values()) if (d > max) max = d
  if (max < 0) return []
  const out: string[] = []
  for (const f of tree.byId.values()) {
    if (tree.depth.get(f.id) === max && (tree.children.get(f.id)?.length ?? 0) === 0) out.push(f.id)
  }
  return out
}

/** The bottom floor („dno”): the end of the strictly longest branch; null when it is a tie. */
export function bottomFloorId(tree: NetTree): string | null {
  const leaves = deepestLeaves(tree)
  return leaves.length === 1 ? leaves[0] : null
}

export interface LayoutNode {
  id: string
  parentId: string | null
  col: number
  row: number
  /** Floor number: depth + 1. */
  number: number
  /** Branch letter ('B', 'C', …); null on the trunk. */
  letter: string | null
  /** „4” or „4B”. */
  label: string
}

export interface TreeLayout {
  nodes: LayoutNode[]
  cols: number
  rows: number
}

const branchLetter = (k: number): string => (k < 25 ? String.fromCharCode(66 + k) : `#${k + 2}`)

/**
 * Tidy vertical layout: the root on top, the chain of first children runs straight down (the
 * trunk), further children are branches placed to the right, each subtree in its own columns so
 * nothing overlaps. Branch letters are assigned in pre-order and continue along the first-child
 * line of the branch, so every floor label ("4", "5B") is unique.
 */
export function layoutTree(net: NetArchitecture): TreeLayout {
  const tree = buildTree(net)
  const width = new Map<string, number>()
  const measure = (id: string, seen: Set<string>): number => {
    if (seen.has(id)) return 1
    seen.add(id)
    const kids = tree.children.get(id) ?? []
    const w = kids.length === 0 ? 1 : kids.reduce((sum, k) => sum + measure(k, seen), 0)
    width.set(id, w)
    return w
  }
  const nodes: LayoutNode[] = []
  let cols = 0
  let rows = 0
  let nextLetter = 0
  const place = (id: string, col: number, row: number, letter: string | null): void => {
    const number = row + 1
    nodes.push({
      id,
      parentId: tree.byId.get(id)?.parentId ?? null,
      col,
      row,
      number,
      letter,
      label: `${number}${letter ?? ''}`,
    })
    cols = Math.max(cols, col + 1)
    rows = Math.max(rows, row + 1)
    let childCol = col
    ;(tree.children.get(id) ?? []).forEach((kid, i) => {
      const kidLetter = i === 0 ? letter : branchLetter(nextLetter++)
      place(kid, childCol, row + 1, kidLetter)
      childCol += width.get(kid) ?? 1
    })
  }
  const seen = new Set<string>()
  let rootCol = 0
  for (const root of tree.roots) {
    measure(root, seen)
    place(root, rootCol, 0, null)
    rootCol += width.get(root) ?? 1
  }
  return { nodes, cols, rows }
}

/** Label ("4", "5B") of every floor. */
export function floorLabels(net: NetArchitecture): Map<string, string> {
  return new Map(layoutTree(net).nodes.map((n) => [n.id, n.label]))
}
