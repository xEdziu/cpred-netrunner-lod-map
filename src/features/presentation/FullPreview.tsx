import { PlayerViewToggle } from '../map/components/PlayerViewToggle'
import { PlayerMapView } from './PlayerMapView'
import { usePlayerPreview } from './preview'

/**
 * „Pełny podgląd”: the very PlayerMapView `/player` renders, fed with the very state the players
 * receive (same function), inside the editor. Read-only, no presence.
 */
export function FullPreview() {
  const state = usePlayerPreview(true)
  if (!state) return null
  return (
    <PlayerMapView state={state}>
      <PlayerViewToggle />
    </PlayerMapView>
  )
}
