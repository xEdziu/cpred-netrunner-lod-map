import {
  createFloor,
  DIFFICULTY_DV,
  newId,
  walkElements,
} from '@/model'
import type {
  Card,
  Difficulty,
  Floor,
  FloorContent,
  FloorContentType,
  LibraryCard,
  Project,
  Scene,
} from '@/model'
import { useCyberdeckStore } from '@/store/cyberdeckStore'
import { BOOK_CARDS } from '../cyberdeck/seedCards'
import { sortEntries, topInitiative } from '../encounter/encounter'
import { dropEncounterEntries, edit } from '../map/mapActions'
import { rollFloorContent } from './generator/fill'
import { itemsToContents, type GeneratedArchitecture } from './generator/generate'
import { createDice, randomSeed } from './generator/rng'
import { itemsKey, type GenItem } from './generator/tables'
import { buildTree, floorLabels, floorNumber, LOBBY_FLOORS, subtreeIds } from './netTree'

/**
 * Store edits of the NET architecture on the active scene. Like mapActions: every function is ONE
 * `updateProject` (one undo step), does nothing when the edit would change nothing, and keeps the
 * project valid (reveal, encounter and device links never dangle). Sibling order = order in
 * `floors`. Cards stay in `project.cards` after their content is gone (cheap, no garbage
 * collection).
 */

function activeScene(project: Project): Scene | undefined {
  return project.scenes.find((s) => s.id === project.activeSceneId)
}

const clampDv = (value: number): number => Math.min(30, Math.max(0, Math.round(value)))

const contentOf = (scene: Scene, floorId: string, contentId: string): FloorContent | undefined =>
  scene.net.floors.find((f) => f.id === floorId)?.contents.find((c) => c.id === contentId)

// ------------------------------------------------------------------ integrity helpers

/**
 * Drops everything that pointed at removed floors / contents: reveal ids, encounter entries and
 * the node link of devices.
 */
function cleanupRefs(scene: Scene, floorIds: ReadonlySet<string>, contentIds: ReadonlySet<string>): void {
  if (floorIds.size > 0 && scene.reveal.floorIds.some((id) => floorIds.has(id))) {
    scene.reveal.floorIds = scene.reveal.floorIds.filter((id) => !floorIds.has(id))
  }
  dropEncounterEntries(
    scene,
    (e) => e.ref.kind === 'netContent' && (floorIds.has(e.ref.floorId) || contentIds.has(e.ref.contentId)),
  )
  for (const layer of scene.map.layers) {
    walkElements(layer.elements, (el) => {
      if (el.type === 'device' && el.nodeRef && (floorIds.has(el.nodeRef.floorId) || contentIds.has(el.nodeRef.contentId))) {
        el.nodeRef = null
      }
    })
  }
}

// ------------------------------------------------------------------ impact of a deletion

export type DeleteMode = 'subtree' | 'lift'

export interface DeleteImpact {
  floors: number
  contents: number
  /** Devices linked to a Węzeł kontrolny that goes away. */
  devices: number
  /** Combat entries of a Black ICE / Demon that goes away. */
  encounterEntries: number
}

/** What deleting the floor would take with it (for the confirmation dialog). */
export function deleteImpact(scene: Scene, floorId: string, mode: DeleteMode): DeleteImpact {
  const tree = buildTree(scene.net)
  const floors = new Set(mode === 'subtree' ? subtreeIds(tree, floorId) : [floorId])
  const contents = new Set<string>()
  for (const id of floors) for (const c of tree.byId.get(id)?.contents ?? []) contents.add(c.id)
  let devices = 0
  for (const layer of scene.map.layers) {
    walkElements(layer.elements, (el) => {
      if (el.type === 'device' && el.nodeRef && floors.has(el.nodeRef.floorId)) devices++
    })
  }
  const encounterEntries = scene.encounter.entries.filter(
    (e) => e.ref.kind === 'netContent' && floors.has(e.ref.floorId),
  ).length
  return { floors: floors.size, contents: contents.size, devices, encounterEntries }
}

