import { newId } from './id'
import type { ContainerElement, GroupElement, MapElement } from './schema/elements'
import type { Layer } from './schema/map'

/**
 * Helpers for the recursive element tree (a layer holds elements; a group holds elements).
 * Everything that must find an element, a token, an image or a device regardless of grouping
 * goes through these walkers instead of reading `layer.elements` directly.
 * Child coordinates are relative to the parent group origin and rotated by its rotation
 * (degrees, clockwise as in Konva).
 */

/** Position + rotation of a coordinate frame (degrees, clockwise). */
export interface Transform {
  x: number
  y: number
  rotation: number
}

export const IDENTITY_TRANSFORM: Transform = { x: 0, y: 0, rotation: 0 }

const rad = (deg: number): number => (deg * Math.PI) / 180

/** Transform of a child (given in the frame of `parent`) expressed in the frame `parent` lives in. */
export function toAbsolute(parent: Transform, local: Transform): Transform {
  const r = rad(parent.rotation)
  const cos = Math.cos(r)
  const sin = Math.sin(r)
  return {
    x: parent.x + local.x * cos - local.y * sin,
    y: parent.y + local.x * sin + local.y * cos,
    rotation: parent.rotation + local.rotation,
  }
}

/** Inverse of {@link toAbsolute}: the transform of `abs` as seen from the frame `parent`. */
export function toRelative(parent: Transform, abs: Transform): Transform {
  const r = rad(-parent.rotation)
  const cos = Math.cos(r)
  const sin = Math.sin(r)
  const dx = abs.x - parent.x
  const dy = abs.y - parent.y
  return {
    x: dx * cos - dy * sin,
    y: dx * sin + dy * cos,
    rotation: abs.rotation - parent.rotation,
  }
}

/** Rotates a vector by the inverse of `rotationDeg` (world delta -> delta in a rotated frame). */
export function toLocalDelta(rotationDeg: number, dx: number, dy: number): { x: number; y: number } {
  const r = rad(-rotationDeg)
  const cos = Math.cos(r)
  const sin = Math.sin(r)
  return { x: dx * cos - dy * sin, y: dx * sin + dy * cos }
}

export const isGroup = (el: MapElement): el is GroupElement => el.type === 'group'

/** A group or a compound: holds children in its own frame. */
export const isContainer = (el: MapElement): el is ContainerElement =>
  el.type === 'group' || el.type === 'compound'

/** Called for every element, parents before their children; return `false` to skip the children. */
export type ElementVisitor = (el: MapElement, path: readonly string[], parent: Transform) => void | false

/**
 * Depth-first walk (z-order, bottom first; a group comes before its children).
 * `path` = ids of the ancestor groups, `parent` = absolute transform of the frame the element lives in.
 */
export function walkElements(
  elements: readonly MapElement[],
  visit: ElementVisitor,
  parent: Transform = IDENTITY_TRANSFORM,
  path: readonly string[] = [],
): void {
  for (const el of elements) {
    const result = visit(el, path, parent)
    if (isContainer(el) && result !== false) {
      walkElements(el.children, visit, toAbsolute(parent, el), [...path, el.id])
    }
  }
}

/** An element with everything needed to treat it in the scene. */
export interface FlatElement {
  el: MapElement
  layer: Layer
  /** Ids of the ancestor groups, outermost first. */
  path: string[]
  /** Absolute transform of the frame the element lives in (identity for layer level). */
  parent: Transform
  /** Absolute transform of the element itself. */
  abs: Transform
  /** Some ancestor group is locked. */
  ancestorLocked: boolean
}

interface LayersSource {
  layers: readonly Layer[]
}

const layersOf = (source: LayersSource | { map: LayersSource }): readonly Layer[] =>
  'map' in source ? source.map.layers : source.layers

/** Every element (groups and their descendants too) in z-order, layers bottom to top. */
export function flattenElements(source: LayersSource | { map: LayersSource }): FlatElement[] {
  const out: FlatElement[] = []
  for (const layer of layersOf(source)) {
    const locks = new Map<string, boolean>()
    walkElements(layer.elements, (el, path, parent) => {
      const ancestorLocked = path.length > 0 && (locks.get(path[path.length - 1]) ?? false)
      locks.set(el.id, ancestorLocked || el.locked)
      out.push({ el, layer, path: [...path], parent, abs: toAbsolute(parent, el), ancestorLocked })
    })
  }
  return out
}

