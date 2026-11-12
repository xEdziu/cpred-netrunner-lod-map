import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

interface ImportErrorDialogProps {
  errors: string[] | null
  /** What stays untouched; defaults to the project wording. */
  description?: string
  onClose: () => void
}

export function ImportErrorDialog({ errors, description = 'Aktualny projekt pozostał bez zmian.', onClose }: ImportErrorDialogProps) {
  return (
    <Dialog open={errors !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[85dvh] flex-col sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl tracking-wide uppercase">
            Nie można zaimportować pliku
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <ul
          tabIndex={0}
          aria-label="Lista błędów"
          className="max-h-64 min-h-0 flex-1 space-y-1 overflow-auto border bg-muted p-3 font-mono text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {errors?.map((line, i) => (
            <li key={i} className="break-words">
              {line}
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button className="h-8 pointer-coarse:h-11" onClick={onClose}>
            Zamknij
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
