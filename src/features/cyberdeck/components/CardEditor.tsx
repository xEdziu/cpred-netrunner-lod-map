import { useId, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { cn } from '@/lib/utils'
import { CARD_TYPES } from '@/model'
import type { CardType, LibraryCard } from '@/model'
import {
  EFFECT_MAX,
  NAME_MAX,
  PRICE_MAX,
  STAT_LABELS,
  STAT_NAMES,
  SUBTYPE_MAX,
  SUBTYPE_SUGGESTIONS,
  TYPE_LABELS,
  cardFromDraft,
  draftFromCard,
  emptyDraft,
  statKeysFor,
  type CardDraft,
  type DraftErrors,
  type StatKey,
} from '../cardLogic'
import { CardImageField } from './CardImageField'

interface CardEditorProps {
  /** `undefined` = closed; `null` = new card; a card = edit it. */
  target: LibraryCard | null | undefined
  onClose: () => void
  onSave: (card: LibraryCard) => Promise<boolean>
}

const textareaClass =
  'min-h-24 w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm dark:bg-input/30'

const inputTouch = 'pointer-coarse:h-11'

function Field({
  label,
  htmlFor,
  error,
  hint,
  className,
  children,
}: {
  label: string
  htmlFor?: string
  error?: string
  hint?: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && (
        <p role="alert" className="border-l-2 border-destructive pl-2 text-sm font-medium">
          {error}
        </p>
      )}
    </div>
  )
}

/** Editor of a library card: dialog on desktop, bottom sheet on phones. */
export function CardEditor({ target, onClose, onSave }: CardEditorProps) {
  const wide = useMediaQuery('(min-width: 640px)')
  const open = target !== undefined
  const title = target ? 'Edytuj kartę' : 'Nowa karta'
  const description = 'Zmiany zapisują się w tej przeglądarce i nie wpływają na projekty.'
  const form = open ? <EditorForm key={target?.id ?? 'new'} base={target ?? null} onClose={onClose} onSave={onSave} /> : null

  if (wide) {
    return (
      <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-xl tracking-wide uppercase">{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {form}
        </DialogContent>
      </Dialog>
    )
  }
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" className="max-h-[92dvh] gap-0 p-4">
        <SheetHeader className="pr-10">
          <SheetTitle className="font-heading text-xl tracking-wide uppercase">{title}</SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>
        <div className="mt-3 flex min-h-0 flex-1 flex-col">{form}</div>
      </SheetContent>
    </Sheet>
  )
}

function EditorForm({
  base,
  onClose,
  onSave,
}: {
  base: LibraryCard | null
  onClose: () => void
  onSave: (card: LibraryCard) => Promise<boolean>
}) {
  const uid = useId()
  const [draft, setDraft] = useState<CardDraft>(() => (base ? draftFromCard(base) : emptyDraft()))
  const [errors, setErrors] = useState<DraftErrors>({})
  const [saving, setSaving] = useState(false)
  const statKeys = statKeysFor(draft.type)
  const listId = `${uid}-subtypes`
  const id = (name: string) => `${uid}-${name}`

  const patch = (changes: Partial<CardDraft>) => {
    setDraft((d) => ({ ...d, ...changes }))
  }

  const submit = async () => {
    const result = cardFromDraft(draft, base, new Date().toISOString())
    if (!result.ok) {
      setErrors(result.errors)
      return
    }
    setErrors({})
    setSaving(true)
    const saved = await onSave(result.card)
    setSaving(false)
    if (saved) onClose()
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
      className="flex min-h-0 flex-1 flex-col gap-3"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1">
        <div className="flex flex-col gap-1">
          <span id={id('type')} className="text-sm font-medium">
            Typ karty
          </span>
          <div role="radiogroup" aria-labelledby={id('type')} className="flex flex-wrap gap-1.5">
            {CARD_TYPES.map((type: CardType) => (
              <button
                key={type}
                type="button"
                role="radio"
                aria-checked={draft.type === type}
                onClick={() => patch({ type })}
                className={cn(
                  'h-8 border px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11',
                  draft.type === type
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'bg-background hover:bg-muted',
                )}
              >
                {TYPE_LABELS[type]}
              </button>
            ))}
          </div>
        </div>

        <Field label="Nazwa" htmlFor={id('name')} error={errors.name}>
          <Input
            id={id('name')}
            value={draft.name}
            maxLength={NAME_MAX + 20}
            aria-invalid={errors.name ? true : undefined}
            className={inputTouch}
            autoFocus
            onChange={(e) => patch({ name: e.target.value })}
          />
        </Field>

        <Field label="Podtyp" htmlFor={id('subtype')} error={errors.subtype} hint="Dowolny tekst; podpowiedzi zależą od typu.">
          <Input
            id={id('subtype')}
            value={draft.subtype}
            list={listId}
            maxLength={SUBTYPE_MAX + 20}
            aria-invalid={errors.subtype ? true : undefined}
            className={inputTouch}
            onChange={(e) => patch({ subtype: e.target.value })}
          />
          <datalist id={listId}>
            {SUBTYPE_SUGGESTIONS[draft.type].map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </Field>

        {statKeys.length > 0 && (
          <fieldset className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            <legend className="sr-only">Statystyki</legend>
            {statKeys.map((key: StatKey) => (
              <Field key={key} label={STAT_LABELS[key]} htmlFor={id(key)} error={errors[key]}>
                <Input
                  id={id(key)}
                  value={draft.stats[key]}
                  inputMode="numeric"
                  title={STAT_NAMES[key]}
                  aria-invalid={errors[key] ? true : undefined}
                  className={cn('text-center', inputTouch)}
                  onChange={(e) => patch({ stats: { ...draft.stats, [key]: e.target.value } })}
                />
              </Field>
            ))}
          </fieldset>
        )}

        <Field label="Efekt" htmlFor={id('effect')} error={errors.effect} hint={`${draft.effect.length}/${EFFECT_MAX}`}>
          <textarea
            id={id('effect')}
            value={draft.effect}
            aria-invalid={errors.effect ? true : undefined}
            className={textareaClass}
            onChange={(e) => patch({ effect: e.target.value })}
          />
        </Field>

        <Field label="Cena" htmlFor={id('price')} error={errors.price}>
          <Input
            id={id('price')}
            value={draft.price}
            maxLength={PRICE_MAX + 20}
            placeholder="np. 100 eb"
            aria-invalid={errors.price ? true : undefined}
            className={inputTouch}
            onChange={(e) => patch({ price: e.target.value })}
          />
        </Field>

        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium">Skan lub zdjęcie karty</span>
          <CardImageField value={draft.image} onChange={(image) => patch({ image })} />
        </div>
      </div>

      {Object.keys(errors).length > 0 && (
        <p role="alert" className="text-sm font-medium">
          Popraw zaznaczone pola, aby zapisać kartę.
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" className="h-8 pointer-coarse:h-11" onClick={onClose}>
          Anuluj
        </Button>
        <Button type="submit" className="h-8 pointer-coarse:h-11" disabled={saving}>
          {saving ? 'Zapisywanie…' : 'Zapisz kartę'}
        </Button>
      </div>
    </form>
  )
}
