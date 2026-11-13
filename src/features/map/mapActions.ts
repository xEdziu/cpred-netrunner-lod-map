import { produce } from 'immer'
import {
  BUILT_IN_ARCHETYPES,
  BUILT_IN_ARCHETYPE_IDS,
  GROUP_NAME_MAX,
  IDENTITY_TRANSFORM,
  STANCE_HEIGHT_M,
  cloneWithNewIds,
  extractWorldElements,
  flattenElements,
  isContainer,
  newId,
  removeDeep,
  toAbsolute,
  toLocalDelta,
  toRelative,
  walkElements,
} from '@/model'
import type {
  ArchetypeDefaults,
  ArchetypeOverride,
  Asset,
  EncounterEntry,
  CompoundElement,
  CompoundOp,
  ContainerElement,
  FlatElement,
  ImageElement,
  Layer,
  LibraryObject,
  MapElement,
  Occluder,
  Project,
  Scene,
  Stance,
  TokenArchetype,
  TokenElement,
  Transform,
} from '@/model'
import { planInsertion } from '@/features/library/objectLogic'
import { useProjectStore } from '@/store/projectStore'
import { defaultsOverride } from './archetypeEdit'
import { useEditorStore, type EditorState } from './editorStore'
import { elementBBox, snapToGrid, unionBBox, type BBox, type Point } from './geometry'
import type { ElementPatch } from './interaction'
import { isSelectable, pickEditableLayerId, scopeGroup } from './selection'
import { isBooleanShape } from './boolean/compoundGeometry'
import { flattenCompound } from './boolean/flatten'
import { canOcclude } from './sight/segments'

/**
 * Every function here is ONE `updateProject` call (= one undo step) and does nothing
 * (no history entry) when the edit would not change the project.
 * They never touch the selection; see mapCommands.ts for the selection-aware layer on top.
 * Elements are found at any depth (layer level or inside groups); positions of elements inside
 * groups are relative to the group, deltas passed in are world deltas.
 */

const r6 = (v: number): number => Math.round(v * 1e6) / 1e6
/** Finer rounding for group / ungroup so a round trip stays well below 1e-6. */
const r9 = (v: number): number => Math.round(v * 1e9) / 1e9
const normDeg = (v: number): number => r9(((v % 360) + 360) % 360)

function activeScene(project: Project): Scene | undefined {
  return project.scenes.find((s) => s.id === project.activeSceneId)
}

/**
 * Runs `recipe` on a throwaway copy first; only when it changes something is it committed
 * through `updateProject`. Recipes therefore must be repeatable; the value of the committed run wins.
 */
export function edit<T>(recipe: (draft: Project) => T, empty: T): { changed: boolean; result: T } {
  const store = useProjectStore.getState()
  const project = store.project
  if (!project) return { changed: false, result: empty }
  let result = empty
  const dry = produce(project, (draft) => {
    result = recipe(draft)
  })
  if (dry === project) return { changed: false, result: empty }
  store.updateProject((draft) => {
    result = recipe(draft)
  })
  return { changed: true, result }
}

// ------------------------------------------------------------------ integrity helpers

/**
 * Removes the encounter entries matching `shouldDrop` and repairs `activeEntryId`
 * (the project schema rejects dangling references).
 */
export function dropEncounterEntries(scene: Scene, shouldDrop: (entry: EncounterEntry) => boolean): void {
  const { encounter } = scene
  const before = encounter.entries
  const kept = before.filter((e) => !shouldDrop(e))
  if (kept.length === before.length) return
  const activeIndex = before.findIndex((e) => e.id === encounter.activeEntryId)
  encounter.entries = kept
  if (encounter.activeEntryId !== null && !kept.some((e) => e.id === encounter.activeEntryId)) {
    // the combatant whose turn it was is gone: hand the turn to the entry that took its place
    encounter.activeEntryId =
      kept.length === 0 ? null : kept[Math.min(Math.max(activeIndex, 0), kept.length - 1)].id
  }
}

/**
 * Removes encounter entries that point at deleted tokens and drops them from the tokens that
 * count for player visibility (an emptied list falls back to "all player tokens").
 */
function dropEncounterRefs(scene: Scene, removedTokenIds: ReadonlySet<string>): void {
  if (removedTokenIds.size === 0) return
  dropEncounterEntries(scene, (e) => e.ref.kind === 'token' && removedTokenIds.has(e.ref.tokenId))
  const fog = scene.reveal.fog
  if (fog.sightTokenIds && fog.sightTokenIds.some((id) => removedTokenIds.has(id))) {
    const kept = fog.sightTokenIds.filter((id) => !removedTokenIds.has(id))
    fog.sightTokenIds = kept.length > 0 ? kept : null
  }
}

/** Collects the token ids and image assets inside removed elements (descendants of groups included). */
function noteRemoved(
  elements: readonly MapElement[],
  tokens: Set<string>,
  assets: Set<string> | undefined,
): void {
  walkElements(elements, (el) => {
    if (el.type === 'token') tokens.add(el.id)
    if (el.type === 'image') assets?.add(el.assetId)
  })
}

