import { newId } from '@/model'
import type { Encounter, EncounterEntry, Project, Scene, TokenElement } from '@/model'
import { edit } from '../map/mapActions'
import {
  applyDamage,
  applyHealing,
  clampHp,
  nextTurn,
  prevTurn,
  rollInitiative,
  sortEntries,
  tokensOfScene,
  topInitiative,
} from './encounter'

/**
 * Store edits of the combat tracker, always on the active scene. Like mapActions: every function
 * is ONE `updateProject` (one undo step) and does nothing when the edit changes nothing.
 * The entries array is kept sorted by initiative (stable), so manual order breaks ties.
 */

type Rng = () => number

function activeScene(project: Project): Scene | undefined {
  return project.scenes.find((s) => s.id === project.activeSceneId)
}

/** Re-sorts the entries (stable) without touching the array when it is already in order. */
function normalize(encounter: Encounter): void {
  const sorted = sortEntries(encounter.entries)
  if (sorted.some((e, i) => e !== encounter.entries[i])) encounter.entries = sorted
}

/** Removes entries and hands the turn on when the active one is among them. */
function dropEntries(encounter: Encounter, ids: ReadonlySet<string>): boolean {
  if (!encounter.entries.some((e) => ids.has(e.id))) return false
  const before = sortEntries(encounter.entries)
  const activeIndex = before.findIndex((e) => e.id === encounter.activeEntryId)
  encounter.entries = encounter.entries.filter((e) => !ids.has(e.id))
  if (encounter.activeEntryId !== null && ids.has(encounter.activeEntryId)) {
    const kept = sortEntries(encounter.entries)
    encounter.activeEntryId = kept.length === 0 ? null : kept[Math.min(Math.max(activeIndex, 0), kept.length - 1)].id
  }
  return true
}

function tokenEntry(scene: Scene, tokenId: string): EncounterEntry | undefined {
  return scene.encounter.entries.find((e) => e.ref.kind === 'token' && e.ref.tokenId === tokenId)
}

/** Adds entries for tokens that are not in yet (initiative 0, or REF + 1d10 with `roll`). */
function addTokens(scene: Scene, tokenIds: readonly string[], roll: boolean, rng: Rng): number {
  const tokens = tokensOfScene(scene)
  let added = 0
  for (const id of tokenIds) {
    const token = tokens.get(id)
    if (!token || tokenEntry(scene, id)) continue
    scene.encounter.entries.push({
      id: newId(),
      ref: { kind: 'token', tokenId: id },
      initiative: roll && token.reflexes !== null ? rollInitiative(token.reflexes, rng) : 0,
      rez: null,
    })
    added++
  }
  if (added > 0) normalize(scene.encounter)
  return added
}

/** Adds the tokens that are not in the encounter yet; returns how many were added. */
export function addTokensToEncounter(tokenIds: readonly string[], options: { roll?: boolean; rng?: Rng } = {}): number {
  return edit<number>((draft) => {
    const scene = activeScene(draft)
    return scene ? addTokens(scene, tokenIds, options.roll ?? false, options.rng ?? Math.random) : 0
  }, 0).result
}

/** Every token of the active scene that is not in the encounter yet. */
export function addAllTokensToEncounter(options: { roll?: boolean; rng?: Rng } = {}): number {
  return edit<number>((draft) => {
    const scene = activeScene(draft)
    if (!scene) return 0
    return addTokens(scene, [...tokensOfScene(scene).keys()], options.roll ?? false, options.rng ?? Math.random)
  }, 0).result
}

/**
 * Adds a Black ICE / Demon of the NET as a combatant. Without an explicit initiative it jumps
 * to the top of the order (current maximum + 1). Refuses duplicates and missing content.
 */
export function addNetContentToEncounter(
  floorId: string,
  contentId: string,
  rez: { current: number; max: number },
  initiative?: number,
): boolean {
  return edit<boolean>((draft) => {
    const scene = activeScene(draft)
    if (!scene) return false
    const content = scene.net.floors.find((f) => f.id === floorId)?.contents.find((c) => c.id === contentId)
    if (!content) return false
    const exists = scene.encounter.entries.some(
      (e) => e.ref.kind === 'netContent' && e.ref.floorId === floorId && e.ref.contentId === contentId,
    )
    if (exists) return false
    const max = Math.max(1, Math.round(rez.max))
    scene.encounter.entries.push({
      id: newId(),
      ref: { kind: 'netContent', floorId, contentId },
      initiative: initiative ?? topInitiative(scene.encounter.entries),
      rez: { current: Math.min(Math.max(Math.round(rez.current), 0), max), max },
    })
    normalize(scene.encounter)
    return true
  }, false).result
}

