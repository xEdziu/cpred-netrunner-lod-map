import { useEffect } from 'react'
import { useViewStore } from '@/store/viewStore'
import { getGmHost, presentedSceneId, startGmHost } from './gmHost'

/** Runs the GM side of the presentation while the app is open (publisher + presence heartbeat). */
export function useGmHost(): void {
  useEffect(() => {
    const stop = startGmHost()
    // the GM switching between Mapa and Sieć is told to the players at once
    const unsubscribe = useViewStore.subscribe((s, prev) => {
      if (s.view === prev.view) return
      getGmHost()?.sender.presence(s.view === 'siec' ? 'net' : 'map', presentedSceneId())
    })
    return () => {
      unsubscribe()
      stop()
    }
  }, [])
}