/** Removes elements by id at any depth (emptied groups go too); returns how many were removed. */
function removeFromScene(
  scene: Scene,
  ids: ReadonlySet<string>,
  removedAssets?: Set<string>,
): number {
  const removedTokens = new Set<string>()
  let count = 0
  for (const layer of scene.map.layers) {
    const out = removeDeep(layer.elements, ids)
    if (out.removed.length === 0) continue
    layer.elements = out.elements
    for (const { el } of out.removed) {
      count++
      noteRemoved([el], removedTokens, removedAssets)
    }
  }
  dropEncounterRefs(scene, removedTokens)
  return count
}

/** True when an element of any scene (at any depth) or a card still points at the asset. */
function assetInUse(project: Project, assetId: string): boolean {
  if (project.cards.some((c) => c.imageAssetId === assetId)) return true
  return project.scenes.some((s) =>
    flattenElements(s.map).some((x) => x.el.type === 'image' && x.el.assetId === assetId),
  )
}

/** Drops candidate assets that nothing references any more (same undo step as the removal). */
function collectGarbageAssets(project: Project, candidates: ReadonlySet<string>): void {
  for (const id of candidates) {
    if (id in project.assets && !assetInUse(project, id)) delete project.assets[id]
  }
}

const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

/**
 * Deep copy with fresh ids, shifted by (dx, dy). Devices (also inside groups) are not linked to
 * the NET node.
 */
export function cloneElement(el: MapElement, dx = 0, dy = 0): MapElement {
  const copy = cloneWithNewIds(el)
  copy.x = r6(copy.x + dx)
  copy.y = r6(copy.y + dy)
  return copy
}

function findLayer(scene: Scene | undefined, layerId: string): Layer | undefined {
  return scene?.map.layers.find((l) => l.id === layerId)
}

function sceneHasId(scene: Scene, id: string): boolean {
  return scene.map.layers.some((l) => l.id === id) || flattenElements(scene.map).some((x) => x.el.id === id)
}

// ------------------------------------------------------------------ elements

/**
 * The list a new element goes into: the layer, or the children of group `parentId` (which must be
 * on `layer`). `element` comes in world coordinates and is converted to the group frame in place.
 */
function containerFor(
  scene: Scene,
  layer: Layer,
  element: MapElement,
  parentId: string | null,
): MapElement[] | null {
  if (!parentId) return layer.elements
  const found = flattenElements(scene.map).find((x) => x.el.id === parentId)
  if (!found || !isContainer(found.el) || found.layer.id !== layer.id) return null
  // a compound only takes shapes
  if (found.el.type === 'compound' && !isBooleanShape(element)) return null
  const rel = toRelative(found.abs, element)
  element.x = r9(rel.x)
  element.y = r9(rel.y)
  element.rotation = normDeg(rel.rotation)
  return found.el.children
}

/**
 * Adds an element on top of a layer (or at its bottom with `position: 'bottom'`, e.g. areas that
 * must stay under tokens and drawings); returns its id (regenerated on a clash) or null.
 * With `parentId` the element goes into that group (given in world coordinates, stored relative).
 */
export function addElement(
  sceneId: string,
  layerId: string,
  element: MapElement,
  position: 'top' | 'bottom' = 'top',
  parentId: string | null = null,
): string | null {
  return edit<string | null>((draft) => {
    const scene = draft.scenes.find((s) => s.id === sceneId)
    const layer = findLayer(scene, layerId)
    if (!scene || !layer) return null
    const copy = plain(element)
    if (sceneHasId(scene, copy.id)) copy.id = newId()
    const container = containerFor(scene, layer, copy, parentId)
    if (!container) return null
    if (position === 'bottom') container.unshift(copy)
    else container.push(copy)
    return copy.id
  }, null).result
}

/**
 * Adds an image element together with its asset in ONE undo step. An identical asset that is
 * already stored is reused. Returns the element id or null.
 */
export function addImageElement(
  sceneId: string,
  layerId: string,
  asset: Asset,
  element: ImageElement,
  parentId: string | null = null,
): string | null {
  return edit<string | null>((draft) => {
    const scene = draft.scenes.find((s) => s.id === sceneId)
    const layer = findLayer(scene, layerId)
    if (!scene || !layer) return null
    const copy = plain(element)
    const existing = Object.entries(draft.assets).find(
      ([, a]) => a.mime === asset.mime && a.dataUrl === asset.dataUrl,
    )
    if (existing) {
      copy.assetId = existing[0]
    } else {
      let assetId = copy.assetId
      if (assetId in draft.assets) assetId = newId()
      copy.assetId = assetId
      draft.assets[assetId] = { mime: asset.mime, dataUrl: asset.dataUrl }
    }
    if (sceneHasId(scene, copy.id)) copy.id = newId()
    const container = containerFor(scene, layer, copy, parentId)
    if (!container) return null
    container.push(copy)
    return copy.id
  }, null).result
}

interface ElementContext {
  layer: Layer
  /** Absolute frame the element lives in. */
  parent: Transform
  /** Ids of the ancestor groups. */
  path: readonly string[]
}

