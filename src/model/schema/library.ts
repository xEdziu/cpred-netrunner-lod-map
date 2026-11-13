import { z } from 'zod'
import { cardSchema } from './cards'
import { isoDateSchema } from './primitives'
import { assetSchema } from './project'

export const CYBERDECK_FORMAT = 'cpred-cyberdeck'
export const CYBERDECK_VERSION = 1

/**
 * A card of the global Cyberdeck library: the project card fields plus the scan inline
 * (`imageAssetId` is meaningless outside a project and must stay null), a visibility flag and
 * a modification time.
 */
export const libraryCardSchema = cardSchema.extend({
  imageAssetId: z.null(),
  image: assetSchema.nullable(),
  hidden: z.boolean().default(false),
  updatedAt: isoDateSchema,
})

export const cyberdeckFileSchema = z.strictObject({
  format: z.literal(CYBERDECK_FORMAT),
  version: z.literal(CYBERDECK_VERSION),
  exportedAt: isoDateSchema,
  cards: z.array(libraryCardSchema),
})

export type LibraryCard = z.infer<typeof libraryCardSchema>
export type CyberdeckFile = z.infer<typeof cyberdeckFileSchema>
