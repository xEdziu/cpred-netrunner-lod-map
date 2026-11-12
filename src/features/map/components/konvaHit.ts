import type Konva from 'konva'

/** Name of the Konva node of every map element (layer level and inside groups). */
export const ELEMENT_NODE_NAME = 'element'

/** Result of resolving a Konva shape under the pointer to a map element at the editing scope. */
export type ElementHit =
  | { kind: 'element'; id: string }
  /** An element outside the group the editor is in (dimmed, but it still receives clicks). */
  | { kind: 'outside' }
  | { kind: 'none' }

/**
 * Walks up from `shape` and returns the element at the level of `scope`: with an empty scope that
 * is the top-level element (so clicking a child picks its group), inside a group it is the direct
 * child of that group. `scope` = ids of the groups entered, outermost first.
 */
export function resolveElementHit(
  shape: Konva.Node | null,
  stage: Konva.Stage,
  elementsLayer: Konva.Layer | null,
  scope: readonly string[],
): ElementHit {
  if (!shape || !elementsLayer) return { kind: 'none' }
  // element nodes from the hit shape up; reversed = outermost first
  const chain: Konva.Node[] = []
  let node: Konva.Node | null = shape
  while (node && node !== stage) {
    if (node.name() === ELEMENT_NODE_NAME) chain.push(node)
    node = node.getParent()
  }
  if (chain.length === 0) return { kind: 'none' }
  chain.reverse()
  for (let i = 0; i < scope.length; i++) {
    if (chain[i]?.id() !== scope[i]) return { kind: 'outside' }
  }
  const target = chain[scope.length]
  return target ? { kind: 'element', id: target.id() } : { kind: 'none' }
}

/** Every Konva node that carries an id (map elements), at any depth of the elements layer. */
export function indexNodesById(layer: Konva.Layer | null): Map<string, Konva.Node> {
  const map = new Map<string, Konva.Node>()
  layer?.find((n: Konva.Node) => {
    const id = n.id()
    if (id && n.name() === ELEMENT_NODE_NAME) map.set(id, n)
    return false
  })
  return map
}