/**
 * Visits the elements with the given ids at any depth. Elements below another visited element
 * (a selected group and a selected child of it) are skipped, so nothing is changed twice.
 */
function forElements(
  scene: Scene,
  ids: ReadonlySet<string>,
  fn: (el: MapElement, ctx: ElementContext) => void,
): void {
  for (const layer of scene.map.layers) {
    walkElements(layer.elements, (el, path, parent) => {
      if (path.some((id) => ids.has(id))) return false
      if (ids.has(el.id)) fn(el, { layer, parent, path })
    })
  }
}

/** Patches elements of the active scene; `patchFn` returns the fields to set. Must be repeatable. */
export function updateElements(
  ids: readonly string[],
  patchFn: (el: MapElement) => ElementPatch | undefined,
): boolean {
  const wanted = new Set(ids)
  return edit((draft) => {
    const scene = activeScene(draft)
    if (!scene) return
    // every id is patched, also a child of another patched element (patches are independent)
    for (const layer of scene.map.layers) {
      walkElements(layer.elements, (el) => {
        if (!wanted.has(el.id)) return
        const patch = patchFn(el)
        if (!patch) return
        const fields = { ...(patch as Record<string, unknown>) }
        delete fields.id
        delete fields.type
        Object.assign(el, fields)
      })
    }
  }, undefined).changed
}

/** Several different patches (e.g. a transform of many nodes) as a single undo step. */
export function applyElementPatches(patches: Readonly<Record<string, ElementPatch>>): boolean {
  return updateElements(Object.keys(patches), (el) => patches[el.id])
}

/** Moves elements by a WORLD delta (inside a rotated group they move along the group axes). */
export function moveElements(ids: readonly string[], dx: number, dy: number): boolean {
  if (dx === 0 && dy === 0) return false
  const wanted = new Set(ids)
  return edit((draft) => {
    const scene = activeScene(draft)
    if (!scene) return
    forElements(scene, wanted, (el, { parent }) => {
      const d = toLocalDelta(parent.rotation, dx, dy)
      el.x = r6(el.x + d.x)
      el.y = r6(el.y + d.y)
    })
  }, undefined).changed
}

/**
 * Deletes elements (plus encounter entries of deleted tokens and image assets nothing else uses,
 * descendants of deleted groups included); returns how many were removed.
 */
export function deleteElements(ids: readonly string[]): number {
  const wanted = new Set(ids)
  return edit(
    (draft) => {
      const scene = activeScene(draft)
      if (!scene) return 0
      const assets = new Set<string>()
      const count = removeFromScene(scene, wanted, assets)
      collectGarbageAssets(draft, assets)
      return count
    },
    0,
  ).result
}

/**
 * Duplicates elements right above their originals (inside the same layer or group), shifted by the
 * world `offset`; returns the new ids (z-order). Groups are copied with all descendants.
 */
export function duplicateElements(ids: readonly string[], offset: Point): string[] {
  const wanted = new Set(ids)
  return edit<string[]>((draft) => {
    const scene = activeScene(draft)
    if (!scene) return []
    const created: string[] = []
    const dup = (list: MapElement[], frame: Transform): MapElement[] | null => {
      let changed = false
      const out = list.flatMap((el): MapElement[] => {
        if (wanted.has(el.id)) {
          const d = toLocalDelta(frame.rotation, offset.x, offset.y)
          const copy = cloneElement(el, d.x, d.y)
          created.push(copy.id)
          changed = true
          return [el, copy]
        }
        if (isContainer(el)) {
          const inner = dup(el.children, toAbsolute(frame, el))
          if (inner) el.children = inner
        }
        return [el]
      })
      return changed ? out : null
    }
    for (const layer of scene.map.layers) {
      const next = dup(layer.elements, IDENTITY_TRANSFORM)
      if (next) layer.elements = next
    }
    return created
  }, []).result
}

export type ReorderMode = 'front' | 'back' | 'forward' | 'backward'

/** Reorders a list so the `ids` move; returns the same array when the order does not change. */
export function reorderList<T extends { id: string }>(
  list: readonly T[],
  ids: ReadonlySet<string>,
  mode: ReorderMode,
): readonly T[] {
  const arr = [...list]
  const sel = (i: number) => ids.has(arr[i].id)
  let out: T[]
  if (mode === 'front') {
    out = [...arr.filter((x) => !ids.has(x.id)), ...arr.filter((x) => ids.has(x.id))]
  } else if (mode === 'back') {
    out = [...arr.filter((x) => ids.has(x.id)), ...arr.filter((x) => !ids.has(x.id))]
  } else if (mode === 'forward') {
    for (let i = arr.length - 2; i >= 0; i--) {
      if (sel(i) && !sel(i + 1)) [arr[i], arr[i + 1]] = [arr[i + 1], arr[i]]
    }
    out = arr
  } else {
    for (let i = 1; i < arr.length; i++) {
      if (sel(i) && !sel(i - 1)) [arr[i], arr[i - 1]] = [arr[i - 1], arr[i]]
    }
    out = arr
  }
  return out.every((x, i) => x === list[i]) ? list : out
}

