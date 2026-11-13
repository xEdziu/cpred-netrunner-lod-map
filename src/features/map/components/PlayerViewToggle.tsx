import { ScanEye } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useEditorStore } from '../editorStore'

/** GM preview „Widok graczy”: darkens what no player token sees (the real player view comes later). */
export function PlayerViewToggle() {
  const on = useEditorStore((s) => s.playerView)
  return (
    <div className="absolute bottom-3 left-3" data-map-ui>
      <Button
        variant={on ? 'default' : 'secondary'}
        className="h-9 px-2.5 pointer-coarse:h-11 pointer-coarse:min-w-11"
        aria-pressed={on}
        aria-label="Widok graczy"
        title="Widok graczy: podgląd tego, co widzą żetony graczy"
        onClick={() => useEditorStore.getState().setPlayerView(!on)}
      >
        <ScanEye data-icon="inline-start" />
        <span className="max-sm:sr-only">Widok graczy</span>
      </Button>
    </div>
  )
}
