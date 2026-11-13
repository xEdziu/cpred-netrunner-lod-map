import { DIFFICULTIES, DIFFICULTY_DV } from '@/model'
import type { Card, NetArchitecture } from '@/model'
import { bottomFloorId, buildTree, deepestLeaves, floorLabels, floorNumber, isLobbyFloor, LOBBY_FLOORS } from './netTree'

/** Advice for the GM from the rulebook (floors 3–18, one Demon per 6 floors, …). Never blocks editing. */

export const MIN_FLOORS = 3
export const MAX_FLOORS = 18

export type HintSeverity = 'warning' | 'info'

export interface NetHint {
  /** Stable per rule + floor, usable as a React key. */
  id: string
  severity: HintSeverity
  floorId: string | null
  message: string
}

/** How many Demons an architecture of `floorCount` floors may hold. */
export const maxDemons = (floorCount: number): number => Math.max(1, Math.floor(floorCount / 6))

/**
 * `linkedNodeIds` (content ids of the control nodes that have a device on the map) turns on the hint
 * about control nodes without any device; leave it out when the map has no devices at all.
 */
export function netHints(
  net: NetArchitecture,
  cards: readonly Card[] = [],
  linkedNodeIds?: ReadonlySet<string>,
): NetHint[] {
  void cards
  const hints: NetHint[] = []
  const total = net.floors.length
  if (total === 0) return hints
  const tree = buildTree(net)
  const labels = floorLabels(net)
  const label = (id: string): string => `piętro ${labels.get(id) ?? '?'}`
  const add = (hint: Omit<NetHint, 'id'> & { key: string }): void => {
    const { key, ...rest } = hint
    hints.push({ id: `${key}:${hint.floorId ?? '-'}`, ...rest })
  }

  if (total < MIN_FLOORS) {
    add({
      key: 'few-floors',
      severity: 'warning',
      floorId: null,
      message: `Za mało pięter: ${total}. Architektura ma mieć od ${MIN_FLOORS} do ${MAX_FLOORS} pięter.`,
    })
  } else if (total > MAX_FLOORS) {
    add({
      key: 'many-floors',
      severity: 'warning',
      floorId: null,
      message: `Za dużo pięter: ${total}. Architektura ma mieć od ${MIN_FLOORS} do ${MAX_FLOORS} pięter.`,
    })
  }

  // Lobby (floors 1-2) cannot branch
  for (const f of net.floors) {
    if (floorNumber(tree, f.id) <= LOBBY_FLOORS && (tree.children.get(f.id)?.length ?? 0) > 1) {
      add({
        key: 'lobby-branch',
        severity: 'warning',
        floorId: f.id,
        message: `Odgałęzienia mogą zaczynać się dopiero poniżej piętra ${LOBBY_FLOORS}: ${label(f.id)} należy do Lobby.`,
      })
    }
  }

  // exactly one strictly longest branch
  if (total > 1 && deepestLeaves(tree).length > 1 && bottomFloorId(tree) === null) {
    add({
      key: 'longest-tie',
      severity: 'warning',
      floorId: null,
      message: 'Brak jednej najdłuższej gałęzi: kilka gałęzi kończy się na tej samej głębokości, a dno ma być jedno.',
    })
  }

  // Demons: at most max(1, floor(N / 6)), never two on one floor
  let demons = 0
  for (const f of net.floors) {
    const onFloor = f.contents.filter((c) => c.type === 'demon').length
    demons += onFloor
    if (onFloor > 1) {
      add({
        key: 'demons-on-floor',
        severity: 'warning',
        floorId: f.id,
        message: `Dwa lub więcej Demonów na jednym piętrze (${label(f.id)}): ${onFloor}.`,
      })
    }
  }
  const allowed = maxDemons(total)
  if (demons > allowed) {
    add({
      key: 'too-many-demons',
      severity: 'warning',
      floorId: null,
      message: `Za dużo Demonów: ${demons}. Przy ${total} piętrach dozwolony najwyżej ${allowed} (jeden na 6 pięter).`,
    })
  }

  // DV versus the architecture's difficulty (a „boss” floor one tier higher is fine)
  const base = DIFFICULTIES.indexOf(net.difficulty)
  const allowedDv = new Set<number>([DIFFICULTY_DV[net.difficulty]])
  const boss = DIFFICULTIES[base + 1]
  if (boss) allowedDv.add(DIFFICULTY_DV[boss])
  // the book's Lobby table (floors 1–2) uses PT 6 and PT 8 at every difficulty
  const lobbyDv = new Set<number>([...allowedDv, 6, 8])
  for (const f of net.floors) {
    const allowed = isLobbyFloor(tree, f.id) ? lobbyDv : allowedDv
    for (const c of f.contents) {
      if ((c.type === 'password' || c.type === 'file' || c.type === 'controlNode') && !allowed.has(c.dv)) {
        add({
          key: `dv-${c.id}`,
          severity: 'info',
          floorId: f.id,
          message: `PT ${c.dv} na ${label(f.id)} odbiega od poziomu trudności (PT ${DIFFICULTY_DV[net.difficulty]}${boss ? `, piętro-boss ${DIFFICULTY_DV[boss]}` : ''}).`,
        })
      }
    }
  }

  for (const f of net.floors) {
    if (f.contents.length === 0) {
      add({ key: 'empty', severity: 'info', floorId: f.id, message: `Puste piętro (${label(f.id)}).` })
    }
  }

  if (linkedNodeIds) {
    for (const f of net.floors) {
      for (const c of f.contents) {
        if (c.type === 'controlNode' && !linkedNodeIds.has(c.id)) {
          add({ key: `node-unlinked-${c.id}`, severity: 'info', floorId: f.id, message: `Węzeł kontrolny bez urządzeń (${label(f.id)}).` })
        }
      }
    }
  }

  return hints
}
