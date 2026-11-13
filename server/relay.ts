// In-memory room relay. Keeps only room membership; never stores or inspects payloads.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import type { WebSocket, RawData } from 'ws'
import {
  RELAY_LIMITS,
  clientMessageSchema,
  type RelayErrorCode,
  type Role,
  type ServerMessage,
} from '../src/shared/relayProtocol.ts'

type Limits = { -readonly [K in keyof typeof RELAY_LIMITS]: number }
export type RelayOptions = Partial<Limits>

type Client = {
  id: string
  role: Role
  ws: WebSocket
  tokens: number
  refilledAt: number
  abuse: number
  abuseSince: number
}
type Room = { keyHash: Buffer; clients: Map<string, Client>; timer?: NodeJS.Timeout }

const hash = (s: string) => createHash('sha256').update(s).digest()
const MAX_BACKLOG = 2 * RELAY_LIMITS.gmMaxBytes
/** Dropped/invalid player messages tolerated per 10 s before the socket is closed. */
const ABUSE_LIMIT = 100

export function createRelay(options: RelayOptions = {}) {
  const limits: Limits = { ...RELAY_LIMITS, ...options }
  const rooms = new Map<string, Room>()
  const sockets = new Set<WebSocket>()

  const sendRaw = (ws: WebSocket, out: string) => {
    if (ws.readyState !== ws.OPEN) return
    if (ws.bufferedAmount > MAX_BACKLOG) return ws.terminate() // hopelessly slow consumer
    ws.send(out)
  }
  const send = (ws: WebSocket, msg: ServerMessage) => sendRaw(ws, JSON.stringify(msg))
  const fail = (ws: WebSocket, code: RelayErrorCode) => {
    send(ws, { t: 'error', code })
    ws.close(1008, code)
  }

  function parse(data: Buffer) {
    try {
      const result = clientMessageSchema.safeParse(JSON.parse(data.toString('utf8')))
      return result.success ? result.data : null
    } catch {
      return null
    }
  }

  function leave(roomId: string, room: Room, client: Client) {
    room.clients.delete(client.id)
    for (const c of room.clients.values()) send(c.ws, { t: 'peer-left', clientId: client.id })
    if (client.role === 'gm' && ![...room.clients.values()].some((c) => c.role === 'gm')) {
      for (const c of room.clients.values()) send(c.ws, { t: 'gm-left' })
    }
    if (room.clients.size === 0) {
      room.timer = setTimeout(() => {
        if (room.clients.size === 0 && rooms.get(roomId) === room) rooms.delete(roomId)
      }, limits.roomGraceMs)
      room.timer.unref()
    }
  }

  function handleConnection(ws: WebSocket) {
    sockets.add(ws)
    let alive = true
    let joined: { roomId: string; room: Room; client: Client } | null = null
    const joinTimer = setTimeout(() => ws.close(1008, 'join-timeout'), limits.joinTimeoutMs)
    const ping = setInterval(() => {
      if (!alive) return ws.terminate()
      alive = false
      ws.ping()
    }, limits.pingIntervalMs)
    ws.on('pong', () => (alive = true))
    ws.on('error', () => ws.terminate())
    ws.on('close', () => {
      clearTimeout(joinTimer)
      clearInterval(ping)
      sockets.delete(ws)
      if (joined) leave(joined.roomId, joined.room, joined.client)
    })

    ws.on('message', (data: RawData, isBinary: boolean) => {
      if (isBinary || !Buffer.isBuffer(data)) return ws.close(1003, 'text-only')
      if (!joined) return onJoin(data)
      const { room, client } = joined
      if (client.role === 'player' && !allowPlayer(client, data.length)) return
      const msg = parse(data)
      if (!msg || msg.t !== 'msg') return rejectInvalid(client)
      if (client.role === 'player' && msg.to !== undefined) return rejectInvalid(client)
      const out = JSON.stringify({ t: 'msg', from: client.id, payload: msg.payload } satisfies ServerMessage)
      if (client.role === 'gm') {
        const targets =
          msg.to !== undefined
            ? [room.clients.get(msg.to)]
            : [...room.clients.values()].filter((c) => c.role === 'player')
        for (const c of targets) if (c && c !== client) sendRaw(c.ws, out)
      } else {
        for (const c of room.clients.values()) if (c !== client) sendRaw(c.ws, out)
      }
    })

    function onJoin(data: Buffer) {
      if (data.length > limits.joinMaxBytes) return ws.close(1009, 'too-large')
      const msg = parse(data)
      if (!msg || msg.t !== 'join') return fail(ws, 'bad-message')
      let room = rooms.get(msg.room)
      if (msg.role === 'gm') {
        const keyHash = hash(msg.gmKey ?? '')
        if (!room) {
          if (rooms.size >= limits.maxRooms) return fail(ws, 'server-full')
          room = { keyHash, clients: new Map() }
          rooms.set(msg.room, room)
        } else if (!timingSafeEqual(room.keyHash, keyHash)) {
          return fail(ws, 'bad-key')
        }
      } else if (!room) {
        return fail(ws, 'room-not-found')
      }
      if (room.clients.size >= limits.maxClientsPerRoom) return fail(ws, 'room-full')
      clearTimeout(room.timer)
      clearTimeout(joinTimer)
      const now = Date.now()
      const client: Client = {
        id: randomBytes(9).toString('base64url'),
        role: msg.role,
        ws,
        tokens: limits.playerMsgPerSec,
        refilledAt: now,
        abuse: 0,
        abuseSince: now,
      }
      room.clients.set(client.id, client)
      joined = { roomId: msg.room, room, client }
      send(ws, { t: 'joined', clientId: client.id, role: client.role })
    }

    function rejectInvalid(client: Client) {
      send(ws, { t: 'error', code: 'bad-message' })
      if (client.role === 'player') noteAbuse(client)
    }

    function noteAbuse(client: Client) {
      const now = Date.now()
      if (now - client.abuseSince > 10_000) {
        client.abuse = 0
        client.abuseSince = now
      }
      if (++client.abuse > ABUSE_LIMIT) ws.close(1008, 'rate-limit')
    }

    /** Size + token-bucket check for players; false means the message was dropped. */
    function allowPlayer(client: Client, size: number): boolean {
      if (size > limits.playerMaxBytes) {
        send(ws, { t: 'error', code: 'too-large' })
        noteAbuse(client)
        return false
      }
      const now = Date.now()
      const cap = limits.playerMsgPerSec
      client.tokens = Math.min(cap, client.tokens + ((now - client.refilledAt) / 1000) * cap)
      client.refilledAt = now
      if (client.tokens < 1) {
        noteAbuse(client)
        return false
      }
      client.tokens -= 1
      return true
    }
  }

  return {
    handleConnection,
    get socketCount() {
      return sockets.size
    },
    get roomCount() {
      return rooms.size
    },
    close() {
      for (const room of rooms.values()) clearTimeout(room.timer)
      rooms.clear()
      for (const ws of sockets) ws.terminate()
    },
  }
}