/** The element with `id` (any depth) with its ancestor path and transforms. */
export function findElementPath(
  source: LayersSource | { map: LayersSource },
  id: string,
): FlatElement | undefined {
  return flattenElements(source).find((x) => x.el.id === id)
}

/** All leaf and group elements of the scene map, any depth (no particular order guarantee beyond z-order). */
export function allElementsDeep(source: LayersSource | { map: LayersSource }): MapElement[] {
  return flattenElements(source).map((x) => x.el)
}

/** Elements (any depth) of a layer list matching the predicate. */
export function collectElements(
  source: LayersSource | { map: LayersSource },
  predicate: (el: MapElement) => boolean,
): MapElement[] {
  return flattenElements(source)
    .filter((x) => predicate(x.el))
    .map((x) => x.el)
}

/** Number of non-group elements below (and including) the given elements. */
export function countLeaves(elements: readonly MapElement[]): number {
  let n = 0
  walkElements(elements, (el) => {
    if (!isContainer(el)) n++
  })
  return n
}

/**
 * Applies `fn` to every element, children first. Returns the same array / elements when `fn`
 * changes nothing (so it is safe to use on immutable state).
 */
export function mapElementsDeep(
  elements: readonly MapElement[],
  fn: (el: MapElement) => MapElement,
): MapElement[] {
  let changed = false
  const next = elements.map((el) => {
    let current = el
    if (isContainer(el)) {
      const children = mapElementsDeep(el.children, fn)
      if (children.some((c, i) => c !== el.children[i])) current = { ...el, children }
    }
    const result = fn(current)
    if (result !== el) changed = true
    return result
  })
  return changed ? next : (elements as MapElement[])
}

export interface RemovedElement {
  el: MapElement
  /** Absolute transform of the frame the element lived in. */
  parent: Transform
  path: string[]
}

/**
 * Removes the matching elements at any depth (a matching group goes with all its descendants)
 * and prunes groups that end up empty. Returns the same array when nothing matched.
 */
export function removeDeep(
  elements: readonly MapElement[],
  match: ReadonlySet<string> | ((el: MapElement, path: readonly string[]) => boolean),
  parent: Transform = IDENTITY_TRANSFORM,
  path: readonly string[] = [],
): { elements: MapElement[]; removed: RemovedElement[] } {
  const test = typeof match === 'function' ? match : (el: MapElement) => match.has(el.id)
  const removed: RemovedElement[] = []
  let changed = false
  const kept: MapElement[] = []
  for (const el of elements) {
    if (test(el, path)) {
      removed.push({ el, parent, path: [...path] })
      changed = true
      continue
    }
    if (isContainer(el)) {
      const inner = removeDeep(el.children, match, toAbsolute(parent, el), [...path, el.id])
      if (inner.removed.length > 0) {
        changed = true
        removed.push(...inner.removed)
        if (inner.elements.length === 0) continue // emptied group disappears
        kept.push({ ...el, children: inner.elements })
        continue
      }
    }
    kept.push(el)
  }
  return { elements: changed ? kept : (elements as MapElement[]), removed }
}

const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

/** Deep copy with a fresh id on every element; devices lose their NET link. */
export function cloneWithNewIds(el: MapElement): MapElement {
  const copy = plain(el)
  walkElements([copy], (node) => {
    node.id = newId()
    if (node.type === 'device') node.nodeRef = null
  })
  return copy
}

const r9 = (v: number): number => Math.round(v * 1e9) / 1e9
const normDeg = (v: number): number => r9(((v % 360) + 360) % 360)

/**
 * Elements with the given ids (z-order, any depth) as deep copies in WORLD coordinates: the
 * transform of the ancestor groups is baked into elements that lived inside a group. An element
 * below another picked element (a picked group and a picked child of it) is not listed twice.
 * Shared by the clipboard and the object library.
 */
export function extractWorldElements(
  source: LayersSource | { map: LayersSource },
  ids: ReadonlySet<string>,
): MapElement[] {
  return flattenElements(source)
    .filter((x) => ids.has(x.el.id) && !x.path.some((id) => ids.has(id)))
    .map((x) => {
      const copy = plain(x.el)
      if (x.path.length > 0) {
        copy.x = r9(x.abs.x)
        copy.y = r9(x.abs.y)
        copy.rotation = normDeg(x.abs.rotation)
      }
      return copy
    })
}
