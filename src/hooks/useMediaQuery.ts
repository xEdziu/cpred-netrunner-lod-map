import { useSyncExternalStore } from 'react'

/** Subscribes to a CSS media query; false where matchMedia is unavailable (jsdom). */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      const mql = window.matchMedia?.(query)
      mql?.addEventListener('change', notify)
      return () => mql?.removeEventListener('change', notify)
    },
    () => window.matchMedia?.(query).matches ?? false,
    () => false,
  )
}