export function removeEntries(entryIds: readonly string[]): boolean {
  const ids = new Set(entryIds)
  return edit<boolean>((draft) => {
    const scene = activeScene(draft)
    return scene ? dropEntries(scene.encounter, ids) : false
  }, false).changed
}

export function removeEntry(entryId: string): boolean {
  return removeEntries([entryId])
}

/** Removes the entries of the given tokens (menu: „Usuń z walki”). */
export function removeTokensFromEncounter(tokenIds: readonly string[]): boolean {
  const wanted = new Set(tokenIds)
  return edit<boolean>((draft) => {
    const scene = activeScene(draft)
    if (!scene) return false
    const ids = new Set(
      scene.encounter.entries.filter((e) => e.ref.kind === 'token' && wanted.has(e.ref.tokenId)).map((e) => e.id),
    )
    return dropEntries(scene.encounter, ids)
  }, false).changed
}

export function setInitiative(entryId: string, value: number): boolean {
  if (!Number.isFinite(value)) return false
  const initiative = Math.round(value)
  return edit<boolean>((draft) => {
    const scene = activeScene(draft)
    const entry = scene?.encounter.entries.find((e) => e.id === entryId)
    if (!scene || !entry || entry.initiative === initiative) return false
    entry.initiative = initiative
    normalize(scene.encounter)
    return true
  }, false).changed
}

export interface RollReport {
  rolled: number
  /** Entries without a REF value (NET content, tokens with REF unset): left untouched. */
  skipped: number
}

function rollEntries(scene: Scene, entries: readonly EncounterEntry[], rng: Rng): RollReport {
  const tokens = tokensOfScene(scene)
  const report: RollReport = { rolled: 0, skipped: 0 }
  for (const entry of entries) {
    const token = entry.ref.kind === 'token' ? tokens.get(entry.ref.tokenId) : undefined
    if (!token || token.reflexes === null) {
      report.skipped++
      continue
    }
    entry.initiative = rollInitiative(token.reflexes, rng)
    report.rolled++
  }
  if (report.rolled > 0) normalize(scene.encounter)
  return report
}

/** Rolls REF + 1d10 for the given entries (only tokens with REF; the rest is reported as skipped). */
export function rollFor(entryIds: readonly string[], rng: Rng = Math.random): RollReport {
  const wanted = new Set(entryIds)
  const empty: RollReport = { rolled: 0, skipped: 0 }
  return edit<RollReport>((draft) => {
    const scene = activeScene(draft)
    if (!scene) return empty
    return rollEntries(scene, scene.encounter.entries.filter((e) => wanted.has(e.id)), rng)
  }, empty).result
}

/** Rolls for every entry that has no initiative yet (initiative 0) and has a REF value. */
export function rollAllMissing(rng: Rng = Math.random): RollReport {
  const empty: RollReport = { rolled: 0, skipped: 0 }
  return edit<RollReport>((draft) => {
    const scene = activeScene(draft)
    if (!scene) return empty
    return rollEntries(scene, scene.encounter.entries.filter((e) => e.initiative === 0), rng)
  }, empty).result
}

export function rollAll(rng: Rng = Math.random): RollReport {
  const empty: RollReport = { rolled: 0, skipped: 0 }
  return edit<RollReport>((draft) => {
    const scene = activeScene(draft)
    return scene ? rollEntries(scene, scene.encounter.entries, rng) : empty
  }, empty).result
}

/** Puts tokens into the encounter if needed and rolls their initiative, all in one step (context menu). */
export function rollForTokens(tokenIds: readonly string[], rng: Rng = Math.random): RollReport {
  const wanted = new Set(tokenIds)
  const empty: RollReport = { rolled: 0, skipped: 0 }
  return edit<RollReport>((draft) => {
    const scene = activeScene(draft)
    if (!scene) return empty
    addTokens(scene, tokenIds, false, rng)
    const entries = scene.encounter.entries.filter((e) => e.ref.kind === 'token' && wanted.has(e.ref.tokenId))
    return rollEntries(scene, entries, rng)
  }, empty).result
}

