import { cn } from '@/lib/utils'
import { woundState } from '../encounter/encounter'
import type { PlayerEntry, PlayerState } from './playerState'

const SIDE_LABELS: Record<PlayerEntry['side'], string> = {
  player: 'Gracz',
  enemy: 'Wróg',
  neutral: 'Neutralny',
  ice: 'Sieć',
}

function Hp({ hp, label }: { hp: { current: number; max: number }; label: string }) {
  const fraction = Math.min(Math.max(hp.current / hp.max, 0), 1)
  const wound = woundState(hp)
  return (
    <div className="flex w-24 shrink-0 flex-col gap-1" aria-label={`${label}: ${hp.current} z ${hp.max}`}>
      <span className="text-right text-sm tabular-nums">
        {hp.current} / {hp.max}
      </span>
      <span className="block h-1.5 bg-foreground/20">
        <span
          className={cn('block h-full', wound === 'mortallyWounded' ? 'bg-primary' : wound === 'seriouslyWounded' ? 'bg-[#C9A227]' : 'bg-foreground')}
          style={{ width: `${fraction * 100}%` }}
        />
      </span>
    </div>
  )
}

/** Initiative order of the fight: round, the active combatant highlighted, HP where the GM allows it. */
export function PlayerCombat({ state }: { state: PlayerState }) {
  const { entries, round, activeEntryId } = state.encounter
  if (entries.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-center text-muted-foreground">
        <p>Nie trwa żadna walka.</p>
      </div>
    )
  }
  return (
    <div className="h-full overflow-auto p-3" data-testid="player-combat">
      <div className="mx-auto flex max-w-xl flex-col gap-2">
        <p className="font-heading text-lg tracking-wide uppercase">Runda {round}</p>
        <ol className="flex flex-col gap-1">
          {entries.map((e) => {
            const active = e.id === activeEntryId
            return (
              <li
                key={e.id}
                aria-current={active ? 'true' : undefined}
                className={cn(
                  'flex min-h-14 items-center gap-3 border px-3 py-2',
                  active ? 'border-primary bg-primary text-primary-foreground' : e.side === 'ice' ? 'border-border bg-ice text-ice-foreground' : 'border-border bg-card',
                )}
              >
                <span className="w-8 shrink-0 text-center font-heading text-xl tabular-nums" title="Inicjatywa">
                  {e.initiative}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium">{e.label}</span>
                  <span className={cn('text-xs', active ? 'text-primary-foreground/80' : 'opacity-70')}>
                    {SIDE_LABELS[e.side]}
                    {e.kind === 'netContent' && e.hp ? ' · REZ' : ''}
                  </span>
                </span>
                {e.hp && <Hp hp={e.hp} label={e.kind === 'netContent' ? 'REZ' : 'Punkty życia'} />}
              </li>
            )
          })}
        </ol>
      </div>
    </div>
  )
}
