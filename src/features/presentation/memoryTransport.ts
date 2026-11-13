import type { Transport } from './transport'

/**
 * In-process transport hub: every connection receives what the others send (like a
 * BroadcastChannel, never its own messages). Used by the tests as the stand-in for the wire.
 */
export function createMemoryHub(): { connect: () => Transport & { sent: unknown[] } } {
  const members = new Set<{ listeners: Set<(raw: unknown) => void> }>()
  return {
    connect: () => {
      const me = { listeners: new Set<(raw: unknown) => void>() }
      members.add(me)
      const sent: unknown[] = []
      return {
        sent,
        send: (message) => {
          const copy: unknown = structuredClone(message)
          sent.push(copy)
          for (const other of members) {
            if (other === me) continue
            for (const listener of [...other.listeners]) listener(structuredClone(copy))
          }
        },
        subscribe: (listener) => {
          me.listeners.add(listener)
          return () => me.listeners.delete(listener)
        },
        close: () => {
          me.listeners.clear()
          members.delete(me)
        },
      }
    },
  }
}
