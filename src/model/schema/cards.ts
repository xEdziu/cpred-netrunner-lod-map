import { z } from 'zod'
import { hexColorSchema, idSchema, intSchema } from './primitives'
import { MAX_HEIGHT_M, STANCES, TOKEN_SIDES, tokenVisionSchema } from './elements'

export const CARD_TYPES = ['program', 'blackIce', 'demon', 'floor', 'custom'] as const
export const CARD_SOURCES = ['book', 'user'] as const

const statSchema = intSchema.nullable().default(null)

export const cardStatsSchema = z.strictObject({
  per: statSchema,
  spd: statSchema,
  atk: statSchema,
  def: statSchema,
  rez: statSchema,
  interface: statSchema,
  netActions: statSchema,
  combatValue: statSchema,
})

/** "100 eb" → "100 ed" (the rulebook currency is the eurodollar, ed). */
export function normalizeCurrency(price: string): string {
  return price.replace(/\beb\b/gi, 'ed')
}

export const cardSchema = z.strictObject({
  id: idSchema,
  type: z.enum(CARD_TYPES),
  name: z.string().min(1).max(80),
  subtype: z.string().default(''),
  stats: cardStatsSchema,
  effect: z.string().max(2000).default(''),
  /** Prices are in eurodollars (ed); the legacy "eb" unit is rewritten on every parse. */
  price: z.string().default('').transform(normalizeCurrency),
  imageAssetId: idSchema.nullable(),
  source: z.enum(CARD_SOURCES),
})

export const ARCHETYPE_SHAPES = [
  'circle',
  'square',
  'diamond',
  'triangle',
  'hexagon',
  'octagon',
  'ring',
] as const

/**
 * Settings applied to a token when it is placed from the archetype; every key is optional
 * (absent = the generic default). Constraints mirror the token fields.
 */
export const archetypeDefaultsSchema = z.strictObject({
  side: z.enum(TOKEN_SIDES).optional(),
  /** Player body colour; null = the default ink. */
  color: hexColorSchema.nullable().optional(),
  /** Diameter in metres. */
  size: z.number().positive().optional(),
  /** Vision cone; null = explicitly none. */
  vision: tokenVisionSchema.nullable().optional(),
  /** Posture of newly placed tokens (a drone flies: custom + eyeHeightM). */
  stance: z.enum(STANCES).optional(),
  eyeHeightM: z.number().positive().max(MAX_HEIGHT_M).nullable().optional(),
  hpMax: intSchema.min(1).optional(),
  reflexes: intSchema.nullable().optional(),
  notes: z.string().max(4000).optional(),
})

export const tokenArchetypeSchema = z.strictObject({
  id: idSchema,
  name: z.string().min(1).max(40),
  shape: z.enum(ARCHETYPE_SHAPES),
  /** lucide icon name (kebab-case); '' = no glyph, 'initials' = initials of the token label */
  icon: z.string().max(40),
  color: hexColorSchema,
  defaults: archetypeDefaultsSchema.optional(),
})

/** Per-project edits of a built-in archetype; every field is optional (absent = default). */
export const archetypeOverrideSchema = z.strictObject({
  name: z.string().min(1).max(40).optional(),
  shape: z.enum(ARCHETYPE_SHAPES).optional(),
  icon: z.string().max(40).optional(),
  color: hexColorSchema.optional(),
  /** Hidden from the palette / pickers; existing tokens still render. */
  hidden: z.boolean().optional(),
  /** Merged over the built-in defaults key by key. */
  defaults: archetypeDefaultsSchema.optional(),
})

export type Card = z.infer<typeof cardSchema>
export type CardStats = z.infer<typeof cardStatsSchema>
export type CardType = (typeof CARD_TYPES)[number]
export type CardSource = (typeof CARD_SOURCES)[number]
export type ArchetypeDefaults = z.infer<typeof archetypeDefaultsSchema>
export type TokenArchetype = z.infer<typeof tokenArchetypeSchema>
export type ArchetypeOverride = z.infer<typeof archetypeOverrideSchema>
export type ArchetypeShape = (typeof ARCHETYPE_SHAPES)[number]