/** Whether `mode` is allowed for the floor (lifting the root needs at most one child). */
export function canDelete(scene: Scene, floorId: string, mode: DeleteMode): boolean {
  const floor = scene.net.floors.find((f) => f.id === floorId)
  if (!floor) return false
  if (mode === 'subtree') return true
  const kids = scene.net.floors.filter((f) => f.parentId === floorId).length
  return floor.parentId !== null || kids <= 1
}

// ------------------------------------------------------------------ floors

/** Creates the lobby floor of an empty architecture. */
export function addRootFloor(): string | null {
  return edit<string | null>((draft) => {
    const scene = activeScene(draft)
    if (!scene || scene.net.floors.length > 0) return null
    const floor = createFloor(null)
    scene.net.floors.push(floor)
    return floor.id
  }, null).result
}

/**
 * New floor right below `floorId`, continuing the trunk: it becomes the FIRST child and the former
 * first child moves below it (insert between).
 */
export function addFloorBelow(floorId: string): string | null {
  return edit<string | null>((draft) => {
    const scene = activeScene(draft)
    if (!scene || !scene.net.floors.some((f) => f.id === floorId)) return null
    const floors = scene.net.floors
    const floor = createFloor(floorId)
    const firstIndex = floors.findIndex((f) => f.parentId === floorId)
    if (firstIndex < 0) {
      floors.push(floor)
    } else {
      floors[firstIndex].parentId = floor.id
      floors.splice(firstIndex, 0, floor)
    }
    return floor.id
  }, null).result
}

/** Why a branch cannot start at the floor (null = it can). */
export function branchBlockReason(scene: Scene, floorId: string): string | null {
  const tree = buildTree(scene.net)
  const n = floorNumber(tree, floorId)
  if (n === 0) return 'Nie ma takiego piętra'
  if (n <= LOBBY_FLOORS) return `Odgałęzienia mogą zaczynać się dopiero poniżej piętra ${LOBBY_FLOORS} (Lobby)`
  return null
}

/** New floor appended as the LAST child of `floorId` (a branch). Not allowed in the Lobby. */
export function addBranch(floorId: string): string | null {
  return edit<string | null>((draft) => {
    const scene = activeScene(draft)
    if (!scene || branchBlockReason(scene, floorId) !== null) return null
    const floor = createFloor(floorId)
    scene.net.floors.push(floor)
    return floor.id
  }, null).result
}

/**
 * Deletes the floor: with its whole subtree, or (`lift`) only the floor while its children move up
 * to its parent and take its place among the siblings (a deleted root with one child hands the root
 * to that child; with several children `lift` is refused).
 */
export function deleteFloor(floorId: string, mode: DeleteMode): boolean {
  return edit<boolean>((draft) => {
    const scene = activeScene(draft)
    if (!scene || !canDelete(scene, floorId, mode)) return false
    const floors = scene.net.floors
    const target = floors.find((f) => f.id === floorId)
    if (!target) return false
    const tree = buildTree(scene.net)
    const removedFloors = new Set(mode === 'subtree' ? subtreeIds(tree, floorId) : [floorId])
    const removedContents = new Set<string>()
    for (const f of floors) if (removedFloors.has(f.id)) for (const c of f.contents) removedContents.add(c.id)

    if (mode === 'lift') {
      const lifted = floors.filter((f) => f.parentId === floorId)
      const liftedIds = new Set(lifted.map((f) => f.id))
      for (const f of lifted) f.parentId = target.parentId
      const next: Floor[] = []
      for (const f of floors) {
        if (f.id === floorId) next.push(...lifted)
        else if (!liftedIds.has(f.id)) next.push(f)
      }
      scene.net.floors = next
    } else {
      scene.net.floors = floors.filter((f) => !removedFloors.has(f.id))
    }
    cleanupRefs(scene, removedFloors, removedContents)
    return true
  }, false).result
}