export function nextTurnAction(): boolean {
  return edit<boolean>((draft) => {
    const scene = activeScene(draft)
    if (!scene || scene.encounter.entries.length === 0) return false
    const turn = nextTurn(scene.encounter)
    scene.encounter.round = turn.round
    scene.encounter.activeEntryId = turn.activeEntryId
    return true
  }, false).changed
}

export function prevTurnAction(): boolean {
  return edit<boolean>((draft) => {
    const scene = activeScene(draft)
    if (!scene || scene.encounter.entries.length === 0) return false
    const turn = prevTurn(scene.encounter)
    scene.encounter.round = turn.round
    scene.encounter.activeEntryId = turn.activeEntryId
    return true
  }, false).changed
}

export function setActiveEntry(entryId: string | null): boolean {
  return edit<boolean>((draft) => {
    const scene = activeScene(draft)
    if (!scene) return false
    if (entryId !== null && !scene.encounter.entries.some((e) => e.id === entryId)) return false
    scene.encounter.activeEntryId = entryId
    return true
  }, false).changed
}

/** Round 1, nobody active; entries (and their initiative) stay. */
export function resetEncounter(): boolean {
  return edit<boolean>((draft) => {
    const scene = activeScene(draft)
    if (!scene) return false
    scene.encounter.round = 1
    scene.encounter.activeEntryId = null
    return true
  }, false).changed
}

/** Removes every entry and starts over at round 1. */
export function clearEncounter(): boolean {
  return edit<boolean>((draft) => {
    const scene = activeScene(draft)
    if (!scene) return false
    scene.encounter.entries = []
    scene.encounter.activeEntryId = null
    scene.encounter.round = 1
    return true
  }, false).changed
}

// ------------------------------------------------------------------ HP / REZ

type RezEntry = EncounterEntry & { rez: { current: number; max: number } }
type Target = { token: TokenElement } | { entry: RezEntry }

/** Resolves an entry id or a token id to the thing that holds the HP (token) or REZ (NET entry). */
function resolveTarget(scene: Scene, id: string): Target | null {
  const entry = scene.encounter.entries.find((e) => e.id === id)
  if (entry) {
    if (entry.ref.kind === 'token') {
      const token = tokensOfScene(scene).get(entry.ref.tokenId)
      return token ? { token } : null
    }
    return entry.rez ? { entry: entry as RezEntry } : null
  }
  const token = tokensOfScene(scene).get(id)
  return token ? { token } : null
}

function changeHp(id: string, compute: (hp: { current: number; max: number }) => number): boolean {
  return edit<boolean>((draft) => {
    const scene = activeScene(draft)
    const target = scene ? resolveTarget(scene, id) : null
    if (!target) return false
    const hp = 'token' in target ? target.token.hp : target.entry.rez
    const next = compute(hp)
    if (next === hp.current) return false
    hp.current = next
    return true
  }, false).changed
}

/** Damage to a token (by token or entry id) or to an ICE's REZ. */
export function damage(id: string, amount: number): boolean {
  if (!Number.isFinite(amount) || amount <= 0) return false
  return changeHp(id, (hp) => applyDamage(hp, amount))
}

export function heal(id: string, amount: number): boolean {
  if (!Number.isFinite(amount) || amount <= 0) return false
  return changeHp(id, (hp) => applyHealing(hp, amount))
}

export function setHp(id: string, current: number): boolean {
  if (!Number.isFinite(current)) return false
  return changeHp(id, (hp) => clampHp(current, hp.max))
}

/**
 * Moves an entry one place up or down. The entry takes over the initiative of the neighbour it
 * passes, so the order stays consistent with the initiative sort.
 */
export function moveEntry(entryId: string, direction: 'up' | 'down'): boolean {
  return edit<boolean>((draft) => {
    const scene = activeScene(draft)
    if (!scene) return false
    const ordered = sortEntries(scene.encounter.entries)
    const index = ordered.findIndex((e) => e.id === entryId)
    const swapWith = direction === 'up' ? index - 1 : index + 1
    if (index < 0 || swapWith < 0 || swapWith >= ordered.length) return false
    const moving = ordered[index]
    const neighbour = ordered[swapWith]
    moving.initiative = neighbour.initiative
    ordered[index] = neighbour
    ordered[swapWith] = moving
    scene.encounter.entries = ordered
    return true
  }, false).changed
}
