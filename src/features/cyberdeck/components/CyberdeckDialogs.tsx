import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import type { LibraryCard } from '@/model'
import type { RestorePlan } from '../cardLogic'

const titleClass = 'font-heading text-xl tracking-wide uppercase'
const btn = 'h-8 pointer-coarse:h-11'

export function ImageLightbox({ card, onClose }: { card: LibraryCard | null; onClose: () => void }) {
  return (
    <Dialog open={card !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[92dvh] flex-col sm:max-w-3xl">
        <DialogTitle className={titleClass}>{card?.name}</DialogTitle>
        <DialogDescription className="sr-only">Powiększony skan karty</DialogDescription>
        {card?.image && (
          <img
            src={card.image.dataUrl}
            alt={`Skan karty ${card.name}`}
            className="mx-auto min-h-0 max-h-[75dvh] max-w-full flex-1 object-contain"
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

export function DeleteCardDialog({
  card,
  onCancel,
  onConfirm,
}: {
  card: LibraryCard | null
  onCancel: () => void
  onConfirm: (card: LibraryCard) => void
}) {
  return (
    <AlertDialog open={card !== null} onOpenChange={(o) => !o && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className={titleClass}>Usunąć kartę?</AlertDialogTitle>
          <AlertDialogDescription>
            {card?.source === 'book'
              ? `Karta „${card?.name}” pochodzi z podręcznika. Możesz ją później przywrócić poleceniem „Przywróć karty z podręcznika”.`
              : `Karta „${card?.name}” zostanie usunięta z biblioteki. Tej operacji nie można cofnąć.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className={btn}>Anuluj</AlertDialogCancel>
          <AlertDialogAction className={btn} onClick={() => card && onConfirm(card)}>
            Usuń
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export function RestoreBookDialog({
  plan,
  onCancel,
  onConfirm,
}: {
  plan: RestorePlan | null
  onCancel: () => void
  onConfirm: () => void
}) {
  return (
    <AlertDialog open={plan !== null} onOpenChange={(o) => !o && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className={titleClass}>Przywrócić karty z podręcznika?</AlertDialogTitle>
          <AlertDialogDescription>
            Brakujące karty zostaną dodane ({plan?.missing.length ?? 0}), a zmienione przez Ciebie karty z podręcznika
            wrócą do wartości z książki ({plan?.edited.length ?? 0}; skany i ukrycie zostają). Twoje własne karty nie
            zostaną ruszone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {plan && plan.edited.length > 0 && (
          <p className="text-sm">Nadpisane: {plan.edited.map((c) => c.name).join(', ')}.</p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel className={btn}>Anuluj</AlertDialogCancel>
          <AlertDialogAction className={btn} onClick={onConfirm}>
            Przywróć
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
