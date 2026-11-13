import { newRelaySecret } from '@/shared/relayProtocol'

export interface RelayRoom {
  room: string
  gmKey: string
}

const PREFIX = 'cpred-netmap:relay:'
const SECRET = /^[A-Za-z0-9_-]{22,64}$/

/** Fallback when localStorage is blocked: the room still survives for this page session. */
const memory = new Map<string, RelayRoom>()

const keyOf = (projectId: string) => `${PREFIX}${projectId}`

function read(projectId: string): RelayRoom | null {
  try {
    const raw = window.localStorage.getItem(keyOf(projectId))
    if (!raw) return null
    const data = JSON.parse(raw) as Partial<RelayRoom>
    return typeof data.room === 'string' && typeof data.gmKey === 'string' && SECRET.test(data.room) && SECRET.test(data.gmKey)
      ? { room: data.room, gmKey: data.gmKey }
      : null
  } catch {
    return null
  }
}

function write(projectId: string, value: RelayRoom): void {
  memory.set(projectId, value)
  try {
    window.localStorage.setItem(keyOf(projectId), JSON.stringify(value))
  } catch {
    // private mode: the memory copy is all there is
  }
}

/**
 * The room code + GM key of a project, created on first use. Stored per project in this browser
 * only (never in the project file or an export), so the players' link survives GM reloads.
 */
export function loadRelayRoom(projectId: string): RelayRoom {
  const existing = read(projectId) ?? memory.get(projectId)
  if (existing) return existing
  return rotateRelayRoom(projectId)
}

/** A fresh room code and key: the old link stops working. */
export function rotateRelayRoom(projectId: string): RelayRoom {
  const value = { room: newRelaySecret(), gmKey: newRelaySecret() }
  write(projectId, value)
  return value
}