/** Swaps the floor with its previous / next sibling. */
export function moveFloor(floorId: string, direction: 'up' | 'down'): boolean {
  return edit<boolean>((draft) => {
    const scene = activeScene(draft)
    if (!scene) return false
    const floors = scene.net.floors
    const floor = floors.find((f) => f.id === floorId)
    if (!floor || floor.parentId === null) return false
    const siblings = floors.filter((f) => f.parentId === floor.parentId)
    const at = siblings.findIndex((f) => f.id === floorId)
    const other = siblings[direction === 'up' ? at - 1 : at + 1]
    if (!other) return false
    const a = floors.indexOf(floor)
    const b = floors.indexOf(other)
    ;[floors[a], floors[b]] = [floors[b], floors[a]]
    return true
  }, false).result
}

export function toggleFloorRevealed(floorId: string, revealed?: boolean): boolean {
  return edit<boolean>((draft) => {
    const scene = activeScene(draft)
    if (!scene || !scene.net.floors.some((f) => f.id === floorId)) return false
    const has = scene.reveal.floorIds.includes(floorId)
    const want = revealed ?? !has
    if (want === has) return false
    scene.reveal.floorIds = want
      ? [...scene.reveal.floorIds, floorId]
      : scene.reveal.floorIds.filter((id) => id !== floorId)
    return true
  }, false).result
}

// ------------------------------------------------------------------ difficulty

export function setDifficulty(difficulty: Difficulty): boolean {
  return edit<boolean>((draft) => {
    const scene = activeScene(draft)
    if (!scene || scene.net.difficulty === difficulty) return false
    scene.net.difficulty = difficulty
    return true
  }, false).result
}

/** Sets the DV of every Hasło / Plik / Węzeł kontrolny to the architecture's difficulty. */
export function applyDifficultyDv(): boolean {
  return edit<boolean>((draft) => {
    const scene = activeScene(draft)
    if (!scene) return false
    const dv = DIFFICULTY_DV[scene.net.difficulty]
    let changed = false
    for (const f of scene.net.floors) {
      for (const c of f.contents) {
        if ((c.type === 'password' || c.type === 'file' || c.type === 'controlNode') && c.dv !== dv) {
          c.dv = dv
          changed = true
        }
      }
    }
    return changed
  }, false).result
}

// ------------------------------------------------------------------ contents

export interface ContentInit {
  dv?: number
  name?: string
  note?: string
  text?: string
  /** Required for blackIce / demon: a card of `project.cards` with the same type. */
  cardId?: string
}

function buildContent(scene: Scene, cards: readonly Card[], type: FloorContentType, init: ContentInit): FloorContent | null {
  const id = newId()
  const dv = clampDv(init.dv ?? DIFFICULTY_DV[scene.net.difficulty])
  switch (type) {
    case 'password':
      return { id, type, dv }
    case 'file':
      return { id, type, dv, name: (init.name ?? '').slice(0, 80), note: (init.note ?? '').slice(0, 2000) }
    case 'controlNode':
      return { id, type, dv, name: (init.name ?? '').slice(0, 80) }
    case 'note':
      return { id, type, text: (init.text ?? '').slice(0, 2000) }
    case 'blackIce':
    case 'demon': {
      const card = cards.find((c) => c.id === init.cardId)
      return card && card.type === type ? { id, type, cardId: card.id } : null
    }
  }
}

/** Appends a content item; returns its id (null for an unknown floor or a missing / wrong card). */
export function addContent(floorId: string, type: FloorContentType, init: ContentInit = {}): string | null {
  return edit<string | null>((draft) => {
    const scene = activeScene(draft)
    const floor = scene?.net.floors.find((f) => f.id === floorId)
    if (!scene || !floor) return null
    const content = buildContent(scene, draft.cards, type, init)
    if (!content) return null
    floor.contents.push(content)
    return content.id
  }, null).result
}

export type ContentPatch = ContentInit

