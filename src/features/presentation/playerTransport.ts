import { roomFromHash } from './playerLink'
import { createRelayTransport, relayWsUrl } from './relayTransport'
import { createBroadcastTransport, type Transport } from './transport'

export interface PlayerTransportDeps {
  hash: string
  wsUrl: string
  relay: typeof createRelayTransport
  local: () => Transport | null
}

/** `#room=<code>` in the URL: over the relay; otherwise the local BroadcastChannel (second window). */
export function choosePlayerTransport(deps: PlayerTransportDeps): Transport | null {
  const room = roomFromHash(deps.hash)
  return room ? deps.relay({ url: deps.wsUrl, room, role: 'player' }) : deps.local()
}

export function createPlayerTransport(): Transport | null {
  return choosePlayerTransport({
    hash: window.location.hash,
    wsUrl: relayWsUrl(),
    relay: createRelayTransport,
    local: createBroadcastTransport,
  })
}
