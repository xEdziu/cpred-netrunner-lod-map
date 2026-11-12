import { produce } from 'immer'
import { newId } from '@/model'
import type { ArchetypeOverride, Asset, ImageElement, Layer, MapElement, Project, Scene, TokenArchetype } from '@/model'
import { BUILT_IN_ARCHETYPE_IDS } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { useEditorStore } from './editorStore'
import { elementBBox, unionBBox, type BBox, type Point } from './geometry'
import type { ElementPatch } from './interaction'
import { pickEditableLayerId } from './selection'

/**
 * Every function here is ONE `updateProject` call (= one undo step) and does nothing
 * (no history entry) when the edit would not change the project.
 * They never touch the selection; see mapCommands.ts for the selection-aware layer on top.
 */

const r6 = (v: number): number => Math.round(v * 1e6) / 1e6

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
 * Removes encounter entries that point at deleted tokens and repairs `activeEntryId`
 * (the project schema rejects dangling references).
 */
function dropEncounterRefs(scene: Scene, removedTokenIds: ReadonlySet<string>): void {
  if (removedTokenIds.size === 0) return
  const { encounter } = scene
  const before = encounter.entries
  const kept = before.filter((e) => !(e.ref.kind === 'token' && removedTokenIds.has(e.ref.tokenId)))
  if (kept.length === before.length) return
  const activeIndex = before.findIndex((e) => e.id === encounter.activeEntryId)
  encounter.entries = kept
  if (encounter.activeEntryId !== null && !kept.some((e) => e.id === encounter.activeEntryId)) {
    // the combatant whose turn it was is gone: hand the turn to the entry that took its place
    encounter.activeEntryId =
      kept.length === 0 ? null : kept[Math.min(Math.max(activeIndex, 0), kept.length - 1)].id
  }
}

/** Removes elements by id from every layer; returns how many were removed. */
function removeFromScene(
  scene: Scene,
  ids: ReadonlySet<string>,
  removedAssets?: Set<string>,
): number {
  const removedTokens = new Set<string>()
  let count = 0
  for (const layer of scene.map.layers) {
    if (!layer.elements.some((e) => ids.has(e.id))) continue
    for (const el of layer.elements) {
      if (!ids.has(el.id)) continue
      count++
      if (el.type === 'token') removedTokens.add(el.id)
      if (el.type === 'image') removedAssets?.add(el.assetId)
    }
    layer.elements = layer.elements.filter((e) => !ids.has(e.id))
  }
  dropEncounterRefs(scene, removedTokens)
  return count
}

/** True when an element of any scene or a card still points at the asset. */
function assetInUse(project: Project, assetId: string): boolean {
  if (project.cards.some((c) => c.imageAssetId === assetId)) return true
  return project.scenes.some((s) =>
    s.map.layers.some((l) => l.elements.some((e) => e.type === 'image' && e.assetId === assetId)),
  )
}

/** Drops candidate assets that nothing references any more (same undo step as the removal). */
function collectGarbageAssets(project: Project, candidates: ReadonlySet<string>): void {
  for (const id of candidates) {
    if (id in project.assets && !assetInUse(project, id)) delete project.assets[id]
  }
}

const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

/** Copy with a fresh id, shifted by (dx, dy). A device copy is not linked to the NET node. */
export function cloneElement(el: MapElement, dx = 0, dy = 0): MapElement {
  const copy = plain(el)
  copy.id = newId()
  copy.x = r6(copy.x + dx)
  copy.y = r6(copy.y + dy)
  if (copy.type === 'device') copy.nodeRef = null
  return copy
}

function findLayer(scene: Scene | undefined, layerId: string): Layer | undefined {
  return scene?.map.layers.find((l) => l.id === layerId)
}

function sceneHasId(scene: Scene, id: string): boolean {
  return scene.map.layers.some((l) => l.id === id || l.elements.some((e) => e.id === id))
}

// ------------------------------------------------------------------ elements

