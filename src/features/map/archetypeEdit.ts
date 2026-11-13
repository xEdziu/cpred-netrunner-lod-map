import { STANCE_HEIGHT_M, STANCE_LABELS, TOKEN_SIDE_NAMES, formatMeters } from '@/model'
import type { ArchetypeDefaults, ArchetypeOverride, TokenArchetype, TokenElement } from '@/model'

/** Editable look of an archetype (the form state of the manage dialog). */
export interface ArchetypeDraft {
  name: string
  shape: TokenArchetype['shape']
  icon: string
  color: string
  /** Settings applied to newly placed tokens; undefined = leave the stored defaults alone. */
  defaults?: ArchetypeDefaults
}

/** Defaults editable in the archetype dialog (`stance` carries `eyeHeightM` along). */
export type DefaultsKey = Exclude<keyof ArchetypeDefaults, 'eyeHeightM'>

export const DEFAULTS_KEYS: readonly DefaultsKey[] = ['side', 'color', 'size', 'vision', 'stance', 'hpMax', 'reflexes', 'notes']

/** Polish names of the default settings (checkbox labels, change lists). */
export const DEFAULTS_KEY_LABELS: Record<DefaultsKey, string> = {
  side: 'Strona',
  color: 'Kolor',
  size: 'Rozmiar',
  vision: 'Pole widzenia',
  stance: 'Postawa',
  hpMax: 'PW maks.',
  reflexes: 'REF',
  notes: 'Notatki',
}

/** Keys that may be stored as null to mask a built-in default. */
const NULLABLE_KEYS: readonly DefaultsKey[] = ['color', 'vision', 'reflexes']

export const MAX_ARCHETYPE_NAME = 40

export function isValidArchetypeDraft(d: ArchetypeDraft): boolean {
  const name = d.name.trim()
  return name.length >= 1 && name.length <= MAX_ARCHETYPE_NAME && /^#[0-9a-fA-F]{6}$/.test(d.color)
}

/**
 * Override of a built-in archetype that makes it look like `draft`: only the fields that differ
 * from the built-in default are stored (so „Przywróć domyślne” and a no-op edit leave no trace).
 * `hidden` is kept as given.
 */