/** Updates the editable fields of a content item that make sense for its type. */
export function updateContent(floorId: string, contentId: string, patch: ContentPatch): boolean {
  return edit<boolean>((draft) => {
    const scene = activeScene(draft)
    const content = scene ? contentOf(scene, floorId, contentId) : undefined
    if (!content) return false
    let changed = false
    function set<T>(current: T, next: T, apply: (v: T) => void): void {
      if (current !== next) {
        apply(next)
        changed = true
      }
    }
    if ('dv' in content && patch.dv !== undefined) set(content.dv, clampDv(patch.dv), (v) => (content.dv = v))
    if ((content.type === 'file' || content.type === 'controlNode') && patch.name !== undefined) {
      set(content.name, patch.name.slice(0, 80), (v) => (content.name = v))
    }
    if (content.type === 'file' && patch.note !== undefined) {
      set(content.note, patch.note.slice(0, 2000), (v) => (content.note = v))
    }
    if (content.type === 'note' && patch.text !== undefined) {
      set(content.text, patch.text.slice(0, 2000), (v) => (content.text = v))
    }
    if ((content.type === 'blackIce' || content.type === 'demon') && patch.cardId !== undefined) {
      const card = draft.cards.find((c) => c.id === patch.cardId)
      if (card && card.type === content.type) set(content.cardId, card.id, (v) => (content.cardId = v))
    }
    return changed
  }, false).result
}

export function removeContent(floorId: string, contentId: string): boolean {
  return edit<boolean>((draft) => {
    const scene = activeScene(draft)
    const floor = scene?.net.floors.find((f) => f.id === floorId)
    if (!scene || !floor) return false
    const at = floor.contents.findIndex((c) => c.id === contentId)
    if (at < 0) return false
    floor.contents.splice(at, 1)
    cleanupRefs(scene, new Set(), new Set([contentId]))
    return true
  }, false).result
}

export type ContentMove = { direction: 'up' | 'down' } | { floorId: string }

/**
 * Moves a content item one place within its floor or to the end of another floor; the combat
 * entry and the device links of the item follow it.
 */
export function moveContent(floorId: string, contentId: string, to: ContentMove): boolean {
  return edit<boolean>((draft) => {
    const scene = activeScene(draft)
    const floor = scene?.net.floors.find((f) => f.id === floorId)
    if (!scene || !floor) return false
    const at = floor.contents.findIndex((c) => c.id === contentId)
    if (at < 0) return false
    if ('direction' in to) {
      const next = to.direction === 'up' ? at - 1 : at + 1
      if (next < 0 || next >= floor.contents.length) return false
      ;[floor.contents[at], floor.contents[next]] = [floor.contents[next], floor.contents[at]]
      return true
    }
    if (to.floorId === floorId) return false
    const dest = scene.net.floors.find((f) => f.id === to.floorId)
    if (!dest) return false
    const [item] = floor.contents.splice(at, 1)
    dest.contents.push(item)
    for (const e of scene.encounter.entries) {
      if (e.ref.kind === 'netContent' && e.ref.contentId === contentId) e.ref.floorId = dest.id
    }
    for (const layer of scene.map.layers) {
      walkElements(layer.elements, (el) => {
        if (el.type === 'device' && el.nodeRef?.contentId === contentId) el.nodeRef.floorId = dest.id
      })
    }
    return true
  }, false).result
}

// ------------------------------------------------------------------ library cards

/**
 * Makes sure the project holds the card (copied once from the library; image deduplicated among the
 * project's assets) and returns the id to use. A same-id card of another type is kept apart.
 */
function copyCardIntoProject(draft: Project, libraryCard: LibraryCard, type: 'blackIce' | 'demon'): string {
  let cardId = libraryCard.id
  const existing = draft.cards.find((c) => c.id === cardId)
  if (existing && existing.type === type) return cardId
  if (existing) cardId = newId() // same id, other type: keep both
  let imageAssetId: string | null = null
  if (libraryCard.image) {
    const image = libraryCard.image
    const same = Object.entries(draft.assets).find(([, a]) => a.mime === image.mime && a.dataUrl === image.dataUrl)
    if (same) {
      imageAssetId = same[0]
    } else {
      imageAssetId = newId()
      draft.assets[imageAssetId] = { mime: image.mime, dataUrl: image.dataUrl }
    }
  }
  draft.cards.push({
    id: cardId,
    type,
    name: libraryCard.name,
    subtype: libraryCard.subtype,
    stats: { ...libraryCard.stats },
    effect: libraryCard.effect,
    price: libraryCard.price,
    imageAssetId,
    source: libraryCard.source,
  })
  return cardId
}

