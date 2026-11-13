/**
 * The tiny seam between the presentation and the wire. M7 ships the BroadcastChannel
 * implementation (a second window on the same computer); M8 plugs a WebSocket relay in behind
 * the same three methods. Receivers get `unknown` and must validate (see parseMessage).
 */
export interface Transport {
  send(message: unknown): void
  subscribe(listener: (raw: unknown) => void): () => void
  close(): void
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