export function overrideFromDraft(
  defaults: TokenArchetype,
  draft: ArchetypeDraft,
  hidden: boolean,
): ArchetypeOverride {
  const out: ArchetypeOverride = {}
  const name = draft.name.trim()
  if (name !== defaults.name) out.name = name
  if (draft.shape !== defaults.shape) out.shape = draft.shape
  if (draft.icon !== defaults.icon) out.icon = draft.icon
  if (draft.color.toLowerCase() !== defaults.color.toLowerCase()) out.color = draft.color.toLowerCase()
  if (draft.defaults) {
    const diff = defaultsOverride(defaults.defaults ?? {}, draft.defaults)
    if (Object.keys(diff).length > 0) out.defaults = diff
  }
  if (hidden) out.hidden = true
  return out
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/** Stance defaults of two sets are equal (stance + eye height together). */
const sameStance = (a: ArchetypeDefaults, b: ArchetypeDefaults): boolean =>
  same(a.stance, b.stance) && same(a.stance === 'custom' ? a.eyeHeightM : null, b.stance === 'custom' ? b.eyeHeightM : null)

/**
 * Defaults override that turns the built-in `base` into `wanted`: changed keys are stored, a key
 * of `base` that `wanted` lacks is masked with null when its type allows it.
 */
export function defaultsOverride(base: ArchetypeDefaults, wanted: ArchetypeDefaults): ArchetypeDefaults {
  const out: Record<string, unknown> = {}
  for (const key of DEFAULTS_KEYS) {
    if (key === 'stance') {
      if (sameStance(base, wanted)) continue
      if (wanted.stance !== undefined) {
        out.stance = wanted.stance
        out.eyeHeightM = wanted.stance === 'custom' ? (wanted.eyeHeightM ?? null) : null
      } else if (base.stance !== undefined) {
        // stance cannot be null: mask a built-in one with the plain default
        out.stance = 'standing'
        out.eyeHeightM = null
      }
      continue
    }
    if (wanted[key] !== undefined) {
      if (!same(wanted[key], base[key])) out[key] = wanted[key]
    } else if (base[key] !== undefined && NULLABLE_KEYS.includes(key)) out[key] = null
  }
  return out as ArchetypeDefaults
}

/** Settings of a token worth storing as archetype defaults, limited to `keys`. */
export function defaultsFromToken(token: TokenElement, keys: readonly DefaultsKey[] = DEFAULTS_KEYS): ArchetypeDefaults {
  const out: ArchetypeDefaults = {}
  for (const key of keys) {
    switch (key) {
      case 'side':
        out.side = token.side
        break
      case 'color':
        out.color = token.color
        break
      case 'size':
        out.size = token.size
        break
      case 'vision':
        out.vision = token.vision ? { ...token.vision } : null
        break
      case 'stance':
        if (token.stance !== 'standing') {
          out.stance = token.stance
          if (token.stance === 'custom') out.eyeHeightM = token.eyeHeightM ?? STANCE_HEIGHT_M.standing
        }
        break
      case 'hpMax':
        out.hpMax = token.hp.max
        break
      case 'reflexes':
        out.reflexes = token.reflexes
        break
      case 'notes':
        if (token.notes !== '') out.notes = token.notes
        break
    }
  }
  return out
}

/** Name for a new archetype made from a token label: trailing number dropped ("Vex 2" -> "Vex"). */
export function archetypeNameFromLabel(label: string): string {
  const name = label.trim().replace(/\s+\d+$/, '').trim()
  return name.slice(0, MAX_ARCHETYPE_NAME)
}

/** Short human-readable value of one default setting. */
export function describeDefault(key: DefaultsKey, value: unknown, defaults?: ArchetypeDefaults): string {
  if (value === undefined || value === null) return key === 'stance' ? STANCE_LABELS.standing : 'brak'
  switch (key) {
    case 'stance': {
      const stance = value as keyof typeof STANCE_LABELS
      if (stance !== 'custom') return STANCE_LABELS[stance]
      return `${STANCE_LABELS.custom} (${formatMeters(defaults?.eyeHeightM ?? STANCE_HEIGHT_M.standing)})`
    }
    case 'side':
      return TOKEN_SIDE_NAMES[value as keyof typeof TOKEN_SIDE_NAMES]
    case 'size':
      return `${value} m`
    case 'vision': {
      const v = value as { angleDeg: number; rangeM: number }
      return `${v.angleDeg}°, ${v.rangeM} m`
    }
    case 'notes':
      return String(value).length > 24 ? `${String(value).slice(0, 24)}…` : String(value)
    default:
      return String(value)
  }
}

/** Human-readable list of the default settings that differ between `before` and `after`. */
export function describeDefaultsChanges(before: ArchetypeDefaults, after: ArchetypeDefaults): string[] {
  const out: string[] = []
  for (const key of DEFAULTS_KEYS) {
    if (key === 'stance' ? sameStance(before, after) : same(before[key], after[key])) continue
    out.push(
      `${DEFAULTS_KEY_LABELS[key]}: ${describeDefault(key, before[key], before)} → ${describeDefault(key, after[key], after)}`,
    )
  }
  return out
}

export type ArchetypeGroupKey = 'players' | 'custom' | 'builtIn'

export const ARCHETYPE_GROUP_LABELS: Record<ArchetypeGroupKey, string> = {
  players: 'Gracze',
  custom: 'Własne',
  builtIn: 'Wbudowane',
}

export interface ArchetypeGroup<T> {
  key: ArchetypeGroupKey
  label: string
  items: T[]
}

/** Archetypes with side-player defaults, then the other custom ones, then the other built-ins; empty groups dropped. */
export function groupArchetypes<T extends { name: string; builtIn?: boolean; defaults?: ArchetypeDefaults }>(
  list: readonly T[],
  query = '',
): ArchetypeGroup<T>[] {
  const q = query.trim().toLowerCase()
  const groups: ArchetypeGroup<T>[] = (['players', 'custom', 'builtIn'] as const).map((key) => ({
    key,
    label: ARCHETYPE_GROUP_LABELS[key],
    items: [],
  }))
  for (const a of list) {
    if (q && !a.name.toLowerCase().includes(q)) continue
    const key: ArchetypeGroupKey = a.defaults?.side === 'player' ? 'players' : a.builtIn ? 'builtIn' : 'custom'
    groups.find((g) => g.key === key)?.items.push(a)
  }
  return groups.filter((g) => g.items.length > 0)
}

/** Above this many archetypes the pickers show a search box. */
export const ARCHETYPE_SEARCH_THRESHOLD = 12
