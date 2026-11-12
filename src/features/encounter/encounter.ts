import { flattenElements } from '@/model'
import type { Encounter, EncounterEntry, Project, Scene, TokenElement } from '@/model'

/** Pure rules and helpers of the combat tracker (no stores, no DOM). Cyberpunk RED core rules. */

export type WoundState = 'healthy' | 'seriouslyWounded' | 'mortallyWounded'

export const WOUND_LABELS: Record<Exclude<WoundState, 'healthy'>, string> = {
  seriouslyWounded: 'Ciężko ranny',
  mortallyWounded: 'Na skraju śmierci',
}

/** Cover-yellow tint of a seriously wounded token (matches the „Osłona” area colour). */
export const WOUND_YELLOW = '#C9A227'

/** Seriously wounded below half of max HP (rounded up), mortally wounded below 1 HP. */
export function woundState(hp: { current: number; max: number }): WoundState {
  if (hp.current < 1) return 'mortallyWounded'
  if (hp.current < Math.ceil(hp.max / 2)) return 'seriouslyWounded'
  return 'healthy'
}

export function clampHp(value: number, max: number): number {
  return Math.min(Math.max(Math.round(value), 0), max)
}

/** HP after taking `amount` damage (never below 0). */
export function applyDamage(hp: { current: number; max: number }, amount: number): number {
  return clampHp(hp.current - Math.abs(amount), hp.max)
}

/** HP after healing `amount` (never above max). */
export function applyHealing(hp: { current: number; max: number }, amount: number): number {
  return clampHp(hp.current + Math.abs(amount), hp.max)
}

/** Whole number >= 1 typed into the damage / healing field, or null. */
export function parseAmount(text: string): number | null {
  const t = text.trim()
  if (!/^\d+$/.test(t)) return null
  const n = Number(t)
  return n >= 1 ? n : null
}

/** Initiative = REF + 1d10 (no exploding die in this tool). `rng` returns [0, 1). */
export function rollInitiative(reflexes: number, rng: () => number = Math.random): number {
  return reflexes + 1 + Math.floor(rng() * 10)
}

/** Initiative descending; equal values keep the array order (stable sort). */
export function sortEntries<T extends { initiative: number }>(entries: readonly T[]): T[] {
  return [...entries].sort((a, b) => b.initiative - a.initiative)
}

export interface TurnState {
  round: number
  activeEntryId: string | null
}

/**
 * Next turn: first entry when nobody is active; after the last entry the round advances and the
 * order starts over. Nothing changes for an empty encounter.
 */
export function nextTurn(encounter: Pick<Encounter, 'round' | 'activeEntryId' | 'entries'>): TurnState {
  const ordered = sortEntries(encounter.entries)
  if (ordered.length === 0) return { round: encounter.round, activeEntryId: null }
  const index = ordered.findIndex((e) => e.id === encounter.activeEntryId)
  if (index < 0) return { round: encounter.round, activeEntryId: ordered[0].id }
  if (index + 1 < ordered.length) return { round: encounter.round, activeEntryId: ordered[index + 1].id }
  return { round: encounter.round + 1, activeEntryId: ordered[0].id }
}

/**
 * Previous turn: from the first entry back to the last one of the previous round (the round never
 * drops below 1; in round 1 the first entry stays active). Does nothing when nobody is active.
 */
export function prevTurn(encounter: Pick<Encounter, 'round' | 'activeEntryId' | 'entries'>): TurnState {
  const ordered = sortEntries(encounter.entries)
  const index = ordered.findIndex((e) => e.id === encounter.activeEntryId)
  if (index < 0) return { round: encounter.round, activeEntryId: encounter.activeEntryId }
  if (index > 0) return { round: encounter.round, activeEntryId: ordered[index - 1].id }
  if (encounter.round > 1) return { round: encounter.round - 1, activeEntryId: ordered[ordered.length - 1].id }
  return { round: encounter.round, activeEntryId: ordered[0].id }
}

/** Initiative of a Black ICE / Demon entry: it jumps to the top of the order. */
export function topInitiative(entries: readonly Pick<EncounterEntry, 'initiative'>[]): number {
  return entries.reduce((max, e) => Math.max(max, e.initiative), 0) + 1
}

