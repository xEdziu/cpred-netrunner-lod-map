import { create } from 'zustand'
import type { BBox } from '../map/geometry'
import type { Message, Peer, PresenceView } from './messages'

/** A peer silent for this long is considered gone. */
export const PEER_TIMEOUT_MS = 12_000
/** How long a laser trail stays visible (it fades out over this time). */
export const LASER_TTL_MS = 1500
/** A cursor that did not move for this long is hidden. */
export const CURSOR_TTL_MS = 6000
/** Most points kept per laser trail. */
const LASER_MAX_POINTS = 240

export interface PeerState extends Peer {
  view: PresenceView
  sceneId: string | null
  lastSeen: number
  cursor: { x: number; y: number; at: number } | null
  viewport: BBox | null
}

export interface LaserPoint {
  x: number
  y: number
  t: number
}

export interface LaserTrail {
  /** Strokes (a new one starts on `reset`), oldest first. */
  strokes: LaserPoint[][]
}

/** Ephemeral view of who is connected, where their pointers are and their laser trails. */
interface PresenceState {
  peers: Record<string, PeerState>
  lasers: Record<string, LaserTrail>
  /** Applies a received message (`now` = Date.now()); returns true when it was a new peer's first sight. */
  apply: (message: Message, now: number) => boolean
  /** Drops silent peers and expired laser points. */
  prune: (now: number) => void
  forget: (peerId: string) => void
  reset: () => void
}

function upsert(peers: Record<string, PeerState>, peer: Peer, view: PresenceView, sceneId: string | null, now: number): PeerState {
  const prev = peers[peer.id]
  return {
    ...peer,
    view,
    sceneId,
    lastSeen: now,
    cursor: prev?.cursor ?? null,
    viewport: prev?.viewport ?? null,
  }
}

export const usePresenceStore = create<PresenceState>()((set, get) => ({
  peers: {},
  lasers: {},
  apply: (message, now) => {
    const { peers, lasers } = get()
    switch (message.t) {
      case 'hello':
      case 'presence': {
        const isNew = !peers[message.peer.id]
        const sceneId = message.t === 'presence' ? message.sceneId : (peers[message.peer.id]?.sceneId ?? null)
        set({ peers: { ...peers, [message.peer.id]: upsert(peers, message.peer, message.view, sceneId, now) } })
        return isNew
      }
      case 'bye':
        get().forget(message.peerId)
        return false
      case 'cursor': {
        const peer = peers[message.peerId]
        if (!peer) return false
        set({
          peers: {
            ...peers,
            [peer.id]: { ...peer, lastSeen: now, cursor: message.at ? { ...message.at, at: now } : null },
          },
        })
        return false
      }
      case 'viewport': {
        const peer = peers[message.peerId]
        if (!peer) return false
        set({ peers: { ...peers, [peer.id]: { ...peer, lastSeen: now, viewport: message.box } } })
        return false
      }
      case 'laser': {
        const peer = peers[message.peerId]
        if (!peer) return false
        const trail = lasers[peer.id] ?? { strokes: [] }
        const strokes = trail.strokes.map((s) => s)
        if (message.reset || strokes.length === 0) strokes.push([])
        const last = [...strokes[strokes.length - 1]]
        for (let i = 0; i + 1 < message.points.length; i += 2) {
          last.push({ x: message.points[i], y: message.points[i + 1], t: now })
        }
        strokes[strokes.length - 1] = last.slice(-LASER_MAX_POINTS)
        set({
          peers: { ...peers, [peer.id]: { ...peer, lastSeen: now } },
          lasers: { ...lasers, [peer.id]: { strokes } },
        })
        return false
      }
      default:
        return false
    }
  },
  prune: (now) => {
    const { peers, lasers } = get()
    const livePeers: Record<string, PeerState> = {}
    let changed = false
    for (const [id, peer] of Object.entries(peers)) {
      if (now - peer.lastSeen > PEER_TIMEOUT_MS) {
        changed = true
        continue
      }
      livePeers[id] = peer
    }
    const liveLasers: Record<string, LaserTrail> = {}
    for (const [id, trail] of Object.entries(lasers)) {
      const strokes = trail.strokes
        .map((s) => s.filter((p) => now - p.t <= LASER_TTL_MS))
        .filter((s) => s.length > 0)
      if (strokes.length !== trail.strokes.length || strokes.some((s, i) => s.length !== trail.strokes[i].length)) changed = true
      if (strokes.length > 0 && livePeers[id]) liveLasers[id] = { strokes }
      else if (trail.strokes.length > 0) changed = true
    }
    if (changed) set({ peers: livePeers, lasers: liveLasers })
  },
  forget: (peerId) => {
    const { peers, lasers } = get()
    if (!peers[peerId] && !lasers[peerId]) return
    const nextPeers = { ...peers }
    delete nextPeers[peerId]
    const nextLasers = { ...lasers }
    delete nextLasers[peerId]
    set({ peers: nextPeers, lasers: nextLasers })
  },
  reset: () => set({ peers: {}, lasers: {} }),
}))

/** Connected players (not the GM), oldest join first by name for a stable list. */
export function playersOf(peers: Record<string, PeerState>): PeerState[] {
  return Object.values(peers)
    .filter((p) => p.role === 'player')
    .sort((a, b) => a.name.localeCompare(b.name, 'pl'))
}

/** Does the peer's cursor belong on this map right now? */
export function cursorVisible(peer: PeerState, selfId: string, sceneId: string, now: number): boolean {
  return (
    peer.id !== selfId &&
    peer.view === 'map' &&
    peer.sceneId === sceneId &&
    peer.cursor !== null &&
    now - peer.cursor.at < CURSOR_TTL_MS
  )
}

/** „teraz” / „12 s temu” for the connected list. */
export function lastSeenLabel(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  return s < 4 ? 'teraz' : `${s} s temu`
}