/** Changes the stacking order inside each element's own container, a layer or a group (last = front). */
export function reorderElements(ids: readonly string[], mode: ReorderMode): boolean {
  const wanted = new Set(ids)
  return edit((draft) => {
    const scene = activeScene(draft)
    if (!scene) return
    const reorderIn = (list: MapElement[]): void => {
      const next = reorderList(list, wanted, mode)
      if (next !== list) list.splice(0, list.length, ...next)
      for (const el of list) if (isContainer(el)) reorderIn(el.children)
    }
    for (const layer of scene.map.layers) reorderIn(layer.elements)
  }, undefined).changed
}

export function setLocked(ids: readonly string[], locked: boolean): boolean {
  return updateElements(ids, () => ({ locked }))
}

export function setHidden(ids: readonly string[], hidden: boolean): boolean {
  return updateElements(ids, () => ({ hiddenFromPlayers: hidden }))
}

/** Makes rect / ellipse / line / area elements block line of sight (or stop doing so with null); other types are skipped. */
export function setOccluder(ids: readonly string[], occluder: Occluder | null): boolean {
  return updateElements(ids, (el) => {
    if (!canOcclude(el)) return undefined
    const same = (el.occluder ?? null) === occluder || (el.occluder && occluder && el.occluder.heightM === occluder.heightM)
    return same ? undefined : { occluder: occluder ? { ...occluder } : null }
  })
}

/** Sets the stance of tokens; 'custom' keeps (or defaults) the eye height unless `eyeHeightM` is given. */
export function setStance(ids: readonly string[], stance: Stance, eyeHeightM?: number): boolean {
  return updateElements(ids, (el) => {
    if (el.type !== 'token') return undefined
    if (stance !== 'custom') return { stance }
    return { stance, eyeHeightM: eyeHeightM ?? el.eyeHeightM ?? STANCE_HEIGHT_M.standing }
  })
}

/**
 * Moves elements to the top of another layer of the active scene (relative order is kept).
 * Elements taken out of a group keep their place on the map (the group transform is baked in).
 */
export function moveToLayer(ids: readonly string[], layerId: string): boolean {
  const wanted = new Set(ids)
  return edit((draft) => {
    const scene = activeScene(draft)
    const target = findLayer(scene, layerId)
    if (!scene || !target) return
    const moving: MapElement[] = []
    for (const layer of scene.map.layers) {
      // what already sits directly on the target layer stays where it is
      const out = removeDeep(
        layer.elements,
        (el, path) => wanted.has(el.id) && !(layer.id === layerId && path.length === 0),
      )
      if (out.removed.length === 0) continue
      layer.elements = out.elements
      for (const r of out.removed) {
        const copy = plain(r.el)
        if (r.path.length > 0) {
          const abs = toAbsolute(r.parent, copy)
          copy.x = r9(abs.x)
          copy.y = r9(abs.y)
          copy.rotation = normDeg(abs.rotation)
        }
        moving.push(copy)
      }
    }
    if (moving.length > 0) target.elements.push(...moving)
  }, undefined).changed
}

export type AlignMode = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'

/** Aligns the bounding boxes of 2+ elements to the edge/centre of their common box. */
export function alignElements(ids: readonly string[], mode: AlignMode): boolean {
  const wanted = new Set(ids)
  return edit((draft) => {
    const scene = activeScene(draft)
    if (!scene) return
    const items: { el: MapElement; box: BBox; rotation: number }[] = []
    forElements(scene, wanted, (el, { parent }) =>
      items.push({ el, box: elementBBox(el, parent), rotation: parent.rotation }),
    )
    if (items.length < 2) return
    const all = unionBBox(items.map((i) => i.box))
    if (!all) return
    for (const { el, box, rotation } of items) {
      let dx = 0
      let dy = 0
      if (mode === 'left') dx = all.minX - box.minX
      else if (mode === 'right') dx = all.maxX - box.maxX
      else if (mode === 'center') dx = (all.minX + all.maxX) / 2 - (box.minX + box.maxX) / 2
      else if (mode === 'top') dy = all.minY - box.minY
      else if (mode === 'bottom') dy = all.maxY - box.maxY
      else dy = (all.minY + all.maxY) / 2 - (box.minY + box.maxY) / 2
      const d = toLocalDelta(rotation, dx, dy)
      if (Math.abs(d.x) > 1e-9) el.x = r6(el.x + d.x)
      if (Math.abs(d.y) > 1e-9) el.y = r6(el.y + d.y)
    }
  }, undefined).changed
}

// ------------------------------------------------------------------ grid

/** Toggles grid visibility / snapping of the active scene (one undo step). */
export function setGridOptions(options: { visible?: boolean; snap?: boolean }): boolean {
  return edit((draft) => {
    const scene = activeScene(draft)
    if (!scene) return
    if (options.visible !== undefined) scene.map.grid.visible = options.visible
    if (options.snap !== undefined) scene.map.grid.snap = options.snap
  }, undefined).changed
}

// ------------------------------------------------------------------ clipboard

/**
 * Copies elements (z-order) into the editor clipboard. Elements are stored in world coordinates
 * (group transforms baked in), so they can be pasted anywhere. Not a project edit.
 */
