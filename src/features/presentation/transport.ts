/**
 * The tiny seam between the presentation and the wire. M7 ships the BroadcastChannel
 * implementation (a second window on the same computer); M8 plugs a WebSocket relay in behind
 * the same three methods. Receivers get `unknown` and must validate (see parseMessage).
 */
export interface Transport {
  /** `to` is a relay client id: only an addressable transport can honour it (see combineTransports). */
  send(message: unknown, to?: string): void
  /** `meta.from` is the relay client id of the sender (absent for local messages). */
  subscribe(listener: (raw: unknown, meta?: { from?: string }) => void): () => void
  close(): void
  /** The relay can send to one client; a local broadcast cannot. */
  readonly addressable?: boolean
  /** A relay client disappeared (its presence must go). */
  onPeerLeft?(listener: (clientId: string) => void): () => void
}

/**
 * Fan-out over several transports (local window + relay): sends go to all of them, targeted
 * sends only to the addressable ones, and everything received is merged. The publisher and the
 * host do not know there is more than one wire.
 */
export function combineTransports(...transports: Transport[]): Transport {
  return {
    send: (message, to) => {
      for (const t of transports) if (to === undefined || t.addressable) t.send(message, to)
    },
    subscribe: (listener) => {
      const offs = transports.map((t) => t.subscribe(listener))
      return () => offs.forEach((off) => off())
    },
    close: () => transports.forEach((t) => t.close()),
    addressable: transports.some((t) => t.addressable),
    onPeerLeft: (listener) => {
      const offs = transports.flatMap((t) => (t.onPeerLeft ? [t.onPeerLeft(listener)] : []))
      return () => offs.forEach((off) => off())
    },
  }
}

export const CHANNEL_NAME = 'cpred-netmap-presentation'

/** Same-computer transport over a BroadcastChannel (not delivered to the sending object itself). */
export function createBroadcastTransport(name = CHANNEL_NAME): Transport | null {
  if (typeof BroadcastChannel === 'undefined') return null
  const channel = new BroadcastChannel(name)
  const listeners = new Set<(raw: unknown) => void>()
  channel.onmessage = (event: MessageEvent) => {
    for (const listener of [...listeners]) listener(event.data)
  }
  return {
    send: (message) => {
      try {
        channel.postMessage(message)
      } catch {
        // a message that cannot be cloned is dropped; the presentation is best-effort
      }
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    close: () => {
      listeners.clear()
      channel.close()
    },
  }
}
