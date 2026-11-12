import type { ResolvedArchetype } from '@/model'
import { cn } from '@/lib/utils'
import { ArchetypePreview } from './ArchetypePreview'

interface ArchetypeListProps {
  archetypes: readonly ResolvedArchetype[]
  value: string
  onPick: (id: string) => void
  className?: string
}

/** Grid of archetypes with their silhouette: shape and glyph tell them apart without colour. */
export function ArchetypeList({ archetypes, value, onPick, className }: ArchetypeListProps) {
  return (
    <div role="listbox" aria-label="Archetypy" className={cn('grid grid-cols-3 gap-1', className)}>
      {archetypes.map((a) => {
        const selected = a.id === value
        return (
          <button
            key={a.id}
            type="button"
            role="option"
            aria-selected={selected}
            title={a.name}
            onClick={() => onPick(a.id)}
            className={cn(
              'flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 border border-transparent p-1.5 text-xs outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-20',
              selected && 'border-primary bg-accent text-accent-foreground',
            )}
          >
            <ArchetypePreview shape={a.shape} icon={a.icon} color={a.color} size={36} />
            <span className="w-full truncate text-center leading-tight">{a.name}</span>
          </button>
        )
      })}
    </div>
  )
}
