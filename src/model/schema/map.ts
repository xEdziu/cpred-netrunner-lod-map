import { z } from 'zod'
import { mapElementSchema } from './elements'
import { DEFAULT_MAP_BACKGROUND, hexColorSchema, idSchema } from './primitives'

export const layerSchema = z.strictObject({
  id: idSchema,
  name: z.string().max(60),
  visible: z.boolean().default(true),
  locked: z.boolean().default(false),
  elements: z.array(mapElementSchema),
})

export const tacticalMapSchema = z.strictObject({
  grid: z.strictObject({
    /** World units are metres; a RED grid square is 2 m. */
    metersPerCell: z.number().positive().default(2),
    visible: z.boolean().default(true),
    snap: z.boolean().default(true),
  }),
  background: hexColorSchema.default(DEFAULT_MAP_BACKGROUND),
  layers: z.array(layerSchema).min(1),
})

export type Layer = z.infer<typeof layerSchema>
export type TacticalMap = z.infer<typeof tacticalMapSchema>
