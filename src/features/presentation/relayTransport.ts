import { serverMessageSchema, type RelayErrorCode, type Role } from '@/shared/relayProtocol'
import type { Transport } from './transport'

/**
 * closed = disconnected, a retry is scheduled; unavailable = no WebSocket in this browser.
 * (Errors from the server keep retrying: after a server restart the room only reappears once the
 * GM is back.)
 */
export type RelayStatus = 'connecting' | 'open' | 'closed' | 'unavailable'

/** The part of WebSocket the transport uses (the browser's and the `ws` package's both fit). */
export interface SocketLike {
  readyState: number
  onopen: ((event: unknown) => void) | null
  onmessage: ((event: { data: unknown }) => void) | null
  onclose: ((event: unknown) => void) | null
  onerror: ((event: unknown) => void) | null
  send(data: string): void
  close(): void
}
export type SocketFactory = (url: string) => SocketLike

const OPEN = 1

export interface RelayTransportOptions {
  /** ws:// or wss:// URL of the relay (`/ws`). */
  url: string
  room: string
  role: Role
  gmKey?: string
  socketFactory?: SocketFactory
  /** Reconnect delay: min * 2^attempt with +-20% jitter, capped at max. */
  backoff?: { minMs: number; maxMs: number }
  random?: () => number
}

export interface RelayTransport extends Transport {
  readonly addressable: true
  getStatus(): RelayStatus
  /** Last error code sent by the server since the last successful join (null = none). */
  getError(): RelayErrorCode | null
  onStatus(listener: (status: RelayStatus, error: RelayErrorCode | null) => void): () => void
  /** The GM left the room (players only). */
  onGmLeft(listener: () => void): () => void
  onPeerLeft(listener: (clientId: string) => void): () => void
}

export const isRelayTransport = (t: Transport | null): t is RelayTransport =>
  t !== null && typeof (t as Partial<RelayTransport>).getStatus === 'function'

/** `/ws` on this origin: ws: for http, wss: for https (the tunnel). */
export function relayWsUrl(loc: Pick<Location, 'protocol' | 'host'> = window.location): string {
  return `${loc.protocol === 'https:' ? 'wss:' : 'ws:'}//${loc.host}/ws`
}

/**
 * Transport over the WebSocket relay: join frame first, app messages wrapped as {t:'msg'},
 * every inbound frame validated, automatic reconnect with exponential backoff. Nothing is queued
 * while disconnected: on reconnect the GM answers the players' hello / requestState again.
 */
export function createRelayTransport(opts: RelayTransportOptions): RelayTransport {
  const { url, room, role, gmKey } = opts
  const { minMs, maxMs } = opts.backoff ?? { minMs: 1000, maxMs: 15_000 }
  const random = opts.random ?? Math.random
  const factory: SocketFactory | null =
    opts.socketFactory ?? (typeof WebSocket === 'undefined' ? null : (u) => new WebSocket(u) as unknown as SocketLike)

  const listeners = new Set<(raw: unknown, meta?: { from?: string }) => void>()
  const statusListeners = new Set<(status: RelayStatus, error: RelayErrorCode | null) => void>()
  const peerLeftListeners = new Set<(clientId: string) => void>()
  const gmLeftListeners = new Set<() => void>()

  let status: RelayStatus = factory ? 'connecting' : 'unavailable'
  let error: RelayErrorCode | null = null
  let socket: SocketLike | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let attempt = 0
  let closed = false

  const notify = () => {
    for (const l of [...statusListeners]) l(status, error)
  }
  const setStatus = (next: RelayStatus) => {
    if (next === status) return
    status = next
    notify()
  }

  function connect() {
    timer = null
    if (closed || !factory) return
    setStatus('connecting')
    let sock: SocketLike
    try {
      sock = factory(url)
    } catch {
      setStatus('unavailable')
      return
    }
    socket = sock
    sock.onopen = () => sock.send(JSON.stringify({ t: 'join', room, role, gmKey }))
    sock.onmessage = (event) => {
      if (socket !== sock || typeof event.data !== 'string') return
      let json: unknown
      try {
        json = JSON.parse(event.data)
      } catch {
        return
      }
      const parsed = serverMessageSchema.safeParse(json)
      if (!parsed.success) return
      const msg = parsed.data
      switch (msg.t) {
        case 'joined':
          attempt = 0
          error = null
          if (status === 'open') notify()
          else setStatus('open')
          break
        case 'msg':
          for (const l of [...listeners]) l(msg.payload, { from: msg.from })
          break
        case 'peer-left':
          for (const l of [...peerLeftListeners]) l(msg.clientId)
          break
        case 'gm-left':
          for (const l of [...gmLeftListeners]) l()
          break
        case 'error':
          error = msg.code
          notify()
          break
      }
    }
    sock.onerror = () => undefined // a close always follows
    sock.onclose = () => {
      if (socket !== sock) return
      socket = null
      if (closed) return
      setStatus('closed')
      const delay = Math.min(maxMs, minMs * 2 ** attempt * (0.8 + 0.4 * random()))
      attempt += 1
      timer = setTimeout(connect, delay)
    }
  }
  connect()

  return {
    addressable: true,
    send: (message, to) => {
      if (status !== 'open' || !socket || socket.readyState !== OPEN) return
      try {
        socket.send(JSON.stringify({ t: 'msg', to, payload: message }))
      } catch {
        // dropped: the presentation is best-effort
      }
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getStatus: () => status,
    getError: () => error,
    onStatus: (listener) => {
      statusListeners.add(listener)
      return () => statusListeners.delete(listener)
    },
    onGmLeft: (listener) => {
      gmLeftListeners.add(listener)
      return () => gmLeftListeners.delete(listener)
    },
    onPeerLeft: (listener) => {
      peerLeftListeners.add(listener)
      return () => peerLeftListeners.delete(listener)
    },
    close: () => {
      closed = true
      if (timer) clearTimeout(timer)
      timer = null
      const sock = socket
      socket = null
      if (sock) {
        sock.onclose = null
        sock.onmessage = null
        try {
          sock.close()
        } catch {
          // already closed
        }
      }
      listeners.clear()
      statusListeners.clear()
      peerLeftListeners.clear()
      gmLeftListeners.clear()
    },
  }
}