// ------------------------------------------------------------------ rows (GM view)

export interface EncounterRow {
  entry: EncounterEntry
  kind: 'token' | 'netContent'
  label: string
  side: TokenElement['side'] | 'ice'
  /** Token behind a token entry. */
  token: TokenElement | null
  /** Token HP or, for NET content, the ICE's REZ. */
  hp: { current: number; max: number } | null
  wound: WoundState
  active: boolean
}

export function tokensOfScene(scene: Scene): Map<string, TokenElement> {
  const map = new Map<string, TokenElement>()
  // tokens inside groups count as well
  for (const { el } of flattenElements(scene.map)) if (el.type === 'token') map.set(el.id, el)
  return map
}

export const ICE_FALLBACK_LABEL = 'Czarny LOD'

/** Name of a NET content entry (card name), falling back to „Czarny LOD”. */
export function netContentLabel(project: Project, scene: Scene, entry: EncounterEntry): string {
  if (entry.ref.kind !== 'netContent') return ''
  const { floorId, contentId } = entry.ref
  const content = scene.net.floors.find((f) => f.id === floorId)?.contents.find((c) => c.id === contentId)
  if (content && (content.type === 'blackIce' || content.type === 'demon')) {
    const card = project.cards.find((c) => c.id === content.cardId)
    if (card) return card.name
  }
  return ICE_FALLBACK_LABEL
}

/** Rows of the tracker in turn order. */
export function buildRows(project: Project, scene: Scene): EncounterRow[] {
  const tokens = tokensOfScene(scene)
  const { activeEntryId } = scene.encounter
  const rows: EncounterRow[] = []
  for (const entry of sortEntries(scene.encounter.entries)) {
    const active = entry.id === activeEntryId
    if (entry.ref.kind === 'token') {
      const token = tokens.get(entry.ref.tokenId)
      if (!token) continue
      rows.push({
        entry,
        kind: 'token',
        label: token.label || 'Token',
        side: token.side,
        token,
        hp: token.hp,
        wound: woundState(token.hp),
        active,
      })
    } else {
      rows.push({
        entry,
        kind: 'netContent',
        label: netContentLabel(project, scene, entry),
        side: 'ice',
        token: null,
        hp: entry.rez,
        wound: 'healthy',
        active,
      })
    }
  }
  return rows
}

/** Id of the token whose turn it is (null for ICE or nobody). */
export function activeTokenId(scene: Scene): string | null {
  const entry = scene.encounter.entries.find((e) => e.id === scene.encounter.activeEntryId)
  return entry && entry.ref.kind === 'token' ? entry.ref.tokenId : null
}

export function encounterTokenIds(scene: Scene): Set<string> {
  const ids = new Set<string>()
  for (const e of scene.encounter.entries) if (e.ref.kind === 'token') ids.add(e.ref.tokenId)
  return ids
}

// ------------------------------------------------------------------ player view (M7 sends this)

export interface PlayerEncounterEntry {
  id: string
  label: string
  side: TokenElement['side']
  active: boolean
  /** Only for player tokens and tokens with „show HP to players”. */
  hp?: { current: number; max: number }
}

export interface PlayerEncounterView {
  round: number
  entries: PlayerEncounterEntry[]
}

/**
 * What the players may see of the encounter: turn order, side, active flag. HP only for player
 * tokens or tokens flagged `showHpToPlayers`; tokens hidden from players and NET content (Black
 * ICE / Demons, GM-only) are left out.
 */
export function playerEncounterView(project: Project, sceneId: string): PlayerEncounterView | null {
  const scene = project.scenes.find((s) => s.id === sceneId)
  if (!scene) return null
  const entries: PlayerEncounterEntry[] = []
  for (const row of buildRows(project, scene)) {
    const token = row.token
    if (!token || token.hiddenFromPlayers) continue
    const item: PlayerEncounterEntry = { id: row.entry.id, label: token.label, side: token.side, active: row.active }
    if (token.side === 'player' || token.showHpToPlayers) item.hp = { current: token.hp.current, max: token.hp.max }
    entries.push(item)
  }
  return { round: scene.encounter.round, entries }
}
