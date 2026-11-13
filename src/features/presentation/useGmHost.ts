import { useEffect } from 'react'
import { useProjectStore } from '@/store/projectStore'
import { useViewStore } from '@/store/viewStore'
import { getGmHost, presentedSceneId, startGmHost } from './gmHost'
import { usePresentationStore } from './presentationStore'
import { loadRelayRoom } from './relayRoom'
import { fetchRelayInfo, useRelayStore } from './relayStore'
import { createRelayTransport, relayWsUrl, type RelayTransport } from './relayTransport'
import { combineTransports, createBroadcastTransport, type Transport } from './transport'

const INFO_RETRY_MS = 8000
const INFO_REFRESH_MS = 30_000

/** Asks the relay server about itself once the panel was opened; retries while it is not there. */
function useRelayInfo(): void {
  const requested = useRelayStore((s) => s.requested)
  useEffect(() => {
    if (!requested) return
    let cancelled = false
    let timer: number | undefined
    const poll = async () => {
      const info = await fetchRelayInfo()
      if (cancelled) return
      useRelayStore.getState().setInfo(info)
      timer = window.setTimeout(() => void poll(), info ? INFO_REFRESH_MS : INFO_RETRY_MS)
    }
    void poll()
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [requested])
}

/**
 * Runs the GM side of the presentation while the app is open (publisher + presence heartbeat):
 * always over the local BroadcastChannel, and over the relay too once the panel was opened and
 * the relay server answers.
 */
export function useGmHost(): void {
  useRelayInfo()
  const projectId = useProjectStore((s) => s.project?.id ?? null)
  const relayUsable = useRelayStore((s) => s.requested && s.infoState === 'ok')
  const rotation = useRelayStore((s) => s.rotation)

  useEffect(() => {
    // opening the panel is the moment the network link is wanted
    const open = () => usePresentationStore.getState().panelOpen && useRelayStore.getState().request()
    open()
    return usePresentationStore.subscribe(open)
  }, [])

  useEffect(() => {
    const local = createBroadcastTransport()
    let relay: RelayTransport | null = null
    let offStatus: (() => void) | undefined
    if (relayUsable && projectId) {
      const { room, gmKey } = loadRelayRoom(projectId)
      relay = createRelayTransport({ url: relayWsUrl(), room, role: 'gm', gmKey })
      useRelayStore.getState().setStatus(relay.getStatus())
      offStatus = relay.onStatus((status) => useRelayStore.getState().setStatus(status))
    }
    const parts = [local, relay].filter((t): t is Transport => t !== null)
    const transport = parts.length > 1 ? combineTransports(...parts) : (parts[0] ?? null)
    const stop = startGmHost(transport)
    // the GM switching between Mapa and Sieć is told to the players at once
    const unsubscribe = useViewStore.subscribe((s, prev) => {
      if (s.view === prev.view) return
      getGmHost()?.sender.presence(s.view === 'siec' ? 'net' : 'map', presentedSceneId())
    })
    return () => {
      unsubscribe()
      offStatus?.()
      stop()
      useRelayStore.getState().setStatus(null)
    }
  }, [relayUsable, projectId, rotation])
}