export function copyElements(ids: readonly string[]): number {
  const project = useProjectStore.getState().project
  const scene = project ? activeScene(project) : undefined
  if (!scene) return 0
  const elements = extractWorldElements(scene, new Set(ids))
  if (elements.length === 0) return 0
  useEditorStore.getState().setClipboard({ elements, pasteCount: 0 })
  return elements.length
}

/**
 * Puts elements given in WORLD coordinates on top of the group the editor is inside (converted to
 * its frame), or of the active (else first editable) layer. False when there is no place for them.
 */
function placeOnTop(
  scene: Scene,
  created: MapElement[],
  editor: Pick<EditorState, 'groupScope' | 'activeLayerId'>,
): boolean {
  const inside = scopeGroup(scene.map, editor.groupScope)
  const layer = inside?.layer ?? findLayer(scene, pickEditableLayerId(scene.map, editor.activeLayerId) ?? '')
  if (!layer) return false
  if (!inside) {
    layer.elements.push(...created)
    return true
  }
  const group = flattenElements(scene.map).find((x) => x.el.id === inside.group.id)?.el
  if (!group || !isContainer(group)) return false
  if (group.type === 'compound' && !created.every(isBooleanShape)) {
    // a compound only takes shapes: anything else lands on the layer, in world coordinates
    inside.layer.elements.push(...created)
    return true
  }
  for (const c of created) {
    const rel = toRelative(inside.frame, c)
    c.x = r9(rel.x)
    c.y = r9(rel.y)
    c.rotation = normDeg(rel.rotation)
  }
  group.children.push(...created)
  return true
}

/**
 * Pastes the clipboard with new ids into the active (or first editable) layer, or into the group
 * the editor is inside. With `at` the group is centred there; otherwise it is shifted by one grid
 * cell per paste.
 */
export function pasteElements(at?: Point): string[] {
  const editor = useEditorStore.getState()
  const clip = editor.clipboard
  if (!clip || clip.elements.length === 0) return []
  const out = edit<string[]>((draft) => {
    const scene = activeScene(draft)
    if (!scene) return []
    let dx: number
    let dy: number
    if (at) {
      const box = unionBBox(clip.elements.map((e) => elementBBox(e)))
      dx = box ? at.x - (box.minX + box.maxX) / 2 : 0
      dy = box ? at.y - (box.minY + box.maxY) / 2 : 0
    } else {
      dx = dy = scene.map.grid.metersPerCell * (clip.pasteCount + 1)
    }
    const created = clip.elements.map((el) => cloneElement(el, dx, dy))
    if (!placeOnTop(scene, created, editor)) return []
    return created.map((c) => c.id)
  }, [])
  if (out.changed) editor.bumpPasteCount()
  return out.result
}

/**
 * Inserts a GM library object with fresh ids, centred on `at` (its top-left corner snapped to the
 * grid when snapping is on and not bypassed with Ctrl/Alt), on top of the active (or first editable) layer or inside the group the
 * editor is in. Missing assets and custom archetypes are added to the project in the SAME undo
 * step. Returns the ids of the inserted top-level elements (empty when nothing could be placed).
 */
export function insertLibraryObject(object: LibraryObject, at: Point, bypassSnap = false): string[] {
  const editor = useEditorStore.getState()
  return edit<string[]>((draft) => {
    const scene = activeScene(draft)
    if (!scene) return []
    let x = at.x - object.size.w / 2
    let y = at.y - object.size.h / 2
    if (scene.map.grid.snap && !bypassSnap) {
      const cell = scene.map.grid.metersPerCell
      x = snapToGrid(x, cell)
      y = snapToGrid(y, cell)
    }
    const plan = planInsertion(draft, object, { x, y })
    if (!placeOnTop(scene, plan.elements, editor)) return []
    Object.assign(draft.assets, plan.assets)
    draft.customArchetypes.push(...plan.archetypes)
    return plan.elements.map((el) => el.id)
  }, []).result
}

// ------------------------------------------------------------------ groups

/** Selectable picks among `ids` (no element below another picked one), in z-order. */
function pickForWrapping(scene: Scene, wanted: ReadonlySet<string>): FlatElement[] {
  return flattenElements(scene.map).filter(
    (x) => wanted.has(x.el.id) && isSelectable(x) && !x.path.some((id) => wanted.has(id)),
  )
}

/**
 * Replaces the topmost of `picked` by a new container that holds all of them (children relative to
 * the top-left corner of the common bounding box, which becomes the container origin). The other
 * picks are taken out of their layers. Returns the container id or null.
 */
