import { Info, TriangleAlert } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { NetHint } from '../netHints'
import { useNetEditorStore } from '../netEditorStore'

/** „Uwagi”: advice from the rulebook; a click selects the floor it is about. */
export function HintsPanel({ hints }: { hints: readonly NetHint[] }) {
  const selectedFloorId = useNetEditorStore((s) => s.selectedFloorId)
  const selectFloor = useNetEditorStore((s) => s.selectFloor)
  if (hints.length === 0) {
    return <p className="px-3 py-6 text-sm text-muted-foreground">Brak uwag. Architektura zgadza się z zaleceniami.</p>
  }
  return (
    <ul className="flex flex-col" aria-label="Uwagi do architektury" data-testid="hints-list">
      {hints.map((hint) => {
        const Icon = hint.severity === 'warning' ? TriangleAlert : Info
        const content = (
          <>
            <Icon
              className={cn('mt-0.5 size-4 shrink-0', hint.severity === 'warning' ? 'text-primary' : 'text-muted-foreground')}
              aria-label={hint.severity === 'warning' ? 'Ostrzeżenie' : 'Informacja'}
            />
            <span className="text-sm">{hint.message}</span>
          </>
        )
        return (
          <li key={hint.id} className="border-b border-border" data-severity={hint.severity}>
            {hint.floorId === null ? (
              <div className="flex gap-2 px-3 py-2">{content}</div>
            ) : (
              <button
                type="button"
                onClick={() => selectFloor(hint.floorId)}
                aria-current={selectedFloorId === hint.floorId ? 'true' : undefined}
                className={cn(
                  'flex w-full gap-2 px-3 py-2 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset pointer-coarse:min-h-11',
                  selectedFloorId === hint.floorId && 'bg-accent',
                )}
              >
                {content}
              </button>
            )}
          </li>
        )
      })}
    </ul>
  )
}
