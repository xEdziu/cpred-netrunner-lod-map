import { z } from 'zod'
import { tacticalMapSchema } from './map'
import { netArchitectureSchema } from './net'
import { idSchema, intSchema, pointsSchema } from './primitives'

export const revealSchema = z.strictObject({
  floorIds: z.array(idSchema),
  fog: z.strictObject({
    enabled: z.boolean().default(false),
    reveals: z.array(z.strictObject({ id: idSchema, points: pointsSchema(6) })).default([]),
  }),
})

export const encounterEntrySchema = z.strictObject({
  id: idSchema,
  ref: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('token'), tokenId: idSchema }),
    z.strictObject({
      kind: z.literal('netContent'),
      floorId: idSchema,
      contentId: idSchema,
    }),
  ]),
  initiative: intSchema,
  rez: z.strictObject({ current: intSchema, max: intSchema.min(1) }).nullable(),
})

export const encounterSchema = z.strictObject({
  round: intSchema.min(1).default(1),
  activeEntryId: idSchema.nullable(),
  entries: z.array(encounterEntrySchema),
})

export const sceneSchema = z.strictObject({
  id: idSchema,
  name: z.string().min(1).max(80),
  map: tacticalMapSchema,
  net: netArchitectureSchema,
  reveal: revealSchema,
  encounter: encounterSchema,
})

export type Reveal = z.infer<typeof revealSchema>
export type EncounterEntry = z.infer<typeof encounterEntrySchema>
export type Encounter = z.infer<typeof encounterSchema>
export type Scene = z.infer<typeof sceneSchema>
