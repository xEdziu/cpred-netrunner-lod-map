// WebSocket relay protocol shared by the relay server (server/) and the browser client.
// Keep this file free of React/DOM imports: Node loads it directly via type stripping.
//
// Flow: connect to `/ws` (the room code is never in the URL), send `join` first, wait for `joined`,
// then exchange `msg` frames. The server never inspects `payload`; it only relays it.
import { z } from 'zod'

export const RELAY_LIMITS = {
  /** Max raw frame size for a GM (maps can carry images). */
  gmMaxBytes: 16 * 1024 * 1024,
  /** Max raw frame size for a player. */
  playerMaxBytes: 8 * 1024,
  /** Max raw size of the first (join) frame. */
  joinMaxBytes: 1024,
  /** Player rate limit (token bucket); excess messages are dropped. */
  playerMsgPerSec: 40,
  maxClientsPerRoom: 32,
  maxRooms: 64,
  pingIntervalMs: 20_000,
  /** How long an empty room is kept so the GM can reconnect. */
  roomGraceMs: 60_000,
  /** Time a socket has to send its join frame. */
  joinTimeoutMs: 10_000,
} as const

/** base64url, >=128 bits of entropy when 22+ chars (16 random bytes). */
const secret = z.string().regex(/^[A-Za-z0-9_-]{22,64}$/)

export const roleSchema = z.enum(['gm', 'player'])
export type Role = z.infer<typeof roleSchema>

const clientId = z.string().min(1).max(64)

export const joinSchema = z
  .strictObject({ t: z.literal('join'), room: secret, role: roleSchema, gmKey: secret.optional() })
  .refine((m) => m.role !== 'gm' || m.gmKey !== undefined, { message: 'gmKey required for gm' })

/** Payload is opaque to the server; it only has to be present (JSON.parse never yields undefined). */
const payload = z.unknown().refine((v) => v !== undefined, { message: 'payload required' })

export const clientMsgSchema = z.strictObject({ t: z.literal('msg'), to: clientId.optional(), payload })

/** Everything a client may send. */
export const clientMessageSchema = z.union([joinSchema, clientMsgSchema])
export type ClientMessage = z.infer<typeof clientMessageSchema>

export const relayErrorCodeSchema = z.enum([
  'bad-message',
  'room-not-found',
  'bad-key',
  'room-full',
  'server-full',
  'too-large',
])
export type RelayErrorCode = z.infer<typeof relayErrorCodeSchema>

/** Everything the server may send. `from` is added by the server to relayed messages. */
export const serverMessageSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('joined'), clientId, role: roleSchema }),
  z.object({ t: z.literal('msg'), from: clientId, payload }),
  z.object({ t: z.literal('peer-left'), clientId }),
  z.object({ t: z.literal('gm-left') }),
  z.object({ t: z.literal('error'), code: relayErrorCodeSchema }),
])
export type ServerMessage = z.infer<typeof serverMessageSchema>

/** `GET /api/info` response. */
export const relayInfoSchema = z.object({
  version: z.string(),
  tunnelUrl: z.string().nullable(),
  /** Base URLs of this server on the local network (http://ip:port). */
  lanUrls: z.array(z.string()).default([]),
})
export type RelayInfo = z.infer<typeof relayInfoSchema>

/** 16 random bytes as base64url (22 chars) - use for room codes and GM keys. Works on plain http. */
export function newRelaySecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}
