import { useState } from 'react'
import { Search } from 'lucide-react'
import type { ResolvedArchetype } from '@/model'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { ARCHETYPE_SEARCH_THRESHOLD, groupArchetypes } from '../archetypeEdit'
import { ArchetypePreview } from './ArchetypePreview'

interface ArchetypeListProps {
  archetypes: readonly ResolvedArchetype[]
  value: string
  onPick: (id: string) => void
  className?: string
}

/**
 * Archetypes grouped as Gracze / Własne / Wbudowane (silhouette + glyph tell them apart without
 * colour); a search box appears when there are many.
 */
export function ArchetypeList({ archetypes, value, onPick, className }: ArchetypeListProps) {
  const [query, setQuery] = useState('')
  const searchable = archetypes.length > ARCHETYPE_SEARCH_THRESHOLD
  const groups = groupArchetypes(archetypes, searchable ? query : '')
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      {searchable && (
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            aria-label="Szukaj archetypu"
            placeholder="Szukaj archetypu…"
            className="pl-8 pointer-coarse:h-11"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      )}
      <div role="listbox" aria-label="Archetypy" className="flex max-h-[60dvh] flex-col gap-2 overflow-y-auto">
        {groups.length === 0 && <p className="px-1 py-2 text-sm text-muted-foreground">Brak pasujących archetypów.</p>}
        {groups.map((g) => (
          <div key={g.key} role="group" aria-label={g.label} className="flex flex-col gap-1">
            <p className="px-1 font-heading text-xs tracking-wide text-muted-foreground uppercase">{g.label}</p>
            <div className="grid grid-cols-3 gap-1">
              {g.items.map((a) => {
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
          </div>
        ))}
      </div>
    </div>
  )
}
