import type { CardStats, CardType } from '@/model'
import { STAT_LABELS, STAT_NAMES, statKeysFor } from '../../cyberdeck/cardLogic'

/** Compact „PER 4 · PRĘ 6 · ATK 2 · OBR 2 · REZ 15” of a Black ICE / Demon card (unset values skipped). */
export function CardStatsLine({ type, stats }: { type: CardType; stats: CardStats }) {
  const keys = statKeysFor(type).filter((k) => stats[k] !== null)
  if (keys.length === 0) return null
  return (
    <p className="flex flex-wrap gap-x-2 text-xs tabular-nums" data-testid="card-stats">
      {keys.map((k) => (
        <span key={k} title={STAT_NAMES[k]}>
          <span className="text-muted-foreground">{STAT_LABELS[k]}</span> {stats[k]}
        </span>
      ))}
    </p>
  )
}
