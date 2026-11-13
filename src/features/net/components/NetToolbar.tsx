import { useMemo } from 'react'
import { Coins, Dices, ImageDown, PanelRight } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useExportStore } from '@/features/export/exportStore'
import { cn } from '@/lib/utils'
import { DIFFICULTIES, DIFFICULTY_DV, DIFFICULTY_LABELS, FLOOR_CONTENT_LABELS } from '@/model'
import type { Card, Difficulty, FloorContentType, NetArchitecture } from '@/model'
import { pluralPl } from '../../map/panels/numberInput'
import { applyDifficultyDv, setDifficulty } from '../netActions'
import { MAX_FLOORS, MIN_FLOORS } from '../netHints'
import { formatEd, netCost } from '../netCost'
import { useNetEditorStore } from '../netEditorStore'

const BREAKDOWN_TYPES: readonly FloorContentType[] = ['password', 'file', 'controlNode', 'blackIce', 'demon']

function CostBreakdown({ net, cards }: { net: NetArchitecture; cards: readonly Card[] }) {
  const cost = useMemo(() => netCost(net, cards), [net, cards])
  const rows = BREAKDOWN_TYPES.map((type) => {
    const items = cost.items.filter((i) => i.type === type)
    return { type, count: items.length, sum: items.reduce((s, i) => s + (i.amount ?? 0), 0) }
  }).filter((r) => r.count > 0)
  return (
    <div className="flex flex-col gap-2 text-sm" data-testid="cost-breakdown">
      <p className="text-xs text-muted-foreground">
        Wartość orientacyjna wg podręcznika; nie wpływa na nic w grze.
      </p>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
        <dt>
          Piętra: {cost.floorCount} × {formatEd(cost.perFloor)}
        </dt>
        <dd className="text-right tabular-nums">{formatEd(cost.floorsSubtotal)}</dd>
        {rows.map((r) => (
          <div key={r.type} className="col-span-2 grid grid-cols-subgrid">
            <dt>
              {FLOOR_CONTENT_LABELS[r.type]} ({r.count})
            </dt>
            <dd className="text-right tabular-nums">{formatEd(r.sum)}</dd>
          </div>
        ))}
        <dt className="border-t border-border pt-1 font-semibold">Razem</dt>
        <dd className="border-t border-border pt-1 text-right font-semibold tabular-nums">{formatEd(cost.total)}</dd>
      </dl>
      {cost.unpriced > 0 && (
        <p className="text-xs text-muted-foreground">Bez ceny: {cost.unpriced} (karta bez ceny nie jest wliczona).</p>
      )}
    </div>
  )
}

interface NetToolbarProps {
  net: NetArchitecture
  cards: readonly Card[]
  showPanelToggle: boolean
}

export function NetToolbar({ net, cards, showPanelToggle }: NetToolbarProps) {
  const panelOpen = useNetEditorStore((s) => s.panelOpen)
  const setPanelOpen = useNetEditorStore((s) => s.setPanelOpen)
  const total = useMemo(() => netCost(net, cards).total, [net, cards])
  const count = net.floors.length
  const outOfRange = count > 0 && (count < MIN_FLOORS || count > MAX_FLOORS)

  const apply = () => {
    const changed = applyDifficultyDv()
    toast[changed ? 'success' : 'info'](
      changed
        ? `Ustawiono PT ${DIFFICULTY_DV[net.difficulty]} we wszystkich hasłach, plikach i węzłach.`
        : 'Wszystkie PT już odpowiadają poziomowi trudności.',
    )
  }

  return (
    <div
      role="toolbar"
      aria-label="Architektura Sieci"
      className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b bg-card px-3 py-2"
    >
      <label className="flex items-center gap-2 text-sm">
        <span className="text-xs font-medium text-muted-foreground">Poziom trudności</span>
        <select
          aria-label="Poziom trudności"
          value={net.difficulty}
          onChange={(e) => setDifficulty(e.target.value as Difficulty)}
          className="h-8 border border-input bg-background px-2 text-base text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-11 md:text-sm"
        >
          {DIFFICULTIES.map((d) => (
            <option key={d} value={d} className="bg-background text-foreground">
              {DIFFICULTY_LABELS[d]} (PT {DIFFICULTY_DV[d]})
            </option>
          ))}
        </select>
      </label>
      <Button variant="outline" className="pointer-coarse:h-11" disabled={count === 0} onClick={apply}>
        Zastosuj PT do wszystkich
      </Button>
      <Button variant="outline" className="pointer-coarse:h-11" onClick={() => useNetEditorStore.getState().setGenerateOpen(true)}>
        <Dices data-icon="inline-start" />
        Generuj…
      </Button>
      <span
        className={cn('text-sm tabular-nums', outOfRange && 'font-semibold')}
        title={`Zalecane: od ${MIN_FLOORS} do ${MAX_FLOORS} pięter`}
        data-testid="floor-count"
      >
        {count} {pluralPl(count, 'piętro', 'piętra', 'pięter')}
      </span>
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="ghost" className="pointer-coarse:h-11" disabled={count === 0}>
            <Coins data-icon="inline-start" />
            Szacunkowy koszt: <span className="tabular-nums">{formatEd(total)}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-80">
          <CostBreakdown net={net} cards={cards} />
        </PopoverContent>
      </Popover>
      <Button
        variant="ghost"
        className="pointer-coarse:h-11"
        disabled={count === 0}
        onClick={() => useExportStore.getState().openDialog({ view: 'net' })}
      >
        <ImageDown data-icon="inline-start" />
        Eksportuj obraz…
      </Button>
      {showPanelToggle && (
        <Button
          variant={panelOpen ? 'default' : 'ghost'}
          className="ml-auto pointer-coarse:size-11"
          aria-label="Panel piętra"
          aria-expanded={panelOpen}
          title="Piętro, karty, walka i uwagi"
          onClick={() => setPanelOpen(!panelOpen)}
        >
          <PanelRight />
        </Button>
      )}
    </div>
  )
}
