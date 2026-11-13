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

/** Tallest obstacle / eye height accepted (metres). */
export const MAX_HEIGHT_M = 100

/**
 * Makes a shape block line of sight. `heightM: null` = full height (to the ceiling), a number =
 * the obstacle's height in metres (lower than the observer's eyes = only partial cover).
 * `null` on the element = it does not block at all.
 */
export const occluderSchema = z.strictObject({
  heightM: z.number().positive().max(MAX_HEIGHT_M).nullable(),
})
/** Absent = null = does not block (old files have no such key). */
const occluderField = occluderSchema.nullable().optional()

export const rectElementSchema = z.strictObject({
  ...baseShape,
  type: z.literal('rect'),
  width: z.number().positive(),
  height: z.number().positive(),
  stroke: hexColorSchema,
  fill: fillSchema,
  strokeWidth: z.number().min(0),
  occluder: occluderField,
})

export const ellipseElementSchema = z.strictObject({
  ...baseShape,
  type: z.literal('ellipse'),
  radiusX: z.number().positive(),
  radiusY: z.number().positive(),
  stroke: hexColorSchema,
  fill: fillSchema,
  strokeWidth: z.number().min(0),
  occluder: occluderField,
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
  occluder: occluderField,
  /** Holes of a closed line (flat point rings, same frame as `points`); only from a flattened boolean shape. */
  holes: z.array(pointsSchema(6)).optional(),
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

export const STANCES = ['standing', 'crouching', 'prone', 'custom'] as const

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
  /** Posture: sets the eye height / body height for line of sight (see tokenHeight). */
  stance: z.enum(STANCES).default('standing'),
  /** Eye height in metres, used only for the 'custom' stance (a drone, a sniper on a balcony). */
  eyeHeightM: z.number().positive().max(MAX_HEIGHT_M).nullable().default(null),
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
  occluder: occluderField,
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

export const COMPOUND_OPS = ['union', 'subtract', 'intersect', 'exclude'] as const
export type CompoundOp = (typeof COMPOUND_OPS)[number]

/**
 * A boolean combination of shapes (Figma-like): the result of `op` over the child shapes is
 * drawn with the compound's own style, the children stay editable. Child coordinates are relative
 * to the compound origin (x, y) and rotated by its rotation, like in a group.
 */
export interface CompoundElement extends BaseProps {
  type: 'compound'
  name: string
  op: CompoundOp
  fill: string | null
  stroke: string
  strokeWidth: number
  occluder?: Occluder | null
  children: MapElement[]
}
export type MapElement = LeafElement | GroupElement | CompoundElement

/** An element that holds child elements in its own frame. */
export type ContainerElement = GroupElement | CompoundElement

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

export const compoundElementSchema = z.strictObject({
  ...baseShape,
  type: z.literal('compound'),
  name: z.string().max(GROUP_NAME_MAX).default(''),
  op: z.enum(COMPOUND_OPS),
  fill: fillSchema,
  stroke: hexColorSchema,
  strokeWidth: z.number().min(0),
  occluder: occluderField,
  /** At least one child (the editor creates compounds of two or more); only shapes (see project integrity). */
  get children(): z.ZodArray<z.ZodType<MapElement>> {
    return z.array(z.lazy(() => mapElementSchema)).min(1)
  },
})

/** Element types allowed directly inside a compound. */
export const COMPOUND_CHILD_TYPES: readonly string[] = ['rect', 'ellipse', 'line', 'area', 'compound']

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
    compoundElementSchema,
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
export type Occluder = z.infer<typeof occluderSchema>
export type Stance = (typeof STANCES)[number]
export type TokenSide = (typeof TOKEN_SIDES)[number]
export type AreaKind = (typeof AREA_KINDS)[number]
export type AreaPattern = (typeof AREA_PATTERNS)[number]
export type DeviceKind = (typeof DEVICE_KINDS)[number]

/** Polish message when a compound holds a child that is not a shape (or an open line); otherwise null. */
export function compoundChildIssue(el: MapElement): string | null {
  if (el.type !== 'compound') return null
  for (const child of el.children) {
    if (!COMPOUND_CHILD_TYPES.includes(child.type)) {
      return `kształt złożony może zawierać tylko kształty (nie "${child.type}")`
    }
  }
  return null
}
