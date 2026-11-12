import { z } from 'zod'
import { hexColorSchema, idSchema, intSchema } from './primitives'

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

export const cardSchema = z.strictObject({
  id: idSchema,
  type: z.enum(CARD_TYPES),
  name: z.string().min(1).max(80),
  subtype: z.string().default(''),
  stats: cardStatsSchema,
  effect: z.string().max(2000).default(''),
  price: z.string().default(''),
  imageAssetId: idSchema.nullable(),
  source: z.enum(CARD_SOURCES),
})

export const ARCHETYPE_SHAPES = ['circle', 'square', 'diamond', 'triangle', 'hexagon'] as const

export const tokenArchetypeSchema = z.strictObject({
  id: idSchema,
  name: z.string().min(1).max(40),
  shape: z.enum(ARCHETYPE_SHAPES),
  /** lucide icon name */
  icon: z.string().max(40),
  color: hexColorSchema,
})

export type Card = z.infer<typeof cardSchema>
export type CardStats = z.infer<typeof cardStatsSchema>
export type CardType = (typeof CARD_TYPES)[number]
export type CardSource = (typeof CARD_SOURCES)[number]
export type TokenArchetype = z.infer<typeof tokenArchetypeSchema>
export type ArchetypeShape = (typeof ARCHETYPE_SHAPES)[number]