/**
 * Adds an element on top of a layer (or at its bottom with `position: 'bottom'`, e.g. areas that
 * must stay under tokens and drawings); returns its id (regenerated on a clash) or null.
 */
export function addElement(
  sceneId: string,
  layerId: string,
  element: MapElement,
  position: 'top' | 'bottom' = 'top',
): string | null {
  return edit<string | null>((draft) => {
    const scene = draft.scenes.find((s) => s.id === sceneId)
    const layer = findLayer(scene, layerId)
    if (!scene || !layer) return null
    const copy = plain(element)
    if (sceneHasId(scene, copy.id)) copy.id = newId()
    if (position === 'bottom') layer.elements.unshift(copy)
    else layer.elements.push(copy)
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
    layer.elements.push(copy)
    return copy.id
  }, null).result
}

function forElements(
  scene: Scene,
  ids: ReadonlySet<string>,
  fn: (el: MapElement, layer: Layer) => void,
): void {
  for (const layer of scene.map.layers) {
    for (const el of layer.elements) if (ids.has(el.id)) fn(el, layer)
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
    forElements(scene, wanted, (el) => {
      const patch = patchFn(el)
      if (!patch) return
      const fields = { ...(patch as Record<string, unknown>) }
      delete fields.id
      delete fields.type
      Object.assign(el, fields)
    })
  }, undefined).changed
}

/** Several different patches (e.g. a transform of many nodes) as a single undo step. */
export function applyElementPatches(patches: Readonly<Record<string, ElementPatch>>): boolean {
  return updateElements(Object.keys(patches), (el) => patches[el.id])
}

export function moveElements(ids: readonly string[], dx: number, dy: number): boolean {
  if (dx === 0 && dy === 0) return false
  return updateElements(ids, (el) => ({ x: r6(el.x + dx), y: r6(el.y + dy) }))
}

