import { useRef } from 'react'
import { EyeOff, MoreVertical } from 'lucide-react'
import type { CardType, LibraryCard } from '@/model'
import { cn } from '@/lib/utils'
import { STAT_LABELS, STAT_NAMES, TYPE_LABELS, statKeysFor } from '../cardLogic'

/** Header colours: Black ICE / demons use the `ice` fill, programs the primary red, the rest neutral. */
const HEADER_CLASS: Record<CardType, string> = {
  blackIce: 'bg-ice text-ice-foreground',
  demon: 'bg-ice text-ice-foreground',
  program: 'bg-primary text-primary-foreground',
  floor: 'bg-secondary text-secondary-foreground border-b',
  custom: 'bg-secondary text-secondary-foreground border-b',
}

interface CardTileProps {
  card: LibraryCard
  onOpenMenu: (card: LibraryCard, at: { x: number; y: number }) => void
  onOpenImage: (card: LibraryCard) => void
}

export function CardTile({ card, onOpenMenu, onOpenImage }: CardTileProps) {
  const menuButton = useRef<HTMLButtonElement>(null)
  const statKeys = statKeysFor(card.type)

  const openFromButton = () => {
    const rect = menuButton.current?.getBoundingClientRect()
    if (rect) onOpenMenu(card, { x: rect.right - 8, y: rect.bottom })
  }

  return (
    <article
      data-card-id={card.id}
      aria-label={card.name}
      className={cn('cut-corners bg-frame p-px', card.hidden && 'opacity-60')}
    >
      <div className="cut-corners flex h-full flex-col bg-card text-card-foreground">
        <header className={cn('flex items-center gap-2 py-1 pr-1 pl-3', HEADER_CLASS[card.type])}>
          <h3 className="min-w-0 flex-1 truncate font-heading text-lg leading-tight font-semibold tracking-wide uppercase">
            {card.name}
          </h3>
          <button
            ref={menuButton}
            type="button"
            aria-label={`Akcje karty ${card.name}`}
            aria-haspopup="menu"
            onClick={openFromButton}
            className="flex size-8 shrink-0 items-center justify-center outline-none hover:bg-black/10 focus-visible:ring-2 focus-visible:ring-current pointer-coarse:size-11"
          >
            <MoreVertical className="size-4" aria-hidden="true" />
          </button>
        </header>

        <div className="flex items-center justify-between gap-2 px-3 pt-2 text-sm text-muted-foreground">
          <span className="min-w-0 truncate">{card.subtype || TYPE_LABELS[card.type]}</span>
          {card.subtype && <span className="shrink-0 text-xs uppercase">{TYPE_LABELS[card.type]}</span>}
        </div>

        {card.image && (
          <button
            type="button"
            onClick={() => onOpenImage(card)}
            aria-label={`Powiększ skan karty ${card.name}`}
            className="mx-3 mt-2 block h-36 overflow-hidden border bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <img src={card.image.dataUrl} alt="" className="size-full object-cover object-top" loading="lazy" />
          </button>
        )}

        {statKeys.length > 0 && (
          <dl className="mx-3 mt-2 grid auto-cols-fr grid-flow-col border text-center">
            {statKeys.map((key) => (
              <div key={key} className="border-l px-1 py-1 first:border-l-0" title={STAT_NAMES[key]}>
                <dt className="text-[0.7rem] leading-none font-semibold tracking-wide text-muted-foreground">
                  {STAT_LABELS[key]}
                </dt>
                <dd className="mt-1 font-heading text-lg leading-none">{card.stats[key] ?? '–'}</dd>
              </div>
            ))}
          </dl>
        )}

        <p className="flex-1 px-3 pt-2 text-sm whitespace-pre-line">
          {card.effect || <span className="text-muted-foreground">Brak opisu efektu.</span>}
        </p>

        <footer className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
          <span className="min-w-0 truncate font-medium">{card.price ? `Cena: ${card.price}` : ''}</span>
          <span className="flex shrink-0 items-center gap-1.5">
            {card.hidden && (
              <span className="inline-flex items-center gap-1 border px-1.5 py-0.5 text-muted-foreground">
                <EyeOff className="size-3" aria-hidden="true" />
                ukryta
              </span>
            )}
            <span className="border px-1.5 py-0.5 text-muted-foreground uppercase">
              {card.source === 'book' ? 'podręcznik' : 'własna'}
            </span>
          </span>
        </footer>
      </div>
    </article>
  )
}
