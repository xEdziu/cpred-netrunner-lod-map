import { useProjectStore } from '@/store/projectStore'
import { useViewStore } from '@/store/viewStore'
import { GM_COLOR, GM_NAME, GM_PEER_ID, parseMessage, type Peer, type PresenceView } from './messages'
import { PresenceSender } from './presenceSender'
import { playersOf, usePresenceStore } from './presenceStore'
import { usePresentationStore } from './presentationStore'
import { Publisher } from './publisher'
import { createBroadcastTransport, type Transport } from './transport'

export const HEARTBEAT_MS = 3000

export const GM_PEER: Peer = { id: GM_PEER_ID, name: GM_NAME, color: GM_COLOR, role: 'gm' }

export interface GmHost {
  sender: PresenceSender
  publisher: Publisher
  sceneId: () => string | null
}

let current: GmHost | null = null

/** The running GM host (null while the transport is unavailable or the host is stopped). */
export const getGmHost = (): GmHost | null => current

/** Scene the players are shown: the GM's choice if it still exists, else the active scene. */
export function presentedSceneId(): string | null {
  const project = useProjectStore.getState().project
  if (!project) return null
  const chosen = usePresentationStore.getState().presentedSceneId
  if (chosen && project.scenes.some((s) => s.id === chosen)) return chosen
  return project.activeSceneId
}

const gmView = (): PresenceView => (useViewStore.getState().view === 'siec' ? 'net' : 'map')

/**
 * Starts the GM side: publisher (project -> filtered state), presence heartbeat and the handling of
 * player messages. Returns the stop function.
 */
export function startGmHost(transport: Transport | null = createBroadcastTransport()): () => void {
  if (!transport) return () => undefined
  const presence = usePresenceStore
  const sender = new PresenceSender(transport, GM_PEER)
  const publisher = new Publisher({
    transport,
    getProject: () => useProjectStore.getState().project,
    getSceneId: presentedSceneId,
    isFrozen: () => usePresentationStore.getState().frozen,
    hasPlayers: () => playersOf(presence.getState().peers).length > 0,
  })
  const host: GmHost = { sender, publisher, sceneId: presentedSceneId }
  current = host

  // relay client id -> peer id, so a vanished relay client takes its presence with it
  const peerOfClient = new Map<string, string>()
  const unsubscribeTransport = transport.subscribe((raw, meta) => {
    const msg = parseMessage(raw)
    if (!msg) return
    // players only: another GM window is not a participant of this one
    if ((msg.t === 'hello' || msg.t === 'presence') && msg.peer.role !== 'player') return
    if (msg.t === 'state' || msg.t === 'freeze') return
    if (meta?.from && (msg.t === 'hello' || msg.t === 'presence')) peerOfClient.set(meta.from, msg.peer.id)
    presence.getState().apply(msg, Date.now())
    if (msg.t === 'hello' || msg.t === 'requestState') {
      publisher.handle(msg, meta?.from)
      sender.presence(gmView(), presentedSceneId())
    }
  })

  const unsubscribePeerLeft = transport.onPeerLeft?.((clientId) => {
    const peerId = peerOfClient.get(clientId)
    peerOfClient.delete(clientId)
    if (peerId) presence.getState().apply({ t: 'bye', peerId }, Date.now())
  })

  const unsubscribeProject = useProjectStore.subscribe((s, prev) => {
    if (s.project !== prev.project) publisher.notify()
  })
  const unsubscribePresentation = usePresentationStore.subscribe((s, prev) => {
    if (s.frozen !== prev.frozen) publisher.setFrozen(s.frozen)
    else if (s.presentedSceneId !== prev.presentedSceneId) publisher.notify()
  })
  // a new player appeared while something is waiting to be published
  const unsubscribePresence = presence.subscribe((s, prev) => {
    if (playersOf(s.peers).length !== playersOf(prev.peers).length) publisher.notify()
  })

  const beat = window.setInterval(() => {
    presence.getState().prune(Date.now())
    sender.presence(gmView(), presentedSceneId())
  }, HEARTBEAT_MS)
  sender.presence(gmView(), presentedSceneId())

  return () => {
    if (current === host) current = null
    window.clearInterval(beat)
    unsubscribeTransport()
    unsubscribePeerLeft?.()
    unsubscribeProject()
    unsubscribePresentation()
    unsubscribePresence()
    sender.bye()
    publisher.dispose()
    presence.getState().reset()
    transport.close()
  }
}
