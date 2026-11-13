import type { Difficulty } from '@/model'
import { LOBBY_FLOORS } from '../netTree'
import type { Dice } from './rng'
import { contentResult, lobbyResult, mustBeUnique, type TableResult } from './tables'

/**
 * Step 2 of the rulebook: floors 1–2 (Lobby) roll 1k6 on the Lobby table, the others 3k6 on the
 * column of the chosen difficulty. Passwords and Programs (Black ICE) that were already rolled in
 * this Architecture are re-rolled; files and control nodes may repeat.
 */

/** Re-rolls of one floor before a repeat is accepted. */
export const MAX_REROLLS = 50

export interface FloorRoll {
  result: TableResult
  /** One Polish line, e.g. „Piętro 4: 3k6 = 13 → Żmija”. */
  log: string
}

export const isLobbyDepth = (depth: number): boolean => depth < LOBBY_FLOORS

/**
 * Rolls the contents of one floor. `taken` holds the keys already used in the Architecture and is
 * extended with the accepted result.
 */
export function rollFloorContent(
  dice: Dice,
  depth: number,
  difficulty: Difficulty,
  taken: Set<string>,
  label: string,
): FloorRoll {
  const lobby = isLobbyDepth(depth)
  const dieName = lobby ? '1k6' : '3k6'
  const steps: string[] = []
  let result: TableResult
  for (let attempt = 0; ; attempt++) {
    const roll = lobby ? dice.d(6) : dice.roll(3, 6)
    result = lobby ? lobbyResult(roll) : contentResult(difficulty, roll)
    const repeated = mustBeUnique(result.items) && taken.has(result.key)
    if (!repeated) {
      steps.push(`${dieName} = ${roll} → ${result.label}`)
      break
    }
    if (attempt >= MAX_REROLLS) {
      steps.push(`${dieName} = ${roll} → ${result.label} (powtórka, limit przerzutów — zostaje)`)
      break
    }
    steps.push(`${dieName} = ${roll} → ${result.label} (powtórka, przerzut)`)
  }
  taken.add(result.key)
  return { result, log: `Piętro ${label}: ${steps.join('; ')}` }
}

export interface FillSlot {
  id: string
  depth: number
  /** Floor label for the log („4”, „5B”). */
  label: string
}

/** Fills the floors top-down (by depth, trunk before branches = input order). */
export function fillFloors(
  dice: Dice,
  slots: readonly FillSlot[],
  difficulty: Difficulty,
  taken: Set<string> = new Set(),
): { results: Map<string, TableResult>; log: string[] } {
  const order = slots.map((slot, index) => ({ slot, index })).sort((a, b) => a.slot.depth - b.slot.depth || a.index - b.index)
  const results = new Map<string, TableResult>()
  const log: string[] = []
  for (const { slot } of order) {
    const rolled = rollFloorContent(dice, slot.depth, difficulty, taken, slot.label)
    results.set(slot.id, rolled.result)
    log.push(rolled.log)
  }
  return { results, log }
}
