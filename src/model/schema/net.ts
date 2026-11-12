import { z } from 'zod'
import { idSchema, intSchema } from './primitives'

export const DIFFICULTIES = ['basic', 'standard', 'uncommon', 'advanced'] as const
export type Difficulty = (typeof DIFFICULTIES)[number]

export const DIFFICULTY_DV: Record<Difficulty, number> = {
  basic: 6,
  standard: 8,
  uncommon: 10,
  advanced: 12,
}

const dvSchema = intSchema.min(0).max(30)

export const floorContentSchema = z.discriminatedUnion('type', [
  z.strictObject({ id: idSchema, type: z.literal('password'), dv: dvSchema }),
  z.strictObject({
    id: idSchema,
    type: z.literal('file'),
    dv: dvSchema,
    name: z.string().max(80).default(''),
    note: z.string().max(2000).default(''),
  }),
  z.strictObject({
    id: idSchema,
    type: z.literal('controlNode'),
    dv: dvSchema,
    name: z.string().max(80).default(''),
  }),
  z.strictObject({ id: idSchema, type: z.literal('blackIce'), cardId: idSchema }),
  z.strictObject({ id: idSchema, type: z.literal('demon'), cardId: idSchema }),
  z.strictObject({ id: idSchema, type: z.literal('note'), text: z.string().max(2000) }),
])

export const floorSchema = z.strictObject({
  id: idSchema,
  /** null = root floor (floor 1, the lobby). Sibling order = order in `floors`. */
  parentId: idSchema.nullable(),
  contents: z.array(floorContentSchema),
})

export const netArchitectureSchema = z.strictObject({
  difficulty: z.enum(DIFFICULTIES).default('standard'),
  floors: z.array(floorSchema),
})

export type FloorContent = z.infer<typeof floorContentSchema>
export type FloorContentType = FloorContent['type']
export type Floor = z.infer<typeof floorSchema>
export type NetArchitecture = z.infer<typeof netArchitectureSchema>
