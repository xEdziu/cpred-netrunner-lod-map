import { z } from 'zod'
import { hexColorSchema, idSchema, intSchema, pointsSchema } from './primitives'

const baseShape = {
  id: idSchema,
  x: z.number(),
  y: z.number(),
  rotation: z.number().default(0),
  locked: z.boolean().default(false),
  hiddenFromPlayers: z.boolean().default(false),
}

const fillSchema = hexColorSchema.nullable()

export const rectElementSchema = z.strictObject({
  ...baseShape,
  type: z.literal('rect'),
  width: z.number().positive(),
  height: z.number().positive(),
  stroke: hexColorSchema,
  fill: fillSchema,
  strokeWidth: z.number().min(0),
})

export const ellipseElementSchema = z.strictObject({
  ...baseShape,
  type: z.literal('ellipse'),
  radiusX: z.number().positive(),
  radiusY: z.number().positive(),
  stroke: hexColorSchema,
  fill: fillSchema,
  strokeWidth: z.number().min(0),
})

export const lineElementSchema = z.strictObject({
  ...baseShape,
  type: z.literal('line'),
  points: pointsSchema(4),
  stroke: hexColorSchema,
  strokeWidth: z.number().min(0),
  dashed: z.boolean().default(false),
  closed: z.boolean().default(false),
  fill: fillSchema,
})

export const freehandElementSchema = z.strictObject({
  ...baseShape,
  type: z.literal('freehand'),
  points: pointsSchema(4),
  stroke: hexColorSchema,
  strokeWidth: z.number().min(0),
})

export const textElementSchema = z.strictObject({
  ...baseShape,
  type: z.literal('text'),
  text: z.string().max(2000),
  /** Font size in metres. */
  fontSize: z.number().positive(),
  color: hexColorSchema,
})

export const imageElementSchema = z.strictObject({
  ...baseShape,
  type: z.literal('image'),
  assetId: idSchema,
  width: z.number().positive(),
  height: z.number().positive(),
})

export const TOKEN_SIDES = ['player', 'enemy', 'neutral'] as const

export const DEFAULT_TOKEN_SIZE_M = 1.6

export const tokenVisionSchema = z.strictObject({
  angleDeg: z.number().min(10).max(360),
  rangeM: z.number().positive(),
})

export const tokenElementSchema = z.strictObject({
  ...baseShape,
  type: z.literal('token'),
  /** Diameter in metres. */
  size: z.number().positive().default(DEFAULT_TOKEN_SIZE_M),
  /** Vision cone drawn in the token's facing direction (rotation); null = none. */
  vision: tokenVisionSchema.nullable().default(null),
  archetypeId: idSchema,
  label: z.string().max(60),
  side: z.enum(TOKEN_SIDES),
  notes: z.string().max(4000).default(''),
  hp: z.strictObject({ current: intSchema, max: intSchema.min(1) }),
  /** REF stat, used for the initiative roll. */
  reflexes: intSchema.nullable().default(null),
  showHpToPlayers: z.boolean().default(false),
  color: hexColorSchema.nullable(),
})

export const AREA_KINDS = ['zone', 'cover', 'danger', 'range', 'custom'] as const
export const AREA_PATTERNS = ['solid', 'hatched', 'outline'] as const

export const areaGeometrySchema = z.discriminatedUnion('shape', [
  z.strictObject({
    shape: z.literal('rect'),
    width: z.number().positive(),
    height: z.number().positive(),
  }),
  z.strictObject({ shape: z.literal('circle'), radius: z.number().positive() }),
  z.strictObject({ shape: z.literal('polygon'), points: pointsSchema(6) }),
])

export const areaElementSchema = z.strictObject({
  ...baseShape,
  type: z.literal('area'),
  label: z.string().max(60).default(''),
  kind: z.enum(AREA_KINDS),
  color: hexColorSchema,
  pattern: z.enum(AREA_PATTERNS),
  geometry: areaGeometrySchema,
})

export const DEVICE_KINDS = ['camera', 'turret', 'door', 'drone', 'alarm', 'other'] as const

export const deviceElementSchema = z.strictObject({
  ...baseShape,
  type: z.literal('device'),
  kind: z.enum(DEVICE_KINDS),
  label: z.string().max(60).default(''),
  /** Single source of truth for the node <-> device link. */
  nodeRef: z.strictObject({ floorId: idSchema, contentId: idSchema }).nullable(),
})

export const accessPointElementSchema = z.strictObject({
  ...baseShape,
  type: z.literal('accessPoint'),
  label: z.string().max(60).default(''),
  rangeM: z.union([z.literal(6), z.literal(8)]).default(6),
})

export const leafElementSchema = z.discriminatedUnion('type', [
  rectElementSchema,
  ellipseElementSchema,
  lineElementSchema,
  freehandElementSchema,
  textElementSchema,
  imageElementSchema,
  tokenElementSchema,
  areaElementSchema,
  deviceElementSchema,
  accessPointElementSchema,
])

export type LeafElement = z.infer<typeof leafElementSchema>
type BaseProps = z.infer<z.ZodObject<typeof baseShape>>

/**
 * A set of elements that is moved, rotated and scaled as one. Children coordinates are relative
 * to the group origin (x, y) and rotated by the group rotation; groups nest.
 */
export interface GroupElement extends BaseProps {
  type: 'group'
  name: string
  children: MapElement[]
}
export type MapElement = LeafElement | GroupElement

export const GROUP_NAME_MAX = 60

export const groupElementSchema = z.strictObject({
  ...baseShape,
  type: z.literal('group'),
  name: z.string().max(GROUP_NAME_MAX).default(''),
  /** At least one child (the editor creates groups of two or more and prunes empty ones). */
  get children(): z.ZodArray<z.ZodType<MapElement>> {
    return z.array(z.lazy(() => mapElementSchema)).min(1)
  },
})

export const mapElementSchema: z.ZodType<MapElement> = z.lazy(() =>
  z.discriminatedUnion('type', [
    rectElementSchema,
    ellipseElementSchema,
    lineElementSchema,
    freehandElementSchema,
    textElementSchema,
    imageElementSchema,
    tokenElementSchema,
    areaElementSchema,
    deviceElementSchema,
    accessPointElementSchema,
    groupElementSchema,
  ]),
)

export type MapElementType = MapElement['type']
export type RectElement = z.infer<typeof rectElementSchema>
export type EllipseElement = z.infer<typeof ellipseElementSchema>
export type LineElement = z.infer<typeof lineElementSchema>
export type FreehandElement = z.infer<typeof freehandElementSchema>
export type TextElement = z.infer<typeof textElementSchema>
export type ImageElement = z.infer<typeof imageElementSchema>
export type TokenElement = z.infer<typeof tokenElementSchema>
export type AreaElement = z.infer<typeof areaElementSchema>
export type DeviceElement = z.infer<typeof deviceElementSchema>
export type AccessPointElement = z.infer<typeof accessPointElementSchema>
export type AreaGeometry = z.infer<typeof areaGeometrySchema>
export type TokenVision = z.infer<typeof tokenVisionSchema>
export type TokenSide = (typeof TOKEN_SIDES)[number]
export type AreaKind = (typeof AREA_KINDS)[number]
export type AreaPattern = (typeof AREA_PATTERNS)[number]
export type DeviceKind = (typeof DEVICE_KINDS)[number]