/**
 * Deletes elements (plus encounter entries of deleted tokens and image assets nothing else uses);
 * returns how many were removed.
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

/** Duplicates elements right above their originals, shifted by `offset`; returns the new ids (z-order). */
export function duplicateElements(ids: readonly string[], offset: Point): string[] {
  const wanted = new Set(ids)
  return edit<string[]>((draft) => {
    const scene = activeScene(draft)
    if (!scene) return []
    const created: string[] = []
    for (const layer of scene.map.layers) {
      if (!layer.elements.some((e) => wanted.has(e.id))) continue
      layer.elements = layer.elements.flatMap((el) => {
        if (!wanted.has(el.id)) return [el]
        const copy = cloneElement(el, offset.x, offset.y)
        created.push(copy.id)
        return [el, copy]
      })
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

/** Changes the stacking order inside each element's own layer (last = front). */
export function reorderElements(ids: readonly string[], mode: ReorderMode): boolean {
  const wanted = new Set(ids)
  return edit((draft) => {
    const scene = activeScene(draft)
    if (!scene) return
    for (const layer of scene.map.layers) {
      const next = reorderList(layer.elements, wanted, mode)
      if (next !== layer.elements) layer.elements = [...next]
    }
  }, undefined).changed
}

export function setLocked(ids: readonly string[], locked: boolean): boolean {
  return updateElements(ids, () => ({ locked }))
}

export function setHidden(ids: readonly string[], hidden: boolean): boolean {
  return updateElements(ids, () => ({ hiddenFromPlayers: hidden }))
}

/** Moves elements to the top of another layer of the active scene (relative order is kept). */
export function moveToLayer(ids: readonly string[], layerId: string): boolean {
  const wanted = new Set(ids)
  return edit((draft) => {
    const scene = activeScene(draft)
    const target = findLayer(scene, layerId)
    if (!scene || !target) return
    const moving: MapElement[] = []
    for (const layer of scene.map.layers) {
      if (layer.id === layerId) continue
      if (!layer.elements.some((e) => wanted.has(e.id))) continue
      for (const el of layer.elements) if (wanted.has(el.id)) moving.push(plain(el))
      layer.elements = layer.elements.filter((e) => !wanted.has(e.id))
    }
    target.elements.push(...moving)
  }, undefined).changed
}

export type AlignMode = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'

/** Aligns the bounding boxes of 2+ elements to the edge/centre of their common box. */
export function alignElements(ids: readonly string[], mode: AlignMode): boolean {
  const wanted = new Set(ids)
  return edit((draft) => {
    const scene = activeScene(draft)
    if (!scene) return
    const items: { el: MapElement; box: BBox }[] = []
    forElements(scene, wanted, (el) => items.push({ el, box: elementBBox(el) }))
    if (items.length < 2) return
    const all = unionBBox(items.map((i) => i.box))
    if (!all) return
    for (const { el, box } of items) {
      let dx = 0
      let dy = 0
      if (mode === 'left') dx = all.minX - box.minX
      else if (mode === 'right') dx = all.maxX - box.maxX
      else if (mode === 'center') dx = (all.minX + all.maxX) / 2 - (box.minX + box.maxX) / 2
      else if (mode === 'top') dy = all.minY - box.minY
      else if (mode === 'bottom') dy = all.maxY - box.maxY
      else dy = (all.minY + all.maxY) / 2 - (box.minY + box.maxY) / 2
      if (Math.abs(dx) > 1e-9) el.x = r6(el.x + dx)
      if (Math.abs(dy) > 1e-9) el.y = r6(el.y + dy)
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

/** Copies elements (z-order) into the editor clipboard. Not a project edit. */
export function copyElements(ids: readonly string[]): number {
  const project = useProjectStore.getState().project
  const scene = project ? activeScene(project) : undefined
  if (!scene) return 0
  const wanted = new Set(ids)
  const elements = scene.map.layers
    .flatMap((l) => l.elements.filter((e) => wanted.has(e.id)))
    .map((e) => plain(e))
  if (elements.length === 0) return 0
  useEditorStore.getState().setClipboard({ elements, pasteCount: 0 })
  return elements.length
}

/**
 * Pastes the clipboard into the active (or first editable) layer with new ids.
 * With `at` the group is centred there; otherwise it is shifted by one grid cell per paste.
 */
export function pasteElements(at?: Point): string[] {
  const editor = useEditorStore.getState()
  const clip = editor.clipboard
  if (!clip || clip.elements.length === 0) return []
  const out = edit<string[]>((draft) => {
    const scene = activeScene(draft)
    if (!scene) return []
    const layer = findLayer(scene, pickEditableLayerId(scene.map, editor.activeLayerId) ?? '')
    if (!layer) return []
    let dx: number
    let dy: number
    if (at) {
      const box = unionBBox(clip.elements.map(elementBBox))
      dx = box ? at.x - (box.minX + box.maxX) / 2 : 0
      dy = box ? at.y - (box.minY + box.maxY) / 2 : 0
    } else {
      dx = dy = scene.map.grid.metersPerCell * (clip.pasteCount + 1)
    }
    const created = clip.elements.map((el) => cloneElement(el, dx, dy))
    layer.elements.push(...created)
    return created.map((c) => c.id)
  }, [])
  if (out.changed) editor.bumpPasteCount()
  return out.result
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
    const elements = scene.map.layers[index].elements
    const tokens = new Set(elements.filter((e) => e.type === 'token').map((e) => e.id))
    const assets = new Set(elements.flatMap((e) => (e.type === 'image' ? [e.assetId] : [])))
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

/** How many tokens (all scenes) use the archetype. */
export function countTokensWithArchetype(project: Project, archetypeId: string): number {
  let n = 0
  for (const scene of project.scenes) {
    for (const layer of scene.map.layers) {
      for (const el of layer.elements) if (el.type === 'token' && el.archetypeId === archetypeId) n++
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
        for (const el of layer.elements) {
          if (el.type === 'token' && el.archetypeId === archetypeId) el.archetypeId = 'mook'
        }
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