function wrapInContainer(
  scene: Scene,
  picked: FlatElement[],
  build: (frame: { x: number; y: number; rotation: number }, children: MapElement[], picked: FlatElement[]) => ContainerElement,
): string | null {
  const top = picked[picked.length - 1]
  const box = unionBBox(picked.map((x) => elementBBox(x.el, x.parent)))
  if (!box) return null
  const groupAbs: Transform = { x: box.minX, y: box.minY, rotation: 0 }
  const children = picked.map((x) => {
    const rel = toRelative(groupAbs, x.abs)
    const copy = plain(x.el)
    copy.x = r9(rel.x)
    copy.y = r9(rel.y)
    copy.rotation = normDeg(rel.rotation)
    return copy
  })
  const here = toRelative(top.parent, groupAbs)
  const container = build({ x: r9(here.x), y: r9(here.y), rotation: normDeg(here.rotation) }, children, picked)
  // take the others out (their layers may differ); the topmost stays as a placeholder
  const others = new Set(picked.filter((x) => x !== top).map((x) => x.el.id))
  for (const layer of scene.map.layers) {
    const out = removeDeep(layer.elements, others)
    if (out.removed.length > 0) layer.elements = out.elements
  }
  const swap = (list: MapElement[]): boolean => {
    const i = list.findIndex((e) => e.id === top.el.id)
    if (i >= 0) {
      list[i] = container
      return true
    }
    return list.some((e) => isContainer(e) && swap(e.children))
  }
  const layer = scene.map.layers.find((l) => l.id === top.layer.id)
  if (!layer || !swap(layer.elements)) return null
  return container.id
}

/** The topmost pick sits directly in a compound (which accepts only shapes). */
function topInsideCompound(scene: Scene, top: FlatElement): boolean {
  const parentId = top.path[top.path.length - 1]
  return !!parentId && flattenElements(scene.map).some((x) => x.el.id === parentId && x.el.type === 'compound')
}

/**
 * Groups 2+ editable elements into one new group (one undo step); returns its id or null.
 * The group sits where the topmost selected element was, on that element's layer (the other
 * elements move there); its origin is the top-left corner of the common bounding box and the
 * children get coordinates relative to it.
 */
export function groupElements(ids: readonly string[]): string | null {
  const wanted = new Set(ids)
  return edit<string | null>((draft) => {
    const scene = activeScene(draft)
    if (!scene) return null
    const picked = pickForWrapping(scene, wanted)
    if (picked.length < 2 || topInsideCompound(scene, picked[picked.length - 1])) return null
    return wrapInContainer(scene, picked, (frame, children) => ({
      id: newId(),
      type: 'group',
      ...frame,
      locked: false,
      hiddenFromPlayers: false,
      name: '',
      children,
    }))
  }, null).result
}

/** Look of the bottom-most shape, inherited by the compound made of it. */
function compoundStyle(el: MapElement): Pick<CompoundElement, 'fill' | 'stroke' | 'strokeWidth' | 'occluder'> {
  const occluder = 'occluder' in el && el.occluder ? { occluder: { ...el.occluder } } : {}
  switch (el.type) {
    case 'rect':
    case 'ellipse':
    case 'line':
    case 'compound':
      return { fill: el.fill, stroke: el.stroke, strokeWidth: el.strokeWidth, ...occluder }
    case 'area':
      return { fill: el.color, stroke: el.color, strokeWidth: 0.1, ...occluder }
    default:
      return { fill: null, stroke: '#000000', strokeWidth: 0.1 }
  }
}

/**
 * Combines 2+ editable shapes with a boolean operation into one compound (one undo step); the
 * originals stay inside it and editable. Placed where the topmost shape was, styled like the
 * bottom-most one. Elements that are not shapes (tokens, text, open lines...) are left alone.
 * Returns the compound id or null.
 */
export function createCompound(ids: readonly string[], op: CompoundOp): string | null {
  const wanted = new Set(ids)
  return edit<string | null>((draft) => {
    const scene = activeScene(draft)
    if (!scene) return null
    const picked = pickForWrapping(scene, wanted).filter((x) => isBooleanShape(x.el))
    if (picked.length < 2) return null
    return wrapInContainer(scene, picked, (frame, children, all) => ({
      id: newId(),
      type: 'compound',
      ...frame,
      locked: false,
      hiddenFromPlayers: false,
      name: '',
      op,
      ...compoundStyle(all[0].el),
      children,
    }))
  }, null).result
}

/** Switches the operation of compounds. */
export function setCompoundOp(ids: readonly string[], op: CompoundOp): boolean {
  return updateElements(ids, (el) => (el.type === 'compound' && el.op !== op ? { op } : undefined))
}

/**
 * Bakes compounds into static shapes (one undo step): a closed line (with holes) per part, in the
 * compound's place. Compounds with an empty result are skipped. Returns the new element ids.
 */
export function flattenCompounds(ids: readonly string[]): string[] {
  const wanted = new Set(ids)
  return edit<string[]>((draft) => {
    const scene = activeScene(draft)
    if (!scene) return []
    const editable = new Set(
      flattenElements(scene.map)
        .filter((x) => x.el.type === 'compound' && wanted.has(x.el.id) && isSelectable(x))
        .map((x) => x.el.id),
    )
    const created: string[] = []
    const visit = (list: MapElement[]): void => {
      list.forEach((el, i) => {
        if (el.type === 'compound' && editable.has(el.id)) {
          const flat = flattenCompound(el)
          if (flat) {
            list[i] = flat
            created.push(flat.id)
          }
        } else if (isContainer(el)) visit(el.children)
      })
    }
    for (const layer of scene.map.layers) visit(layer.elements)
    return created
  }, []).result
}

