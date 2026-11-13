import { createFloor, newId } from '@/model'
import type { Difficulty, Floor, FloorContent, NetArchitecture } from '@/model'
import { floorLabels } from '../netTree'
import { fillFloors } from './fill'
import { createDice } from './rng'
import { rollShape } from './shape'
import type { GenItem } from './tables'

export interface GenerateOptions {
  seed: string
  difficulty: Difficulty
  /** Fixed number of floors (3–18); omitted = 3k6. */
  floors?: number
  /** Fixed number of branches; omitted = 1k10 rolls. */
  branches?: number
}

export interface GeneratedArchitecture {
  seed: string
  net: NetArchitecture
  /** Distinct Black ICE card ids used (book ids, `book:<slug>`). */
  cardIds: string[]
  /** Polish roll log. */
  log: string[]
}

/** Floor contents of generated items; every Black ICE refers to `cardIdFor(book id)`. */
export function itemsToContents(items: readonly GenItem[], cardIdFor: (bookId: string) => string = (id) => id): FloorContent[] {
  return items.map((item): FloorContent => {
    switch (item.kind) {
      case 'password':
        return { id: newId(), type: 'password', dv: item.dv }
      case 'file':
        return { id: newId(), type: 'file', dv: item.dv, name: '', note: '' }
      case 'controlNode':
        return { id: newId(), type: 'controlNode', dv: item.dv, name: '' }
      case 'ice':
        return { id: newId(), type: 'blackIce', cardId: cardIdFor(item.cardId) }
    }
  })
}

/**
 * Rolls a whole Architecture. Same seed and options give the same structure and contents (only the
 * generated ids differ).
 */
export function generateArchitecture(options: GenerateOptions): GeneratedArchitecture {
  const dice = createDice(options.seed)
  const shape = rollShape(dice, { floors: options.floors, branches: options.branches })
  const floors: Floor[] = []
  for (const sf of shape.floors) {
    floors.push(createFloor(sf.parent === null ? null : floors[sf.parent].id))
  }
  const net: NetArchitecture = { difficulty: options.difficulty, floors }
  const labels = floorLabels(net)
  const { results, log: fillLog } = fillFloors(
    dice,
    floors.map((f, i) => ({ id: f.id, depth: shape.floors[i].depth, label: labels.get(f.id) ?? '?' })),
    options.difficulty,
  )
  const cardIds = new Set<string>()
  for (const floor of floors) {
    const items = results.get(floor.id)?.items ?? []
    for (const item of items) if (item.kind === 'ice') cardIds.add(item.cardId)
    floor.contents = itemsToContents(items)
  }
  return { seed: options.seed, net, cardIds: [...cardIds], log: [...shape.log, ...fillLog] }
}
