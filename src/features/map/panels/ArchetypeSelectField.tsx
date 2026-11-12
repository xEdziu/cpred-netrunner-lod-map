import { useId, useState } from 'react'
import { ChevronDown, Settings2 } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useEditorStore } from '../editorStore'
import { ArchetypeList } from '../components/ArchetypePicker'
import { usePickableArchetypes } from '../useArchetypes'
import { ArchetypePreview } from '../components/ArchetypePreview'
import { Button } from '@/components/ui/button'

interface ArchetypeSelectFieldProps {
  value: string
  onChange: (id: string) => void
  /** Label of the token, used for the "initials" glyph preview. */
  label: string
}

/** Archetype select whose options show the silhouette (a native select cannot). */
export function ArchetypeSelectField({ value, onChange, label }: ArchetypeSelectFieldProps) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const archetypes = usePickableArchetypes(value)
  const current = archetypes.find((a) => a.id === value)
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
        Archetyp
      </label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            id={id}
            type="button"
            aria-haspopup="listbox"
            className="flex h-9 w-full items-center gap-2 border border-input bg-background px-2 text-left text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-11 md:text-sm"
          >
            {current && (
              <ArchetypePreview shape={current.shape} icon={current.icon} color={current.color} size={24} initials={label.slice(0, 2).toUpperCase() || 'AB'} />
            )}
            <span className="min-w-0 flex-1 truncate">{current?.name ?? value}</span>
            <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-72" align="start">
          <div className="flex flex-col gap-2">
            <ArchetypeList
              archetypes={archetypes}
              value={value}
              onPick={(next) => {
                setOpen(false)
                if (next !== value) onChange(next)
              }}
            />
            <Button
              variant="outline"
              className="h-9 pointer-coarse:h-11"
              onClick={() => {
                setOpen(false)
                useEditorStore.getState().setArchetypeDialogOpen(true)
              }}
            >
              <Settings2 />
              Zarządzaj archetypami…
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}
