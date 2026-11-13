import { create } from 'zustand'
import { relayInfoSchema, type RelayInfo } from '@/shared/relayProtocol'
import type { RelayStatus } from './relayTransport'

/** Ephemeral GM-side state of the network link (never saved). */
interface RelayState {
  /** The GM opened the Prezentacja panel: from now on the relay is used (if there is one). */
  requested: boolean
  /** unknown = not asked yet; unavailable = /api/info failed (plain `vite`, no relay running). */
  infoState: 'unknown' | 'ok' | 'unavailable'
  info: RelayInfo | null
  /** Status of the GM's relay socket (null = no relay transport). */
  status: RelayStatus | null
  /** Bumped when the room is rotated, so the host reconnects with the new code. */
  rotation: number
  request: () => void
  setInfo: (info: RelayInfo | null) => void
  setStatus: (status: RelayStatus | null) => void
  bumpRotation: () => void
  reset: () => void
}

const initial = { requested: false, infoState: 'unknown' as const, info: null, status: null, rotation: 0 }

export const useRelayStore = create<RelayState>()((set) => ({
  ...initial,
  request: () => set({ requested: true }),
  setInfo: (info) => set({ info, infoState: info ? 'ok' : 'unavailable' }),
  setStatus: (status) => set({ status }),
  bumpRotation: () => set((s) => ({ rotation: s.rotation + 1 })),
  reset: () => set({ ...initial }),
}))

/** GET /api/info; null when the relay server is not there or answers nonsense. */
export async function fetchRelayInfo(fetchFn: typeof fetch = fetch): Promise<RelayInfo | null> {
  try {
    const res = await fetchFn('/api/info', { cache: 'no-store', signal: AbortSignal.timeout(3000) })
    if (!res.ok) return null
    const parsed = relayInfoSchema.safeParse(await res.json())
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}
