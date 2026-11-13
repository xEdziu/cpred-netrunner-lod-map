import { DIFFICULTIES } from '@/model'
import type { Difficulty } from '@/model'

/**
 * The two random tables of the rulebook (printed pp. 210–211): the Lobby table (1k6, floors 1–2)
 * and the content table (3k6, one column per difficulty). Rows keep the book's wording; they are
 * parsed once into typed items.
 */

export type GenItem =
  | { kind: 'password'; dv: number }
  | { kind: 'file'; dv: number }
  | { kind: 'controlNode'; dv: number }
  | { kind: 'ice'; cardId: string }

export interface TableResult {
  /** Wording of the table row, e.g. „Piekielny ogar x2”. */
  label: string
  /** Identity for the „no repeat” rule (same items = same key, whatever row they came from). */
  key: string
  items: GenItem[]
}

/** Black ICE name → Cyberdeck book card id. */
export const ICE_CARD_IDS: Readonly<Record<string, string>> = {
  'Piekielny ogar': 'book:piekielny-ogar',
  Szabloząb: 'book:szablozab',
  Kruk: 'book:kruk',
  Skunks: 'book:skunks',
  'Błędny ognik': 'book:bledny-ognik',
  Skorpion: 'book:skorpion',
  Zabójca: 'book:zabojca',
  Żmija: 'book:zmija',
  Lisz: 'book:lisz',
  Kraken: 'book:kraken',
  Smok: 'book:smok',
  Olbrzym: 'book:olbrzym',
}

/** [Podstawowa, Standardowa, Wysoka, Zaawansowana] per 3k6 total. */
const CONTENT_ROWS: Readonly<Record<number, readonly [string, string, string, string]>> = {
  3: ['Piekielny ogar', 'Piekielny ogar x2', 'Kraken', 'Piekielny ogar x3'],
  4: ['Szabloząb', 'Piekielny ogar, Zabójca', 'Piekielny ogar, Skorpion', 'Żmija x2'],
  5: ['Kruk x2', 'Skunks x2', 'Piekielny ogar, Zabójca', 'Piekielny ogar, Lisz'],
  6: ['Piekielny ogar', 'Szabloząb', 'Kruk x2', 'Błędny ognik x3'],
  7: ['Błędny ognik', 'Skorpion', 'Szabloząb', 'Piekielny ogar, Szabloząb'],
  8: ['Kruk', 'Piekielny ogar', 'Piekielny ogar', 'Kraken'],
  9: ['Hasło PT 6', 'Hasło PT 8', 'Hasło PT 10', 'Hasło PT 12'],
  10: ['Plik PT 6', 'Plik PT 8', 'Plik PT 10', 'Plik PT 12'],
  11: ['Węzeł kontrolny PT 6', 'Węzeł kontrolny PT 8', 'Węzeł kontrolny PT 10', 'Węzeł kontrolny PT 12'],
  12: ['Hasło PT 6', 'Hasło PT 8', 'Hasło PT 10', 'Hasło PT 12'],
  13: ['Skunks', 'Żmija', 'Zabójca', 'Olbrzym'],
  14: ['Żmija', 'Zabójca', 'Lisz', 'Smok'],
  15: ['Skorpion', 'Lisz', 'Smok', 'Zabójca, Skorpion'],
  16: ['Zabójca, Skunks', 'Żmija', 'Kruk, Żmija', 'Kraken'],
  17: ['Błędny ognik x3', 'Kruk x3', 'Smok, Błędny ognik', 'Kruk, Błędny ognik, Piekielny ogar'],
  18: ['Lisz', 'Lisz, Kruk', 'Olbrzym', 'Smok x2'],
}

/** Lobby table, 1k6 (index = roll - 1). */
const LOBBY_ROWS: readonly string[] = ['Plik PT 6', 'Hasło PT 6', 'Hasło PT 8', 'Skunks', 'Błędny ognik', 'Zabójca']

export const CONTENT_TOTAL_MIN = 3
export const CONTENT_TOTAL_MAX = 18

export const itemSignature = (item: GenItem): string =>
  item.kind === 'ice' ? `ice:${item.cardId}` : `${item.kind}:${item.dv}`

/** Order-independent identity of a set of items. */
export const itemsKey = (items: readonly GenItem[]): string => items.map(itemSignature).sort().join('|')

/** Passwords and Programs (Black ICE) must not repeat; files and control nodes may. */
export const mustBeUnique = (items: readonly GenItem[]): boolean =>
  items.some((i) => i.kind === 'password' || i.kind === 'ice')

function parseCell(label: string): TableResult {
  const items: GenItem[] = []
  for (const part of label.split(', ')) {
    const dvMatch = /^(Hasło|Plik|Węzeł kontrolny) PT (\d+)$/.exec(part)
    if (dvMatch) {
      const dv = Number(dvMatch[2])
      const kind = dvMatch[1] === 'Hasło' ? 'password' : dvMatch[1] === 'Plik' ? 'file' : 'controlNode'
      items.push({ kind, dv })
      continue
    }
    const iceMatch = /^(.+?)(?: x(\d))?$/.exec(part)
    const name = iceMatch?.[1] ?? part
    const cardId = ICE_CARD_IDS[name]
    if (!cardId) throw new Error(`Nieznany wpis tabeli generatora: ${part}`)
    for (let i = 0; i < Number(iceMatch?.[2] ?? 1); i++) items.push({ kind: 'ice', cardId })
  }
  return { label, key: itemsKey(items), items }
}

export function lobbyResult(roll: number): TableResult {
  return parseCell(LOBBY_ROWS[roll - 1])
}

export function contentResult(difficulty: Difficulty, total: number): TableResult {
  return parseCell(CONTENT_ROWS[total][DIFFICULTIES.indexOf(difficulty)])
}

/** Every row of both tables (for integrity tests). */
export function allTableRows(): { table: 'lobby' | 'content'; label: string }[] {
  return [
    ...LOBBY_ROWS.map((label) => ({ table: 'lobby' as const, label })),
    ...Object.values(CONTENT_ROWS).flatMap((row) => row.map((label) => ({ table: 'content' as const, label }))),
  ]
}

export const CONTENT_ROW_COUNT = Object.keys(CONTENT_ROWS).length
export const LOBBY_ROW_COUNT = LOBBY_ROWS.length
