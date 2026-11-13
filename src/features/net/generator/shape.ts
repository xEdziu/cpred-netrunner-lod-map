import { MAX_FLOORS, MIN_FLOORS } from '../netHints'
import { LOBBY_FLOORS } from '../netTree'
import type { Dice } from './rng'

/**
 * Step 1 of the rulebook: how many floors, how many branches and the tree they form. Branches
 * start below floor 2 of the main trunk and exactly one path is the longest („dno”).
 */

export interface ShapeFloor {
  /** Index into the shape's floor list; null for the root. */
  parent: number | null
  /** Root = 0. */
  depth: number
}

export interface Shape {
  /** Trunk first (top to bottom), then each branch top to bottom. */
  floors: ShapeFloor[]
  /** Number of branches actually built. */
  branches: number
  log: string[]
}

export interface ShapeOverrides {
  floors?: number
  branches?: number
}

/** Fewest floors that allow `branches` branches: 4 trunk floors, 1 floor per branch, 1 extra for a unique bottom. */
export const minFloorsForBranches = (branches: number): number => (branches <= 0 ? MIN_FLOORS : 5 + branches)
export const maxBranchesFor = (floors: number): number => Math.max(0, floors - 5)

const FIRST_BRANCH_DEPTH = LOBBY_FLOORS // parent floor at depth >= 2 (floor number >= 3)

interface Plan {
  trunk: number
  branches: { attach: number; length: number }[]
}

function leafDepths(plan: Plan): number[] {
  return [plan.trunk - 1, ...plan.branches.map((b) => b.attach + b.length)]
}

function hasUniqueBottom(plan: Plan): boolean {
  const depths = leafDepths(plan)
  const max = Math.max(...depths)
  return depths.filter((d) => d === max).length === 1
}

function randomPlan(dice: Dice, floors: number, branches: number): Plan | null {
  for (let attempt = 0; attempt < 100; attempt++) {
    const lengths = Array.from({ length: branches }, () => 1)
    let trunk = 4
    for (let rest = floors - 4 - branches; rest > 0; rest--) {
      const target = dice.int(branches + 1)
      if (target === 0) trunk++
      else lengths[target - 1]++
    }
    const plan: Plan = {
      trunk,
      // attach to a trunk floor that still has a trunk child: depth 2 .. trunk - 2
      branches: lengths.map((length) => ({
        attach: FIRST_BRANCH_DEPTH + dice.int(trunk - 2 - FIRST_BRANCH_DEPTH + 1),
        length,
      })),
    }
    if (hasUniqueBottom(plan)) return plan
  }
  return null
}

/** Guaranteed unique bottom: all branches hang at floor 3, the first one takes every spare floor. */
function fallbackPlan(floors: number, branches: number): Plan {
  const spare = floors - 4 - branches
  return {
    trunk: 4,
    branches: Array.from({ length: branches }, (_, i) => ({
      attach: FIRST_BRANCH_DEPTH,
      length: i === 0 ? 1 + spare : 1,
    })),
  }
}

function build(plan: Plan): ShapeFloor[] {
  const floors: ShapeFloor[] = []
  for (let depth = 0; depth < plan.trunk; depth++) floors.push({ parent: depth === 0 ? null : depth - 1, depth })
  for (const branch of plan.branches) {
    let parent = branch.attach // trunk floor index = its depth
    for (let i = 0; i < branch.length; i++) {
      floors.push({ parent, depth: branch.attach + 1 + i })
      parent = floors.length - 1
    }
  }
  return floors
}

export function rollShape(dice: Dice, overrides: ShapeOverrides = {}): Shape {
  const log: string[] = []
  let total: number
  if (overrides.floors !== undefined) {
    total = Math.min(MAX_FLOORS, Math.max(MIN_FLOORS, Math.round(overrides.floors)))
    log.push(`Liczba pięter: ${total} (ustawiona ręcznie)`)
  } else {
    total = dice.roll(3, 6)
    log.push(`3k6 = ${total} → ${total} pięter`)
  }

  let branches: number
  if (overrides.branches !== undefined) {
    branches = Math.max(0, Math.round(overrides.branches))
    log.push(`Odgałęzienia: ${branches} (ustawione ręcznie)`)
  } else {
    branches = 0
    for (;;) {
      const roll = dice.d(10)
      if (roll >= 7) {
        branches++
        log.push(`1k10 = ${roll} → odgałęzienie ${branches}`)
      } else {
        log.push(`1k10 = ${roll} → koniec odgałęzień`)
        break
      }
    }
  }

  const max = maxBranchesFor(total)
  if (branches > max) {
    log.push(
      max === 0
        ? `Przy ${total} piętrach nie ma miejsca na odgałęzienia (potrzeba co najmniej ${minFloorsForBranches(1)} pięter) — pomijam je`
        : `Przy ${total} piętrach zmieści się najwyżej ${max} odgałęzień — zmniejszam z ${branches}`,
    )
    branches = max
  }

  if (branches === 0) {
    return { floors: build({ trunk: total, branches: [] }), branches: 0, log }
  }
  const plan = randomPlan(dice, total, branches) ?? fallbackPlan(total, branches)
  return { floors: build(plan), branches, log }
}
