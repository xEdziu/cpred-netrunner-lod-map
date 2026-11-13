import { z } from 'zod'
import { hexColorSchema, idSchema } from '@/model'
import { playerStateSchema } from './playerState'

/**
 * Wire protocol of the presentation. Everything is ephemeral (never saved) and every receiver
 * validates what arrives: a message that does not parse is ignored. The player only ever sends
 * presence / cursor / viewport / laser / hello / requestState / bye, never anything that could
 * change the project.
 */

export const GM_PEER_ID = 'gm'
export const GM_NAME = 'MG'
/** Fixed colour of the GM (ink, distinct from the player palette). */
export const GM_COLOR = '#F2ECE8'

export const NAME_MAX = 24
export const VIEWS = ['map', 'net', 'combat'] as const
export type PresenceView = (typeof VIEWS)[number]

/** Longest laser batch accepted in one message (coordinates, i.e. 2 per point). */
export const LASER_BATCH_MAX = 80

const coord = z.number()

export const peerSchema = z.strictObject({
  id: idSchema,
  name: z.string().trim().min(1).max(NAME_MAX),
  color: hexColorSchema,
  role: z.enum(['gm', 'player']),
})
export type Peer = z.infer<typeof peerSchema>

const viewSchema = z.enum(VIEWS)

export const messageSchema = z.discriminatedUnion('t', [
  /** A player joined: the GM answers with the current state. */
  z.strictObject({ t: z.literal('hello'), peer: peerSchema, view: viewSchema }),
  /** Heartbeat / view change; carries the full peer so late joiners learn who is here. */
  z.strictObject({ t: z.literal('presence'), peer: peerSchema, view: viewSchema, sceneId: idSchema.nullable() }),
  z.strictObject({ t: z.literal('requestState'), peerId: idSchema }),
  z.strictObject({ t: z.literal('bye'), peerId: idSchema }),
  /** GM -> players: what they may see (already filtered). */
  z.strictObject({ t: z.literal('state'), state: playerStateSchema }),
  z.strictObject({ t: z.literal('freeze'), frozen: z.boolean() }),
  /** Pointer in world metres; null = it left the map. */
  z.strictObject({
    t: z.literal('cursor'),
    peerId: idSchema,
    at: z.strictObject({ x: coord, y: coord }).nullable(),
  }),
  /** Visible world rectangle of a player's map view. */
  z.strictObject({
    t: z.literal('viewport'),
    peerId: idSchema,
    box: z.strictObject({ minX: coord, minY: coord, maxX: coord, maxY: coord }),
  }),
  /** Laser trail points [x0, y0, x1, y1, ...]; `reset` starts a new stroke. */
  z.strictObject({
    t: z.literal('laser'),
    peerId: idSchema,
    points: z.array(coord).max(LASER_BATCH_MAX).refine((p) => p.length % 2 === 0, 'odd length'),
    reset: z.boolean(),
  }),
])

export type Message = z.infer<typeof messageSchema>
export type MessageOf<T extends Message['t']> = Extract<Message, { t: T }>

/** The message in `raw`, or null when it is not a valid one (junk is ignored). */
export function parseMessage(raw: unknown): Message | null {
  const result = messageSchema.safeParse(raw)
  return result.success ? result.data : null
}

/** Colours a player can pick: 8 distinct hues, none of them the NET blue or the ICE yellow. */
export const PLAYER_COLORS: readonly string[] = [
  '#E4572E', // red-orange
  '#F28C28', // orange
  '#6BBF59', // green
  '#2FB5A3', // teal
  '#B085F5', // violet
  '#F277C6', // pink
  '#D4A373', // tan
  '#A0A4AB', // grey
]

/** Polish names of PLAYER_COLORS (same order) for screen readers and tooltips. */
export const PLAYER_COLOR_NAMES: readonly string[] = ['Czerwień', 'Pomarańcz', 'Zieleń', 'Morski', 'Fiolet', 'Róż', 'Piasek', 'Szary']

/** Name cleaned for the wire: trimmed, limited to NAME_MAX characters. */
export const cleanName = (name: string): string => name.trim().slice(0, NAME_MAX)
