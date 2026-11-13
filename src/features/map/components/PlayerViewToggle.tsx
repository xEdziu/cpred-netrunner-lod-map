import { useMemo } from 'react'
import { Crosshair, ScanEye } from 'lucide-react'
import { flattenElements } from '@/model'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useProjectStore } from '@/store/projectStore'
import { usePresentationStore, type PreviewMode } from '../../presentation/presentationStore'
import { useEditorStore } from '../editorStore'

const OFF = 'off'
const ITEM = 'min-h-9 pointer-coarse:min-h-11'

/**
 * GM preview „Podgląd: widok gracza”: off / every player / one player token, as an overlay on this
 * map or as a full preview. What it shows is exactly what `/player` receives.
 */
export function PlayerViewToggle() {
  const on = useEditorStore((s) => s.playerView)
  const target = usePresentationStore((s) => s.previewTarget)
  const mode = usePresentationStore((s) => s.previewMode)
  const scene = useProjectStore((s) => s.project?.scenes.find((x) => x.id === s.project?.activeSceneId))
  const players = useMemo(
    () =>
      scene
        ? flattenElements(scene.map).flatMap(({ el }) =>
            el.type === 'token' && el.side === 'player' ? [{ id: el.id, label: el.label || 'Token' }] : [],
          )
        : [],
    [scene],
  )
  const laserOn = usePresentationStore((s) => s.laserOn)
  const value = on ? target : OFF
  const targetLabel = target === 'all' ? 'Wszyscy gracze' : (players.find((p) => p.id === target)?.label ?? 'Wszyscy gracze')

  const choose = (next: string) => {
    if (next === OFF) {
      useEditorStore.getState().setPlayerView(false)
      return
    }
    usePresentationStore.getState().setPreviewTarget(next)
    useEditorStore.getState().setPlayerView(true)
  }

  return (
    <div className="absolute bottom-3 left-3 flex gap-2" data-map-ui>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant={on ? 'default' : 'secondary'}
            className="h-9 px-2.5 pointer-coarse:h-11 pointer-coarse:min-w-11"
            aria-label="Podgląd: widok gracza"
            title="Podgląd: widok gracza (dokładnie to, co dostają gracze)"
          >
            <ScanEye data-icon="inline-start" />
            <span className="max-sm:sr-only">{on ? `Podgląd: ${targetLabel}` : 'Podgląd graczy'}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side="top" className="w-60">
          <DropdownMenuLabel>Podgląd: widok gracza</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={value} onValueChange={choose}>
            <DropdownMenuRadioItem className={ITEM} value={OFF}>Wyłączony</DropdownMenuRadioItem>
            <DropdownMenuRadioItem className={ITEM} value="all">Wszyscy gracze</DropdownMenuRadioItem>
            {players.map((p) => (
              <DropdownMenuRadioItem className={ITEM} key={p.id} value={p.id}>
                <span className="truncate">{p.label}</span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>Tryb</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={mode}
            onValueChange={(m) => usePresentationStore.getState().setPreviewMode(m as PreviewMode)}
          >
            <DropdownMenuRadioItem className={ITEM} value="overlay">Nakładka</DropdownMenuRadioItem>
            <DropdownMenuRadioItem className={ITEM} value="full">Pełny podgląd</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        variant={laserOn ? 'default' : 'secondary'}
        className="h-9 px-2.5 pointer-coarse:h-11 pointer-coarse:min-w-11"
        aria-pressed={laserOn}
        aria-label="Laser"
        title="Laser dla graczy: przytrzymaj Shift+L albo włącz i rysuj palcem"
        onClick={() => usePresentationStore.getState().setLaserOn(!laserOn)}
      >
        <Crosshair data-icon="inline-start" />
        <span className="max-sm:sr-only">Laser</span>
      </Button>
    </div>
  )
}