/**
 * Dissolves groups and compounds (one undo step): the children take the group's place in z-order with the
 * group position / rotation baked into their own; returns the ids of the freed children.
 * A group hidden from players hides its children individually.
 */
export function ungroupElements(ids: readonly string[]): string[] {
  const wanted = new Set(ids)
  return edit<string[]>((draft) => {
    const scene = activeScene(draft)
    if (!scene) return []
    const freed: string[] = []
    const editable = new Set(
      flattenElements(scene.map)
        .filter((x) => isContainer(x.el) && wanted.has(x.el.id) && isSelectable(x))
        .map((x) => x.el.id),
    )
    const expand = (list: MapElement[]): MapElement[] | null => {
      let changed = false
      const out = list.flatMap((el): MapElement[] => {
        if (!isContainer(el)) return [el]
        if (!editable.has(el.id)) {
          const inner = expand(el.children)
          if (inner) {
            el.children = inner
            changed = true
          }
          return [el]
        }
        changed = true
        const frame: Transform = { x: el.x, y: el.y, rotation: el.rotation }
        return el.children.map((child) => {
          const abs = toAbsolute(frame, child)
          const copy = plain(child)
          copy.x = r9(abs.x)
          copy.y = r9(abs.y)
          copy.rotation = normDeg(abs.rotation)
          if (el.hiddenFromPlayers) copy.hiddenFromPlayers = true
          freed.push(copy.id)
          return copy
        })
      })
      return changed ? out : null
    }
    for (const layer of scene.map.layers) {
      const next = expand(layer.elements)
      if (next) layer.elements = next
    }
    return freed
  }, []).result
}

/** Renames a group or compound (empty name = unnamed). */
export function renameGroup(id: string, name: string): boolean {
  const clean = name.trim().slice(0, GROUP_NAME_MAX)
  return updateElements([id], (el) => (isContainer(el) ? { name: clean } : undefined))
}

// ------------------------------------------------------------------ layers (active scene)

/** New layer on top; returns its id. */
export function addLayer(name?: string): string | null {
  return edit<string | null>((draft) => {
    const scene = activeScene(draft)
    if (!scene) return null
    const layer: Layer = {
      id: newId(),
      name: (name ?? `Warstwa ${scene.map.layers.length + 1}`).slice(0, 60),
      visible: true,
      locked: false,
      elements: [],
    }
    scene.map.layers.push(layer)
    return layer.id
  }, null).result
}

function editLayer(layerId: string, fn: (layer: Layer, scene: Scene) => void): boolean {
  return edit((draft) => {
    const scene = activeScene(draft)
    const layer = findLayer(scene, layerId)
    if (scene && layer) fn(layer, scene)
  }, undefined).changed
}

export function renameLayer(layerId: string, name: string): boolean {
  const trimmed = name.trim().slice(0, 60)
  if (!trimmed) return false
  return editLayer(layerId, (layer) => {
    layer.name = trimmed
  })
}

/** Deletes a layer with its elements (and their encounter entries). Refuses to delete the last layer. */
export function deleteLayer(layerId: string): boolean {
  return edit((draft) => {
    const scene = activeScene(draft)
    if (!scene || scene.map.layers.length <= 1) return
    const index = scene.map.layers.findIndex((l) => l.id === layerId)
    if (index < 0) return
    const tokens = new Set<string>()
    const assets = new Set<string>()
    noteRemoved(scene.map.layers[index].elements, tokens, assets)
    scene.map.layers.splice(index, 1)
    dropEncounterRefs(scene, tokens)
    collectGarbageAssets(draft, assets)
  }, undefined).changed
}

/** 'up' = towards the front (the layer list is stored bottom to top). */
export function moveLayer(layerId: string, direction: 'up' | 'down'): boolean {
  return edit((draft) => {
    const scene = activeScene(draft)
    if (!scene) return
    const layers = scene.map.layers
    const i = layers.findIndex((l) => l.id === layerId)
    const j = direction === 'up' ? i + 1 : i - 1
    if (i < 0 || j < 0 || j >= layers.length) return
    const moving = layers[i]
    layers[i] = layers[j]
    layers[j] = moving
  }, undefined).changed
}

export function setLayerVisible(layerId: string, visible: boolean): boolean {
  return editLayer(layerId, (layer) => {
    layer.visible = visible
  })
}

export function setLayerLocked(layerId: string, locked: boolean): boolean {
  return editLayer(layerId, (layer) => {
    layer.locked = locked
  })
}

// ------------------------------------------------------------------ archetypes (project level)

/**
 * Adds or replaces a custom archetype (one undo step). Returns false for a built-in id or an
 * unchanged archetype.
 */
export function saveCustomArchetype(archetype: TokenArchetype): boolean {
  if (BUILT_IN_ARCHETYPE_IDS.includes(archetype.id)) return false
  return edit((draft) => {
    const i = draft.customArchetypes.findIndex((a) => a.id === archetype.id)
    if (i >= 0) {
      if (JSON.stringify(draft.customArchetypes[i]) !== JSON.stringify(archetype)) {
        draft.customArchetypes[i] = { ...archetype }
      }
    } else draft.customArchetypes.push({ ...archetype })
  }, undefined).changed
}

