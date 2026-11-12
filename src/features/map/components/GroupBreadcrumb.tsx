import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { TacticalMap } from '@/model'
import { useEditorStore } from '../editorStore'
import { groupScopeLabel } from '../groupLabel'

/** Chip over the canvas while the editor is inside a group; the ✕ leaves one level. */
export function GroupBreadcrumb({ map }: { map: TacticalMap }) {
  const scope = useEditorStore((s) => s.groupScope)
  const exitGroup = useEditorStore((s) => s.exitGroup)
  if (scope.length === 0) return null
  const label = groupScopeLabel(map, scope)
  return (
    <div
      className="absolute top-3 left-1/2 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center border border-border bg-card text-card-foreground"
      data-map-ui
      data-testid="group-breadcrumb"
    >
      <span className="truncate px-3 text-sm font-medium" title={label}>
        {label}
      </span>
      <Button
        variant="ghost"
        className="size-9 shrink-0 pointer-coarse:size-11"
        aria-label="Wyjdź z grupy"
        title="Wyjdź z grupy (Esc)"
        onClick={exitGroup}
      >
        <X />
      </Button>
    </div>
  )
}
