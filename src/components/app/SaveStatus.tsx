import { AlertTriangle, Check, Loader2 } from 'lucide-react'
import type { SaveState } from '@/store/projectStore'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from 'cn'

export const SAVE_ERROR_HINT =
  'Zmiany nie zostały zapisane w przeglądarce. Wyeksportuj projekt do pliku.'

export function SaveStatus({ state, className }: { state: SaveState; className?: string }) {
  const base = 'inline-flex items-center gap-1.5 px-2 py-1 text-sm'
  if (state === 'error') {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            role="status"
            tabIndex={0}
            aria-label={`Błąd zapisu. ${SAVE_ERROR_HINT}`}
            className={cn(
              base,
              'bg-destructive font-medium text-white outline-none focus-visible:ring-2 focus-visible:ring-primary-foreground',
              className,
            )}
          >
            <AlertTriangle className="size-4" aria-hidden />
            Błąd zapisu
          </span>
        </TooltipTrigger>
        <TooltipContent className="max-w-64">{SAVE_ERROR_HINT}</TooltipContent>
      </Tooltip>
    )
  }
  return (
    <span role="status" className={cn(base, className)}>
      {state === 'saving' ? (
        <>
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Zapisywanie…
        </>
      ) : (
        <>
          <Check className="size-4" aria-hidden />
          Zapisano
        </>
      )}
    </span>
  )
}
