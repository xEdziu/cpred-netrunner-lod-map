import {
  CYBERDECK_FORMAT,
  CYBERDECK_VERSION,
  cyberdeckFileSchema,
  formatIssues,
  libraryCardSchema,
  newId,
  exceedsLimit,
  MAX_IMPORT_BYTES,
} from '@/model'
import type { Asset, CardStats, CardType, LibraryCard } from '@/model'
import { BOOK_CARDS } from './seedCards'

/** Pure rules of the Cyberdeck library: labels, filtering, editor drafts, merge, import/export. */

export type StatKey = keyof CardStats

export const TYPE_LABELS: Record<CardType, string> = {
  blackIce: 'Czarny LOD',
  demon: 'Demon',
  program: 'Program',
  floor: 'Piętro',
  custom: 'Własna',
}

export const TYPE_ORDER: readonly CardType[] = ['blackIce', 'demon', 'program', 'floor', 'custom']

/** The book's Polish stat abbreviations. */
export const STAT_LABELS: Record<StatKey, string> = {
  per: 'PER',
  spd: 'PRĘ',
  atk: 'ATK',
  def: 'OBR',
  rez: 'REZ',
  interface: 'INT',
  netActions: 'AKC',
  combatValue: 'WB',
}

export const STAT_NAMES: Record<StatKey, string> = {
  per: 'Percepcja',
  spd: 'Prędkość',
  atk: 'Atak',
  def: 'Obrona',
  rez: 'Rezydencja',
  interface: 'Interfejs',
  netActions: 'Akcje Sieciowe',
  combatValue: 'Wartość bojowa',
}

const STATS_BY_TYPE: Record<CardType, readonly StatKey[]> = {
  blackIce: ['per', 'spd', 'atk', 'def', 'rez'],
  demon: ['rez', 'interface', 'netActions', 'combatValue'],
  program: ['atk', 'def', 'rez'],
  floor: [],
  custom: [],
}

/** Stat fields that are meaningful (shown and edited) for a card type. */
export function statKeysFor(type: CardType): readonly StatKey[] {
  return STATS_BY_TYPE[type]
}

export const SUBTYPE_SUGGESTIONS: Record<CardType, readonly string[]> = {
  blackIce: ['Przeciwbiałkowy', 'Przeciwprogramowy'],
  demon: [],
  program: ['Dopalacz', 'Obrońca', 'Agresor przeciwprogramowy', 'Agresor przeciwbiałkowy'],
  floor: [],
  custom: [],
}

export const EMPTY_STATS: CardStats = {
  per: null,
  spd: null,
  atk: null,
  def: null,
  rez: null,
  interface: null,
  netActions: null,
  combatValue: null,
}

export const NAME_MAX = 80
export const EFFECT_MAX = 2000
export const SUBTYPE_MAX = 60
export const PRICE_MAX = 40
export const STAT_MAX = 99

/* ------------------------------------------------------------------ filtering */

export type TypeFilter = 'all' | CardType | 'mine'

export const FILTER_OPTIONS: readonly { value: TypeFilter; label: string }[] = [
  { value: 'all', label: 'Wszystkie' },
  { value: 'blackIce', label: 'Czarny LOD' },
  { value: 'demon', label: 'Demony' },
  { value: 'program', label: 'Programy' },
  { value: 'floor', label: 'Piętra' },
  { value: 'mine', label: 'Własne' },
]

export interface CardFilter {
  query: string
  type: TypeFilter
  showHidden: boolean
}

export const DEFAULT_FILTER: CardFilter = { query: '', type: 'all', showHidden: false }

/** Lower-cases and strips diacritics so "zmija" finds "Żmija" ("ł" has no decomposition). */
export function fold(text: string): string {
  return text.toLowerCase().replaceAll('ł', 'l').normalize('NFD').replace(/\p{M}+/gu, '')
}

export function matchesFilter(card: LibraryCard, filter: CardFilter): boolean {
  if (card.hidden && !filter.showHidden) return false
  if (filter.type === 'mine') {
    if (card.source !== 'user') return false
  } else if (filter.type !== 'all' && card.type !== filter.type) return false
  const query = fold(filter.query.trim())
  if (query === '') return true
  return fold(`${card.name} ${card.subtype} ${card.effect}`).includes(query)
}

/** Sort key: type order, then name (Polish collation). */
export function compareCards(a: LibraryCard, b: LibraryCard): number {
  const byType = TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type)
  if (byType !== 0) return byType
  return a.name.localeCompare(b.name, 'pl')
}

export function filterCards(cards: readonly LibraryCard[], filter: CardFilter): LibraryCard[] {
  return cards.filter((c) => matchesFilter(c, filter)).sort(compareCards)
}

