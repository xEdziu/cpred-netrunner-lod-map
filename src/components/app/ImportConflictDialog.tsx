import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import type { ConflictResolution } from '@/lib/importMerge'

const btn = 'h-8 pointer-coarse:h-11'

const WORDING = {
  cards: { title: 'Karty już istnieją', count: 'kart', rest: 'pozostałe karty' },
  objects: { title: 'Obiekty już istnieją', count: 'obiektów', rest: 'pozostałe obiekty' },
} as const

/** Asked once for all items of an imported file that clash with stored ones. */
export function ImportConflictDialog({
  conflicts,
  noun = 'cards',
  onResolve,
  onCancel,
}: {
  conflicts: readonly { name: string }[] | null
  noun?: keyof typeof WORDING
  onResolve: (resolution: ConflictResolution) => void
  onCancel: () => void
}) {
  const names = conflicts?.map((c) => c.name) ?? []
  const w = WORDING[noun]
  return (
    <AlertDialog open={conflicts !== null} onOpenChange={(o) => !o && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="font-heading text-xl tracking-wide uppercase">{w.title}</AlertDialogTitle>
          <AlertDialogDescription>
            {names.length} {w.count} z pliku ma ten sam identyfikator co te w bibliotece, ale inną zawartość:{' '}
            {names.slice(0, 8).join(', ')}
            {names.length > 8 ? '…' : ''}. Wybór dotyczy ich wszystkich; {w.rest} z pliku zostaną dodane.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex-wrap">
          <AlertDialogCancel className={btn}>Anuluj import</AlertDialogCancel>
          <Button variant="outline" className={btn} onClick={() => onResolve('skip')}>
            Pomiń
          </Button>
          <Button variant="outline" className={btn} onClick={() => onResolve('copy')}>
            Zachowaj obie (kopia)
          </Button>
          <Button className={btn} onClick={() => onResolve('replace')}>
            Zastąp
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
