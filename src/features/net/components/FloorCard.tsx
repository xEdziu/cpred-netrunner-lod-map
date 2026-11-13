import { useState } from 'react'
import { Eye, Link2, TriangleAlert } from 'lucide-react'
import type { Card, Floor } from '@/model'
import { cn } from '@/lib/utils'
import { contentSummary, CONTENT_ICONS, isThreat } from '../contentMeta'
import type { NetHint } from '../netHints'
import { CARD_PAD, type PlacedFloor } from './treeMetrics'

export const LIBRARY_CARD_MIME = 'application/x-cpred-library-card'

interface FloorCardProps {
  placed: PlacedFloor
  floor: Floor
  cards: readonly Card[]
  selected: boolean
  selectedContentId: string | null
  revealed: boolean
  /** „Podgląd: widok gracza” is on and the players do not see this floor: dimmed, with a badge. */
  previewHidden?: boolean
  lobby: boolean
  bottom: boolean
  hints: readonly NetHint[]
  /** Devices of the map linked to each control node (content id -> count). */
  linkCounts?: ReadonlyMap<string, number>
  /** Only the selected floor (or the first one when nothing is selected) is in the tab order. */
  tabbable: boolean
  onSelect: (floorId: string, contentId?: string) => void
  onDropCard: (floorId: string, libraryCardId: string) => void
}

const TAG = 'px-1 text-[10px] leading-4 font-semibold tracking-wide uppercase'

/** One floor of the tree: header bar plus one row per content item. Absolutely positioned by the canvas. */
export function FloorCard({
  placed,
  floor,
  cards,
  selected,
  selectedContentId,
  revealed,
  previewHidden = false,
  lobby,
  bottom,
  hints,
  linkCounts,
  tabbable,
  onSelect,
  onDropCard,
}: FloorCardProps) {
  const [dragOver, setDragOver] = useState(false)
  const warnings = hints.filter((h) => h.severity === 'warning')
  const hintTitle = hints.map((h) => h.message).join('\n')

  return (
    <div
      data-floor-id={floor.id}
      data-testid="floor-card"
      role="group"
      aria-label={`Piętro ${placed.label}`}
      className={cn(
        'absolute flex flex-col border bg-card text-card-foreground',
        selected ? 'z-10 border-primary outline-2 outline-primary' : 'border-border',
        dragOver && 'outline-2 outline-net',
        previewHidden && 'opacity-45',
      )}
      style={{ left: placed.x, top: placed.y, width: placed.width, height: placed.height }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(LIBRARY_CARD_MIME)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
        setDragOver(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false)
      }}
      onDrop={(e) => {
        setDragOver(false)
        const id = e.dataTransfer.getData(LIBRARY_CARD_MIME)
        if (!id) return
        e.preventDefault()
        onDropCard(floor.id, id)
      }}
    >
      <button
        type="button"
        data-floor-header
        tabIndex={tabbable ? 0 : -1}
        aria-pressed={selected}
        onClick={() => onSelect(floor.id)}
        className="flex shrink-0 items-center gap-1.5 bg-secondary px-2 text-left text-secondary-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:ring-inset"
        style={{ height: placed.header }}
      >
        <span className="font-heading text-sm tracking-wide uppercase">Piętro {placed.label}</span>
        {lobby && <span className={cn(TAG, 'border border-current text-foreground')}>Lobby</span>}
        {bottom && <span className={cn(TAG, 'bg-foreground text-background')}>Dno</span>}
        {previewHidden && (
          <span className={cn(TAG, 'border border-current text-foreground')} data-testid="floor-preview-hidden">
            ukryte
          </span>
        )}
        <span className="ml-auto flex items-center gap-1.5">
          {hints.length > 0 && (
            <span
              className="inline-flex items-center gap-0.5 text-xs tabular-nums"
              title={hintTitle}
              aria-label={`Uwagi: ${hints.length}`}
              data-testid="floor-hints"
            >
              <TriangleAlert className={cn('size-3.5', warnings.length > 0 ? 'text-primary' : 'text-muted-foreground')} />
              {hints.length}
            </span>
          )}
          {revealed && <Eye className="size-4 text-foreground" aria-label="Odsłonięte graczom" />}
        </span>
      </button>
      <ul className="flex min-h-0 flex-1 flex-col" style={{ paddingBottom: CARD_PAD }}>
        {floor.contents.length === 0 && (
          <li
            className="flex items-center px-2 text-xs text-muted-foreground italic"
            style={{ height: placed.row }}
          >
            Puste piętro
          </li>
        )}
        {floor.contents.map((content) => {
          const Icon = CONTENT_ICONS[content.type]
          const threat = isThreat(content.type)
          const active = selected && selectedContentId === content.id
          return (
            <li key={content.id} style={{ height: placed.row }}>
              <button
                type="button"
                data-content-id={content.id}
                tabIndex={tabbable ? 0 : -1}
                onClick={() => onSelect(floor.id, content.id)}
                aria-current={active ? 'true' : undefined}
                className={cn(
                  'flex h-full w-full items-center gap-2 px-2 text-left text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:ring-inset',
                  threat ? 'bg-ice text-ice-foreground' : 'hover:bg-muted',
                  active && (threat ? 'ring-2 ring-foreground ring-inset' : 'bg-accent ring-2 ring-primary ring-inset'),
                )}
              >
                <Icon className="size-4 shrink-0" />
                <span className="truncate">{contentSummary(content, cards)}</span>
                {content.type === 'controlNode' && (linkCounts?.get(content.id) ?? 0) > 0 && (
                  <span
                    className="ml-auto inline-flex shrink-0 items-center gap-0.5 text-xs font-medium text-net tabular-nums"
                    aria-label={`Powiązane urządzenia: ${linkCounts?.get(content.id)}`}
                    title="Powiązane urządzenia na mapie"
                    data-testid="node-link-badge"
                  >
                    <Link2 className="size-3.5" aria-hidden="true" />
                    {linkCounts?.get(content.id)}
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
