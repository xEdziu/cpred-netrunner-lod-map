import type { ArchetypeDefaults, ArchetypeOverride, ArchetypeShape, TokenArchetype } from './schema/cards'

/** Glyph name meaning "initials of the token label" (player archetype). */
export const ICON_INITIALS = 'initials'

/** Built-in token archetypes (code constants); projects may override them, see resolveArchetype. */
export const BUILT_IN_ARCHETYPES: readonly TokenArchetype[] = [
  { id: 'mook', name: 'Cieć', shape: 'circle', icon: '', color: '#8a94a6' },
  { id: 'armored', name: 'Opancerzony', shape: 'ring', icon: 'shield', color: '#b45a5a' },
  { id: 'sniper', name: 'Snajper', shape: 'circle', icon: 'crosshair', color: '#c98a3a', defaults: { vision: { angleDeg: 30, rangeM: 40 } } },
  { id: 'netrunner', name: 'Netrunner', shape: 'hexagon', icon: 'network', color: '#3ac9c9' },
  { id: 'solo', name: 'Solo', shape: 'square', icon: 'swords', color: '#d94a4a' },
  { id: 'medtech', name: 'Medtech', shape: 'circle', icon: 'cross', color: '#4ac97a' },
  { id: 'drone', name: 'Dron', shape: 'triangle', icon: 'bot', color: '#9a7ad9', defaults: { stance: 'custom', eyeHeightM: 3 } },
  { id: 'heavy', name: 'Ciężki', shape: 'octagon', icon: 'dumbbell', color: '#c98a3a' },
  { id: 'player', name: 'Gracz', shape: 'circle', icon: ICON_INITIALS, color: '#4a8ad9', defaults: { side: 'player' } },
]

export const BUILT_IN_ARCHETYPE_IDS: readonly string[] = BUILT_IN_ARCHETYPES.map((a) => a.id)

/** The slice of a project the resolver needs. */
export interface ArchetypeSource {
  customArchetypes: readonly TokenArchetype[]
  archetypeOverrides: Readonly<Record<string, ArchetypeOverride>>
}

export interface ResolvedArchetype extends Omit<TokenArchetype, 'defaults'> {
  /** Merged defaults: built-in definition < project override (key by key) / custom archetype. */
  defaults: ArchetypeDefaults
  builtIn: boolean
  hidden: boolean
  /** True when a built-in has a project override. */
  overridden: boolean
}

const FALLBACK_ID = 'mook'

/**
 * The one place that turns an archetype id into its look: built-in defaults merged with the
 * project's overrides, then custom archetypes. An unknown id resolves to the plain `mook`.
 */
export function resolveArchetype(source: ArchetypeSource, id: string): ResolvedArchetype {
  const base = BUILT_IN_ARCHETYPES.find((a) => a.id === id)
  if (base) {
    const o = source.archetypeOverrides[id] ?? {}
    return {
      id,
      name: o.name ?? base.name,
      shape: (o.shape ?? base.shape) as ArchetypeShape,
      icon: o.icon ?? base.icon,
      color: o.color ?? base.color,
      defaults: { ...base.defaults, ...o.defaults },
      builtIn: true,
      hidden: o.hidden === true,
      overridden: Object.keys(o).length > 0,
    }
  }
  const custom = source.customArchetypes.find((a) => a.id === id)
  if (custom) return { ...custom, defaults: { ...custom.defaults }, builtIn: false, hidden: false, overridden: false }
  return resolveArchetype(source, FALLBACK_ID)
}

/** Archetypes for pickers: built-ins first, then custom; hidden ones only on request. */
export function listArchetypes(source: ArchetypeSource, includeHidden = false): ResolvedArchetype[] {
  const all = [
    ...BUILT_IN_ARCHETYPES.map((a) => resolveArchetype(source, a.id)),
    ...source.customArchetypes.map((a) => resolveArchetype(source, a.id)),
  ]
  return includeHidden ? all : all.filter((a) => !a.hidden)
}