export type PlaceResult = { ok: true; contentId: string } | { ok: false; reason: string }

export const ONLY_ICE_REASON = 'Na piętrze można umieścić tylko Czarny LOD albo Demona'

/**
 * Copies a card of the Cyberdeck library into the project (once; image deduplicated among the
 * project's assets) and puts it on the floor as Black ICE / Demon. Other card types are refused.
 */
export function placeLibraryCard(floorId: string, libraryCard: LibraryCard): PlaceResult {
  const fail = { ok: false, reason: ONLY_ICE_REASON } as const
  if (libraryCard.type !== 'blackIce' && libraryCard.type !== 'demon') return fail
  const type = libraryCard.type
  const { result, changed } = edit<PlaceResult | null>((draft) => {
    const scene = activeScene(draft)
    const floor = scene?.net.floors.find((f) => f.id === floorId)
    if (!scene || !floor) return null
    const cardId = copyCardIntoProject(draft, libraryCard, type)
    const content: FloorContent = { id: newId(), type, cardId }
    floor.contents.push(content)
    return { ok: true, contentId: content.id }
  }, null)
  return changed && result ? result : { ok: false, reason: 'Nie znaleziono piętra' }
}

// ------------------------------------------------------------------ combat

/** REZ of a card used when the content joins the encounter (a card without REZ counts as 1). */
export function iceRez(card: Pick<Card, 'stats'> | undefined): { current: number; max: number } {
  const rez = Math.max(1, card?.stats.rez ?? 1)
  return { current: rez, max: rez }
}

/**
 * Puts every Black ICE / Demon of the floor that is not in the encounter yet at the top of the
 * initiative order (each one above the previous). Returns how many were added.
 */
export function addFloorIceToEncounter(floorId: string): number {
  return edit<number>((draft) => {
    const scene = activeScene(draft)
    const floor = scene?.net.floors.find((f) => f.id === floorId)
    if (!scene || !floor) return 0
    let added = 0
    for (const c of floor.contents) {
      if (c.type !== 'blackIce' && c.type !== 'demon') continue
      const inFight = scene.encounter.entries.some(
        (e) => e.ref.kind === 'netContent' && e.ref.floorId === floorId && e.ref.contentId === c.id,
      )
      if (inFight) continue
      const rez = iceRez(draft.cards.find((card) => card.id === c.cardId))
      scene.encounter.entries.push({
        id: newId(),
        ref: { kind: 'netContent', floorId, contentId: c.id },
        initiative: topInitiative(scene.encounter.entries),
        rez,
      })
      added++
    }
    if (added > 0) scene.encounter.entries = sortEntries(scene.encounter.entries)
    return added
  }, 0).result
}

// ------------------------------------------------------------------ generator

/** Library card for a book id; the seed card when the GM deleted or hid it in the library. */
function bookCard(bookId: string): LibraryCard | undefined {
  const lib = useCyberdeckStore.getState().cards.find((c) => c.id === bookId)
  return lib && !lib.hidden && lib.type === 'blackIce' ? lib : BOOK_CARDS.find((c) => c.id === bookId)
}

/** Copies the needed Black ICE cards into the project and maps book ids to the project card ids. */
function importBookCards(draft: Project, bookIds: Iterable<string>): Map<string, string> {
  const map = new Map<string, string>()
  for (const bookId of bookIds) {
    const card = bookCard(bookId)
    if (card) map.set(bookId, copyCardIntoProject(draft, card, 'blackIce'))
  }
  return map
}

const GENERATED_TYPES: ReadonlySet<FloorContentType> = new Set(['password', 'file', 'controlNode', 'blackIce'])

/** Whether the architecture has any floor (the generator then asks before replacing it). */
export const hasArchitecture = (scene: Scene): boolean => scene.net.floors.length > 0

