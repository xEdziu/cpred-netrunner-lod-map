import { useMemo, useState } from 'react'
import { Eye, Plus, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import type { LibraryCard } from '@/model'
import { useCyberdeckStore } from '@/store/cyberdeckStore'
import { DEFAULT_FILTER, filterCards, TYPE_LABELS } from '../../cyberdeck/cardLogic'
import { useNetEditorStore } from '../netEditorStore'
import { CardStatsLine } from './CardStatsLine'
import { LIBRARY_CARD_MIME } from './FloorCard'

interface CardsPanelProps {
  /** Puts the card on the selected floor (the view reports the result with a toast). */
  onPlace: (card: LibraryCard) => void
  /** The cards can be placed: a floor is selected. */
  canPlace: boolean
}

/** „Karty”: the Black ICE and Demons of the Cyberdeck library, draggable onto floors. */
export function CardsPanel({ onPlace, canPlace }: CardsPanelProps) {
  const cards = useCyberdeckStore((s) => s.cards)
  const status = useCyberdeckStore((s) => s.status)
  const setLightbox = useNetEditorStore((s) => s.setLightbox)
  const [query, setQuery] = useState('')
  const visible = useMemo(
    () => filterCards(cards, { ...DEFAULT_FILTER, query }).filter((c) => c.type === 'blackIce' || c.type === 'demon'),
    [cards, query],
  )

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="cards-panel">
      <div className="shrink-0 border-b border-border p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            aria-label="Szukaj kart LOD"
            placeholder="Szukaj LOD-ów i demonów…"
            className="pl-8 pointer-coarse:h-11"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Przeciągnij kartę na piętro albo zaznacz piętro i wybierz „Dodaj na piętro”.
        </p>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto" aria-label="Karty LOD">
        {visible.length === 0 && (
          <li className="px-3 py-6 text-sm text-muted-foreground">
            {status === 'loading' ? 'Wczytywanie kart…' : 'Brak pasujących kart.'}
          </li>
        )}
        {visible.map((card) => (
          <li
            key={card.id}
            data-card-id={card.id}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData(LIBRARY_CARD_MIME, card.id)
              e.dataTransfer.effectAllowed = 'copy'
            }}
            className="flex cursor-grab flex-col gap-1 border-b border-border px-3 py-2 active:cursor-grabbing"
          >
            <div className="flex items-center gap-2">
              <span
                className="bg-ice px-1.5 text-[11px] leading-5 font-semibold tracking-wide text-ice-foreground uppercase"
                aria-hidden="true"
              >
                {TYPE_LABELS[card.type]}
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{card.name}</span>
              {card.price && <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{card.price}</span>}
            </div>
            {card.subtype && <p className="text-xs text-muted-foreground">{card.subtype}</p>}
            <CardStatsLine type={card.type} stats={card.stats} />
            <div className="mt-1 flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                className={cn('pointer-coarse:h-11')}
                disabled={!canPlace}
                aria-label={`Dodaj na piętro: ${card.name}`}
                onClick={() => onPlace(card)}
              >
                <Plus data-icon="inline-start" />
                Dodaj na piętro
              </Button>
              {card.image && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="pointer-coarse:h-11"
                  aria-label={`Pokaż kartę: ${card.name}`}
                  onClick={() => setLightbox({ title: card.name, src: card.image?.dataUrl ?? '' })}
                >
                  <Eye data-icon="inline-start" />
                  Pokaż kartę
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