/* ------------------------------------------------------------------ editor draft */

export interface CardDraft {
  type: CardType
  name: string
  subtype: string
  /** Raw input text per stat; '' = empty. */
  stats: Record<StatKey, string>
  effect: string
  price: string
  image: Asset | null
}

export type DraftErrors = Partial<Record<'name' | 'subtype' | 'effect' | 'price' | StatKey, string>>

export function emptyDraft(type: CardType = 'program'): CardDraft {
  return {
    type,
    name: '',
    subtype: '',
    stats: { per: '', spd: '', atk: '', def: '', rez: '', interface: '', netActions: '', combatValue: '' },
    effect: '',
    price: '',
    image: null,
  }
}

export function draftFromCard(card: LibraryCard): CardDraft {
  const stats = emptyDraft().stats
  for (const key of Object.keys(stats) as StatKey[]) {
    const value = card.stats[key]
    stats[key] = value === null ? '' : String(value)
  }
  return { type: card.type, name: card.name, subtype: card.subtype, stats, effect: card.effect, price: card.price, image: card.image }
}

export type DraftResult = { ok: true; card: LibraryCard } | { ok: false; errors: DraftErrors }

/**
 * Validates the editor form. `base` is the edited card (id/source/hidden are kept); for a new
 * card a user card with a fresh id is produced. Stats irrelevant for the type are stored as null.
 */
export function cardFromDraft(draft: CardDraft, base: LibraryCard | null, now: string): DraftResult {
  const errors: DraftErrors = {}
  const name = draft.name.trim()
  if (name === '') errors.name = 'Podaj nazwę karty'
  else if (name.length > NAME_MAX) errors.name = `Nazwa jest za długa (maks. ${NAME_MAX} znaków)`
  const subtype = draft.subtype.trim()
  if (subtype.length > SUBTYPE_MAX) errors.subtype = `Podtyp jest za długi (maks. ${SUBTYPE_MAX} znaków)`
  const price = draft.price.trim()
  if (price.length > PRICE_MAX) errors.price = `Cena jest za długa (maks. ${PRICE_MAX} znaków)`
  if (draft.effect.length > EFFECT_MAX) errors.effect = `Opis jest za długi (maks. ${EFFECT_MAX} znaków)`

  const stats: CardStats = { ...EMPTY_STATS }
  for (const key of statKeysFor(draft.type)) {
    const text = draft.stats[key].trim()
    if (text === '') continue
    if (!/^-?\d+$/.test(text)) {
      errors[key] = `${STAT_LABELS[key]}: wpisz liczbę całkowitą`
      continue
    }
    const value = Number(text)
    if (value < 0 || value > STAT_MAX) errors[key] = `${STAT_LABELS[key]}: wartość od 0 do ${STAT_MAX}`
    else stats[key] = value
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors }

  const candidate: LibraryCard = {
    id: base?.id ?? `user:${newId()}`,
    type: draft.type,
    name,
    subtype,
    stats,
    effect: draft.effect.trim(),
    price,
    imageAssetId: null,
    image: draft.image,
    hidden: base?.hidden ?? false,
    source: base?.source ?? 'user',
    updatedAt: now,
  }
  const parsed = libraryCardSchema.safeParse(candidate)
  if (!parsed.success) return { ok: false, errors: { name: formatIssues(parsed.error.issues)[0] } }
  return { ok: true, card: parsed.data }
}

/** A copy for "Duplikuj": always a user card with a new id, not hidden. */
export function duplicateCard(card: LibraryCard, now: string): LibraryCard {
  return {
    ...structuredClone(card),
    id: `user:${newId()}`,
    name: `${card.name} (kopia)`.slice(0, NAME_MAX),
    source: 'user',
    hidden: false,
    updatedAt: now,
  }
}

/* ------------------------------------------------------------------ comparison / book restore */

/** Everything the user can edit, without bookkeeping fields (`updatedAt`). */
function contentKey(card: LibraryCard): string {
  return JSON.stringify([
    card.id,
    card.type,
    card.name,
    card.subtype,
    card.stats,
    card.effect,
    card.price,
    card.image,
    card.source,
    card.hidden,
  ])
}

export function sameContent(a: LibraryCard, b: LibraryCard): boolean {
  return contentKey(a) === contentKey(b)
}

/** Stats/text only (scan and visibility are the user's own and survive a restore). */
function bookFieldsKey(card: LibraryCard): string {
  return JSON.stringify([card.type, card.name, card.subtype, card.stats, card.effect, card.price, card.source])
}