/**
 * Replaces the scene's NET architecture with a generated one: difficulty, floors, and the Black ICE
 * cards (copied from the Cyberdeck library, or from the book seed). Everything that pointed at the
 * old floors (reveal, encounter entries, device links) is removed. Refuses to overwrite an existing
 * architecture unless `replace` is set. One undo step.
 */
export function applyGeneratedArchitecture(result: GeneratedArchitecture, options: { replace: boolean }): boolean {
  return edit<boolean>((draft) => {
    const scene = activeScene(draft)
    if (!scene) return false
    if (hasArchitecture(scene) && !options.replace) return false
    const oldFloors = new Set(scene.net.floors.map((f) => f.id))
    const oldContents = new Set(scene.net.floors.flatMap((f) => f.contents.map((c) => c.id)))
    const cards = importBookCards(draft, result.cardIds)
    const net = structuredClone(result.net)
    for (const floor of net.floors) {
      for (const c of floor.contents) {
        if (c.type === 'blackIce') c.cardId = cards.get(c.cardId) ?? c.cardId
      }
      // a card missing everywhere cannot be placed: drop the dangling content
      floor.contents = floor.contents.filter((c) => c.type !== 'blackIce' || draft.cards.some((card) => card.id === c.cardId))
    }
    scene.net = net
    cleanupRefs(scene, oldFloors, oldContents)
    return true
  }, false).result
}

export interface RerollResult {
  /** Label of the floor („4B”) and the Polish roll line. */
  label: string
  log: string
}

/**
 * Re-rolls the generated contents of one floor (Hasło, Plik, Węzeł kontrolny, Czarny LOD; notes and
 * Demons stay) with the table of its depth, avoiding passwords / Black ICE results already present
 * elsewhere in the architecture (or on the floor itself). One undo step.
 */
export function rerollFloor(floorId: string, seed: string = randomSeed()): RerollResult | null {
  return edit<RerollResult | null>((draft) => {
    const scene = activeScene(draft)
    const floor = scene?.net.floors.find((f) => f.id === floorId)
    if (!scene || !floor) return null
    const tree = buildTree(scene.net)
    const depth = tree.depth.get(floorId)
    if (depth === undefined) return null
    // keys of every floor, this one included (a re-roll should give something new)
    const taken = new Set<string>()
    for (const other of scene.net.floors) {
      const items: GenItem[] = []
      for (const c of other.contents) {
        if (c.type === 'password' || c.type === 'file' || c.type === 'controlNode') items.push({ kind: c.type, dv: c.dv })
        else if (c.type === 'blackIce') items.push({ kind: 'ice', cardId: bookIdOf(draft, c.cardId) })
      }
      if (items.length > 0) taken.add(itemsKey(items))
    }
    const label = floorLabels(scene.net).get(floorId) ?? '?'
    const rolled = rollFloorContent(createDice(seed), depth, scene.net.difficulty, taken, label)
    const removed = floor.contents.filter((c) => GENERATED_TYPES.has(c.type))
    const cards = importBookCards(
      draft,
      rolled.result.items.flatMap((i) => (i.kind === 'ice' ? [i.cardId] : [])),
    )
    const fresh = itemsToContents(rolled.result.items, (id) => cards.get(id) ?? id).filter(
      (c) => c.type !== 'blackIce' || draft.cards.some((card) => card.id === c.cardId),
    )
    floor.contents = [...fresh, ...floor.contents.filter((c) => !GENERATED_TYPES.has(c.type))]
    cleanupRefs(scene, new Set(), new Set(removed.map((c) => c.id)))
    return { label, log: rolled.log }
  }, null).result
}

/** Book id of a project card (`book:<slug>`) when it was copied from the book; else its own id. */
function bookIdOf(project: Project, cardId: string): string {
  return cardId.startsWith('book:') ? cardId : (BOOK_CARDS.find((b) => b.name === project.cards.find((c) => c.id === cardId)?.name)?.id ?? cardId)
}
