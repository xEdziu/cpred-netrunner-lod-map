import { useMemo } from 'react'
import { FLOOR_CONTENT_LABELS } from '@/model'
import { cn } from '@/lib/utils'
import { STAT_LABELS, STAT_NAMES, statKeysFor } from '../cyberdeck/cardLogic'
import { CONTENT_ICONS } from '../net/contentMeta'
import type { PlayerContent, PlayerFloor, PlayerState } from './playerState'

function summary(content: PlayerContent): string {
  switch (content.type) {
    case 'password':
      return `${FLOOR_CONTENT_LABELS.password} · PT ${content.dv}`
    case 'file':
      return `${content.name.trim() || FLOOR_CONTENT_LABELS.file} · PT ${content.dv}`
    case 'controlNode':
      return `${content.name.trim() || FLOOR_CONTENT_LABELS.controlNode} · PT ${content.dv}`
    default:
      return content.name
  }
}

function ContentRow({ content }: { content: PlayerContent }) {
  const Icon = CONTENT_ICONS[content.type]
  const ice = content.type === 'blackIce' || content.type === 'demon' ? content : null
  const threat = ice !== null
  const keys = ice ? statKeysFor(ice.type).filter((k) => ice.stats[k] !== null) : []
  return (
    <li className={cn('flex min-h-11 flex-col justify-center gap-0.5 px-2 py-1.5 text-sm', threat && 'bg-ice text-ice-foreground')}>
      <span className="flex items-center gap-2">
        <Icon className="size-4 shrink-0" />
        <span className="min-w-0 truncate">{summary(content)}</span>
      </span>
      {ice && keys.length > 0 && (
        <span className="flex flex-wrap gap-x-2 pl-6 text-xs tabular-nums">
          {keys.map((k) => (
            <span key={k} title={STAT_NAMES[k]}>
              <span className="opacity-70">{STAT_LABELS[k]}</span> {ice.stats[k]}
            </span>
          ))}
        </span>
      )}
    </li>
  )
}

interface NodeProps {
  floor: PlayerFloor
  children: Map<string, PlayerFloor[]>
}

function FloorNode({ floor, children }: NodeProps) {
  const kids = children.get(floor.id) ?? []
  return (
    <li className="flex flex-col gap-2">
      <div
        role="group"
        aria-label={floor.hidden ? 'Nieodkryte piętro' : `Piętro ${floor.label}`}
        data-testid={floor.hidden ? 'player-floor-hidden' : 'player-floor'}
        className={cn(
          'border bg-card text-card-foreground',
          floor.hidden ? 'border-dashed border-border text-muted-foreground' : 'border-border',
        )}
      >
        <div className="flex items-center gap-2 bg-secondary px-2 py-2 font-heading text-sm tracking-wide uppercase">
          {floor.hidden ? (
            <span>Piętro {floor.label}</span>
          ) : (
            <>
              <span className="size-2 shrink-0 bg-net" aria-hidden="true" />
              <span>Piętro {floor.label}</span>
            </>
          )}
        </div>
        {!floor.hidden && (
          <ul className="flex flex-col">
            {floor.contents.length === 0 && <li className="px-2 py-2 text-xs text-muted-foreground italic">Puste piętro</li>}
            {floor.contents.map((c) => (
              <ContentRow key={c.id} content={c} />
            ))}
          </ul>
        )}
      </div>
      {kids.length > 0 && (
        <ul className="ml-3 flex flex-col gap-2 border-l-2 border-net/60 pl-3">
          {kids.map((k) => (
            <FloorNode key={k.id} floor={k} children={children} />
          ))}
        </ul>
      )}
    </li>
  )
}

/** The revealed part of the NET as a read-only tree (unrevealed parents are „???” placeholders). */
export function PlayerNet({ state }: { state: PlayerState }) {
  const { roots, children } = useMemo(() => {
    const byParent = new Map<string, PlayerFloor[]>()
    const top: PlayerFloor[] = []
    const ids = new Set(state.net.floors.map((f) => f.id))
    for (const f of state.net.floors) {
      if (f.parentId === null || !ids.has(f.parentId)) top.push(f)
      else byParent.set(f.parentId, [...(byParent.get(f.parentId) ?? []), f])
    }
    return { roots: top, children: byParent }
  }, [state.net.floors])

  if (roots.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-center text-muted-foreground">
        <p>Nic jeszcze nie odkryto w Sieci.</p>
      </div>
    )
  }
  return (
    <div className="h-full overflow-auto p-3" data-testid="player-net">
      <ul className="mx-auto flex max-w-xl flex-col gap-2">
        {roots.map((f) => (
          <FloorNode key={f.id} floor={f} children={children} />
        ))}
      </ul>
    </div>
  )
}
