import { Pentagon, Square, Trash2, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useProjectStore } from '@/store/projectStore'
import { useEditorStore } from '../map/editorStore'
import type { AreaMode } from '../map/areas'
import { clearFogRegions } from './fogActions'

const MODES: readonly { mode: Extract<AreaMode, 'rect' | 'polygon'>; label: string; Icon: LucideIcon }[] = [
  { mode: 'rect', label: 'Prostokąt', Icon: Square },
  { mode: 'polygon', label: 'Wielokąt', Icon: Pentagon },
]

/** Options of the „Odsłoń / Zasłoń obszar” tools: shape of the drawn area and a reset. */
export function FogFlyoutBody({ onDone }: { onDone: () => void }) {
  const mode = useEditorStore((s) => s.areaMode)
  const count = useProjectStore((s) => {
    const scene = s.project?.scenes.find((x) => x.id === s.project?.activeSceneId)
    return scene ? scene.reveal.fog.reveals.length + scene.reveal.fog.hides.length : 0
  })
  const effective = mode === 'polygon' ? 'polygon' : 'rect'
  return (
    <div className="flex flex-col gap-2" data-testid="fog-flyout">
      <p className="px-1 font-heading text-sm tracking-wide text-muted-foreground uppercase">Kształt</p>
      <div role="group" aria-label="Kształt obszaru mgły" className="grid grid-cols-2 gap-1">
        {MODES.map(({ mode: m, label, Icon }) => (
          <button
            key={m}
            type="button"
            aria-pressed={effective === m}
            onClick={() => {
              useEditorStore.getState().setAreaMode(m)
              onDone()
            }}
            className={cn(
              'flex min-h-14 flex-col items-center justify-center gap-1 border border-transparent text-xs outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-16',
              effective === m && 'border-primary bg-accent text-accent-foreground',
            )}
          >
            <Icon className="size-5" />
            {label}
          </button>
        ))}
      </div>
      <Button
        variant="outline"
        className="h-10 justify-start gap-2 pointer-coarse:h-11"
        disabled={count === 0}
        onClick={() => {
          clearFogRegions()
          onDone()
        }}
      >
        <Trash2 data-icon="inline-start" />
        Wyczyść odsłonięcia i zasłonięcia
      </Button>
    </div>
  )
}
