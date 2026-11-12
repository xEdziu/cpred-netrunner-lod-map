import { useRef, useState } from 'react'
import { Pencil } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { cn } from 'cn'

export const MAX_NAME_LENGTH = 80

interface ProjectNameFieldProps {
  name: string
  onCommit: (name: string) => void
  /** `header` = on the red bar, `panel` = on a regular surface (mobile sheet). */
  tone?: 'header' | 'panel'
  className?: string
}

/** Click or Enter to rename in place; Esc cancels; blank is not accepted. */
export function ProjectNameField({ name, onCommit, tone = 'header', className }: ProjectNameFieldProps) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(name)
  const cancelled = useRef(false)
  const blank = draft.trim() === ''

  const start = (): void => {
    cancelled.current = false
    setDraft(name)
    setEditing(true)
  }

  const commit = (): boolean => {
    const next = draft.trim()
    if (next === '') return false
    if (next !== name) onCommit(next)
    setEditing(false)
    return true
  }

  const header = tone === 'header'

  if (!editing) {
    return (
      <button
        type="button"
        onClick={start}
        aria-label={`Nazwa projektu: ${name}. Zmień nazwę`}
        title="Zmień nazwę projektu"
        className={cn(
          'flex h-8 pointer-coarse:h-11 min-w-0 items-center gap-2 px-2 text-left font-heading text-base tracking-wide uppercase outline-none focus-visible:ring-2 md:h-8',
          header
            ? 'hover:bg-black/20 focus-visible:ring-primary-foreground/70'
            : 'border border-border hover:bg-muted focus-visible:ring-ring',
          className,
        )}
      >
        <span className="truncate">{name}</span>
        <Pencil className="size-3.5 shrink-0 opacity-75" aria-hidden />
      </button>
    )
  }

  return (
    <Input
      autoFocus
      aria-label="Nazwa projektu"
      aria-invalid={blank}
      maxLength={MAX_NAME_LENGTH}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          commit()
        } else if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          cancelled.current = true
          setEditing(false)
        }
      }}
      onBlur={() => {
        if (cancelled.current) return
        if (!commit()) setEditing(false)
      }}
      className={cn(
        'h-8 pointer-coarse:h-11 font-heading text-base tracking-wide uppercase md:text-base',
        header &&
          'border-primary-foreground/70 bg-black/20 text-primary-foreground focus-visible:border-primary-foreground focus-visible:ring-primary-foreground/50 dark:bg-black/20',
        className,
      )}
    />
  )
}