export interface RestorePlan {
  missing: LibraryCard[]
  /** Stored book cards whose stats/text differ from the book: will be overwritten. */
  edited: LibraryCard[]
}

/** Which book cards a restore would bring back / overwrite. */
export function planRestore(stored: readonly LibraryCard[], now: string): RestorePlan {
  const byId = new Map(stored.map((c) => [c.id, c]))
  const missing: LibraryCard[] = []
  const edited: LibraryCard[] = []
  for (const book of BOOK_CARDS) {
    const current = byId.get(book.id)
    const seed = { ...structuredClone(book), updatedAt: now }
    if (!current) missing.push(seed)
    else if (bookFieldsKey(current) !== bookFieldsKey(book)) {
      // keep the user's scan and visibility choice
      edited.push({ ...seed, image: current.image, hidden: current.hidden })
    }
  }
  return { missing, edited }
}

/* ------------------------------------------------------------------ import / export */

export function buildExportText(cards: readonly LibraryCard[], exportedAt: string): string {
  return JSON.stringify({ format: CYBERDECK_FORMAT, version: CYBERDECK_VERSION, exportedAt, cards }, null, 2)
}

export const EXPORT_FILE_NAME = 'cyberdeck.cpred-cards.json'

export type ParsedImport = { ok: true; cards: LibraryCard[] } | { ok: false; errors: string[] }

/** Size guard, JSON syntax, schema and duplicate ids; errors are Polish lines for the error dialog. */
export function parseCyberdeckText(text: string): ParsedImport {
  if (exceedsLimit(text)) {
    return { ok: false, errors: [`Plik jest za duży (limit ${MAX_IMPORT_BYTES / 1024 / 1024} MB).`] }
  }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, errors: ['Plik nie jest poprawnym JSON-em.'] }
  }
  const result = cyberdeckFileSchema.safeParse(raw)
  if (!result.success) return { ok: false, errors: formatIssues(result.error.issues) }
  const seen = new Set<string>()
  const errors: string[] = []
  result.data.cards.forEach((card, i) => {
    if (seen.has(card.id)) errors.push(`cards[${i}].id: powtórzony identyfikator "${card.id}"`)
    seen.add(card.id)
  })
  if (errors.length > 0) return { ok: false, errors }
  return { ok: true, cards: result.data.cards }
}

export type ConflictResolution = 'replace' | 'copy' | 'skip'

export interface ImportPlan {
  add: LibraryCard[]
  identical: number
  /** Same id, different content. */
  conflicts: LibraryCard[]
}

export function planImport(existing: readonly LibraryCard[], incoming: readonly LibraryCard[]): ImportPlan {
  const byId = new Map(existing.map((c) => [c.id, c]))
  const plan: ImportPlan = { add: [], identical: 0, conflicts: [] }
  for (const card of incoming) {
    const current = byId.get(card.id)
    if (!current) plan.add.push(card)
    else if (sameContent(current, card)) plan.identical += 1
    else plan.conflicts.push(card)
  }
  return plan
}

export interface ImportSummary {
  added: number
  replaced: number
  copied: number
  skipped: number
  identical: number
}

/** Cards to store for a plan and the chosen conflict resolution, plus the summary. */
export function applyImportPlan(
  plan: ImportPlan,
  resolution: ConflictResolution,
  now: string,
): { toStore: LibraryCard[]; summary: ImportSummary } {
  const toStore = [...plan.add]
  const summary: ImportSummary = {
    added: plan.add.length,
    replaced: 0,
    copied: 0,
    skipped: 0,
    identical: plan.identical,
  }
  for (const card of plan.conflicts) {
    if (resolution === 'replace') {
      toStore.push(card)
      summary.replaced += 1
    } else if (resolution === 'copy') {
      toStore.push({
        ...structuredClone(card),
        id: `user:${newId()}`,
        name: `${card.name} (kopia)`.slice(0, NAME_MAX),
        source: 'user',
        updatedAt: now,
      })
      summary.copied += 1
    } else summary.skipped += 1
  }
  return { toStore, summary }
}

export function describeImportSummary(s: ImportSummary): string {
  const parts: string[] = []
  if (s.added) parts.push(`dodano ${s.added}`)
  if (s.replaced) parts.push(`zastąpiono ${s.replaced}`)
  if (s.copied) parts.push(`dodano kopie: ${s.copied}`)
  if (s.skipped) parts.push(`pominięto ${s.skipped}`)
  if (s.identical) parts.push(`bez zmian ${s.identical}`)
  return parts.length > 0 ? `Import kart: ${parts.join(', ')}.` : 'Plik nie zawiera kart.'
}