/** How many tokens (all scenes, any depth) use the archetype. */
export function countTokensWithArchetype(project: Project, archetypeId: string): number {
  let n = 0
  for (const scene of project.scenes) {
    for (const x of flattenElements(scene.map)) {
      if (x.el.type === 'token' && x.el.archetypeId === archetypeId) n++
    }
  }
  return n
}

/**
 * Deletes a custom archetype and reassigns every token that used it to "mook" in the same
 * undo step (the project schema rejects tokens with an unknown archetype). Built-ins cannot be deleted.
 */
export function deleteCustomArchetype(archetypeId: string): boolean {
  if (BUILT_IN_ARCHETYPE_IDS.includes(archetypeId)) return false
  return edit((draft) => {
    const i = draft.customArchetypes.findIndex((a) => a.id === archetypeId)
    if (i < 0) return
    draft.customArchetypes.splice(i, 1)
    for (const scene of draft.scenes) {
      for (const layer of scene.map.layers) {
        walkElements(layer.elements, (el) => {
          if (el.type === 'token' && el.archetypeId === archetypeId) el.archetypeId = 'mook'
        })
      }
    }
  }, undefined).changed
}

/**
 * Sets (replaces) the override of a built-in archetype; an empty override removes it.
 * Returns false for a non built-in id or when nothing changes.
 */
export function setArchetypeOverride(archetypeId: string, override: ArchetypeOverride): boolean {
  if (!BUILT_IN_ARCHETYPE_IDS.includes(archetypeId)) return false
  const clean: ArchetypeOverride = {}
  for (const [k, v] of Object.entries(override)) {
    if (v !== undefined) (clean as Record<string, unknown>)[k] = v
  }
  return edit((draft) => {
    const current = draft.archetypeOverrides[archetypeId]
    if (Object.keys(clean).length === 0) delete draft.archetypeOverrides[archetypeId]
    else if (JSON.stringify(current) !== JSON.stringify(clean)) draft.archetypeOverrides[archetypeId] = clean
  }, undefined).changed
}

/** „Przywróć domyślne”: removes the override of a built-in archetype. */
export function resetArchetypeOverride(archetypeId: string): boolean {
  return setArchetypeOverride(archetypeId, {})
}

/** Finds a token anywhere in the project (any scene, any depth) for in-place editing. */
function findTokenInDraft(draft: Project, tokenId: string): TokenElement | undefined {
  let found: TokenElement | undefined
  for (const scene of draft.scenes) {
    for (const layer of scene.map.layers) {
      walkElements(layer.elements, (el) => {
        if (el.type === 'token' && el.id === tokenId) found = el
      })
    }
  }
  return found
}

/**
 * „Zapisz jako archetyp”: creates a custom archetype with the given look and defaults and
 * reassigns the token to it, in ONE undo step. Returns the new archetype id (null if the token
 * is missing or the archetype is invalid).
 */
export function saveTokenAsArchetype(
  tokenId: string,
  look: Pick<TokenArchetype, 'name' | 'shape' | 'icon' | 'color'>,
  defaults: ArchetypeDefaults,
): string | null {
  const id = newId()
  const archetype: TokenArchetype = {
    id,
    name: look.name.trim(),
    shape: look.shape,
    icon: look.icon,
    color: look.color.toLowerCase(),
    ...(Object.keys(defaults).length > 0 ? { defaults: structuredClone(defaults) } : {}),
  }
  const { changed } = edit((draft) => {
    const token = findTokenInDraft(draft, tokenId)
    if (!token) return
    draft.customArchetypes.push(structuredClone(archetype))
    token.archetypeId = id
  }, undefined)
  return changed ? id : null
}

/**
 * „Zaktualizuj archetyp z tego tokena”: overwrites the defaults of the token's archetype (custom,
 * or a built-in through its override) with the token's settings. Other tokens stay untouched.
 */
export function updateArchetypeFromToken(tokenId: string, defaults: ArchetypeDefaults): boolean {
  return edit((draft) => {
    const token = findTokenInDraft(draft, tokenId)
    if (!token) return
    const custom = draft.customArchetypes.find((a) => a.id === token.archetypeId)
    if (custom) {
      if (JSON.stringify(custom.defaults ?? {}) !== JSON.stringify(defaults)) custom.defaults = structuredClone(defaults)
      return
    }
    const base = BUILT_IN_ARCHETYPES.find((a) => a.id === token.archetypeId)
    if (!base) return
    const diff = defaultsOverride(base.defaults ?? {}, defaults)
    const current = draft.archetypeOverrides[base.id] ?? {}
    const next = { ...current }
    if (Object.keys(diff).length > 0) next.defaults = diff
    else delete next.defaults
    if (Object.keys(next).length === 0) delete draft.archetypeOverrides[base.id]
    else draft.archetypeOverrides[base.id] = next
  }, undefined).changed
}
