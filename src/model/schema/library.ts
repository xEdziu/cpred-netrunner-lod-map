import { z } from 'zod'
import { BUILT_IN_ARCHETYPE_IDS } from '../archetypes'
import { cardSchema, tokenArchetypeSchema } from './cards'
import { compoundChildIssue, mapElementSchema } from './elements'
import type { MapElement } from './elements'
import { idSchema, isoDateSchema } from './primitives'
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

/* ------------------------------------------------------------------ GM object library */

export const OBJECT_LIBRARY_FORMAT = 'cpred-library'
export const OBJECT_LIBRARY_VERSION = 1
export const OBJECT_NAME_MAX = 80
export const OBJECT_TAG_MAX = 30
export const OBJECT_TAGS_MAX = 20
export const OBJECT_LIBRARY_FILE_NAME = 'biblioteka.cpred-lib.json'

export const objectTagSchema = z.string().trim().min(1).max(OBJECT_TAG_MAX)

/**
 * An object of the global GM library: a snippet of map (elements in world coordinates, the union
 * bounding box starting at the origin) with everything it needs to be inserted into any project.
 */
export const libraryObjectSchema = z
  .strictObject({
    id: idSchema,
    name: z.string().trim().min(1).max(OBJECT_NAME_MAX),
    tags: z.array(objectTagSchema).max(OBJECT_TAGS_MAX),
    elements: z.array(mapElementSchema).min(1),
    /** Bounding box of the elements, metres. */
    size: z.strictObject({ w: z.number().min(0), h: z.number().min(0) }),
    /** Only the assets referenced by image elements (any depth). */
    assets: z.record(idSchema, assetSchema),
    /** Custom archetypes used by tokens; built-ins are never stored. */
    archetypes: z.array(tokenArchetypeSchema),
    thumbnail: assetSchema.nullable(),
    createdAt: isoDateSchema,
    updatedAt: isoDateSchema,
  })
  .superRefine((object, ctx) => {
    const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message })
    const seenTags = new Set<string>()
    object.tags.forEach((tag, i) => {
      const key = tag.toLowerCase()
      if (seenTags.has(key)) issue(['tags', i], `powtórzony tag "${tag}"`)
      seenTags.add(key)
    })
    if (object.thumbnail && object.thumbnail.mime !== 'image/png' && object.thumbnail.mime !== 'image/webp') {
      issue(['thumbnail', 'mime'], 'miniatura musi być w formacie PNG lub WebP')
    }
    const archetypeIds = new Set<string>()
    object.archetypes.forEach((a, i) => {
      if (BUILT_IN_ARCHETYPE_IDS.includes(a.id)) issue(['archetypes', i, 'id'], `"${a.id}" jest archetypem wbudowanym`)
      if (archetypeIds.has(a.id)) issue(['archetypes', i, 'id'], `powtórzony identyfikator "${a.id}" (archetypy)`)
      archetypeIds.add(a.id)
    })
    const seen = new Set<string>()
    const walk = (elements: readonly MapElement[], path: (string | number)[]): void => {
      elements.forEach((el, i) => {
        const elPath = [...path, i]
        if (seen.has(el.id)) issue([...elPath, 'id'], `powtórzony identyfikator "${el.id}" (elementy)`)
        seen.add(el.id)
        const childIssue = compoundChildIssue(el)
        if (childIssue) issue([...elPath, 'children'], childIssue)
        if (el.type === 'image' && !(el.assetId in object.assets)) {
          issue([...elPath, 'assetId'], `nie istnieje zasób "${el.assetId}"`)
        } else if (el.type === 'token' && !BUILT_IN_ARCHETYPE_IDS.includes(el.archetypeId) && !archetypeIds.has(el.archetypeId)) {
          issue([...elPath, 'archetypeId'], `nieznany archetyp żetonu "${el.archetypeId}"`)
        } else if (el.type === 'group' || el.type === 'compound') walk(el.children, [...elPath, 'children'])
      })
    }
    walk(object.elements, ['elements'])
  })

export const objectLibraryFileSchema = z.strictObject({
  format: z.literal(OBJECT_LIBRARY_FORMAT),
  version: z.literal(OBJECT_LIBRARY_VERSION),
  exportedAt: isoDateSchema,
  objects: z.array(libraryObjectSchema),
})

export type LibraryObject = z.infer<typeof libraryObjectSchema>
export type ObjectLibraryFile = z.infer<typeof objectLibraryFileSchema>
