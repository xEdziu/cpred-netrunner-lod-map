import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { newId } from '@/model'
import { cleanName, parseMessage, type Peer, type PresenceView } from './messages'
import type { PlayerState } from './playerState'
import type { PlayerProfile } from './profile'
import { PresenceSender } from './presenceSender'
import { usePresenceStore } from './presenceStore'
import type { LinkState } from './linkMessages'
import { createPlayerTransport } from './playerTransport'
import { isRelayTransport } from './relayTransport'
import type { Transport } from './transport'

export const PLAYER_HEARTBEAT_MS = 3000
/** While no state has arrived the player keeps asking. */
export const REQUEST_STATE_MS = 2000

export interface PlayerConnection {
  /** The latest state the GM published (null = still waiting). */
  state: PlayerState | null
  /** The GM froze the view: the picture below is not live. */
  frozen: boolean
  /** No transport (BroadcastChannel unavailable). */
  unavailable: boolean
  peer: Peer
  /** Outgoing presence (null until connected). */
  getSender: () => PresenceSender | null
  /** State of the network link (null on the local BroadcastChannel). */
  link: LinkState | null
}

/**
 * The player's side of the wire: joins (hello), keeps presence alive, receives the validated
 * state and everybody's pointers. It only ever SENDS presence messages; nothing here can change
 * the project.
 */
export function usePlayerConnection(
  profile: PlayerProfile,
  view: PresenceView,
  makeTransport: () => Transport | null = createPlayerTransport,
): PlayerConnection {
  const peer = useMemo<Peer>(
    () => ({ id: newId(), name: cleanName(profile.name), color: profile.color, role: 'player' }),
    [profile.name, profile.color],
  )
  const [state, setState] = useState<PlayerState | null>(null)
  const [frozen, setFrozen] = useState(false)
  const senderRef = useRef<PresenceSender | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [link, setLink] = useState<LinkState | null>(null)
  const viewRef = useRef(view)
  const sceneRef = useRef<string | null>(null)
  useEffect(() => {
    viewRef.current = view
    sceneRef.current = state?.sceneId ?? null
  })

  useEffect(() => {
    const transport = makeTransport()
    if (!transport) {
      // not a synchronous setState inside the effect: the view reads "unavailable" one tick later
      void Promise.resolve().then(() => setUnavailable(true))
      return
    }
    const out = new PresenceSender(transport, peer)
    senderRef.current = out
    const presence = usePresenceStore
    presence.getState().reset()
    presence.getState().apply({ t: 'presence', peer, view: viewRef.current, sceneId: null }, Date.now())

    const off = transport.subscribe((raw) => {
      const msg = parseMessage(raw)
      if (!msg) return
      if (msg.t === 'state') {
        setState(msg.state)
        return
      }
      if (msg.t === 'freeze') {
        setFrozen(msg.frozen)
        return
      }
      // players never talk to other players' hello / requestState handlers
      if (msg.t === 'requestState') return
      if ((msg.t === 'hello' || msg.t === 'presence') && msg.peer.id === peer.id) return
      if (msg.t === 'cursor' || msg.t === 'viewport' || msg.t === 'laser') {
        if (msg.peerId === peer.id) return
      }
      presence.getState().apply(msg, Date.now())
    })

    const sayHello = () => {
      out.hello(viewRef.current)
      out.requestState()
    }
    let offLink: (() => void)[] = []
    if (isRelayTransport(transport)) {
      // nothing can be sent before the relay says `joined`: (re)introduce ourselves on every open
      let wasOpen = false
      let gmLeft = false
      const publish = () => {
        const status = transport.getStatus()
        if (status === 'open') wasOpen = true
        setLink({ status, error: transport.getError(), wasOpen, gmLeft })
      }
      offLink = [
        transport.onStatus((status) => {
          if (status === 'open') {
            gmLeft = false
            sayHello()
          }
          publish()
        }),
        transport.onGmLeft(() => {
          gmLeft = true
          publish()
        }),
        // the GM is back (its heartbeat arrives): ask for the picture again
        transport.subscribe((raw) => {
          const msg = parseMessage(raw)
          if (gmLeft && msg && msg.t === 'presence' && msg.peer.role === 'gm') {
            gmLeft = false
            sayHello()
            publish()
          }
        }),
      ]
      void Promise.resolve().then(publish)
    } else {
      sayHello()
    }
    const beat = window.setInterval(() => {
      out.presence(viewRef.current, sceneRef.current)
      presence.getState().prune(Date.now())
    }, PLAYER_HEARTBEAT_MS)
    const ask = window.setInterval(() => {
      if (sceneRef.current === null) {
        out.hello(viewRef.current)
        out.requestState()
      }
    }, REQUEST_STATE_MS)
    const onUnload = () => out.bye()
    window.addEventListener('pagehide', onUnload)

    return () => {
      window.removeEventListener('pagehide', onUnload)
      window.clearInterval(beat)
      window.clearInterval(ask)
      off()
      offLink.forEach((f) => f())
      out.bye()
      transport.close()
      senderRef.current = null
      presence.getState().reset()
    }
    // makeTransport is a stable module function / test double
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peer])

  // view / scene changes are announced at once (not only with the heartbeat)
  const sceneId = state?.sceneId ?? null
  useEffect(() => {
    senderRef.current?.presence(view, sceneId)
    usePresenceStore.getState().apply({ t: 'presence', peer, view, sceneId }, Date.now())
  }, [view, sceneId, peer])

  const getSender = useCallback(() => senderRef.current, [])
  return { state, frozen, unavailable, peer, getSender, link }
}
