import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  ChevronLeft,
  ChevronRight,
  Dices,
  EllipsisVertical,
  Minus,
  Plus,
  ShieldAlert,
  Swords,
  Trash2,
} from 'lucide-react'
import { resolveArchetype, TOKEN_SIDE_NAMES } from '@/model'
import { findElement } from '../map/selection'
import type { ArchetypeSource, Project, Scene } from '@/model'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { useProjectStore } from '@/store/projectStore'
import { useNetEditorStore } from '../net/netEditorStore'
import { ArchetypePreview } from '../map/components/ArchetypePreview'
import { useEditorStore } from '../map/editorStore'
import { parseNumberInput } from '../map/panels/numberInput'
import { tokenFill, tokenInitials } from '../map/tokens'
import { useArchetypeSource } from '../map/useArchetypes'
import { DamageForm } from './DamageForm'
import { buildRows, tokensOfScene, WOUND_LABELS, WOUND_YELLOW, type EncounterRow } from './encounter'
import {
  addAllTokensToEncounter,
  addTokensToEncounter,
  clearEncounter,
  damage,
  heal,
  moveEntry,
  nextTurnAction,
  prevTurnAction,
  removeEntry,
  resetEncounter,
  rollAll,
  rollAllMissing,
  rollFor,
  setActiveEntry,
  setInitiative,
  type RollReport,
} from './encounterActions'

const PRIMARY = '#CD2417'
const TOUCH = 'pointer-coarse:size-11'

function reportRoll(report: RollReport): void {
  if (report.rolled === 0 && report.skipped === 0) return
  const parts = [`Rzucono inicjatywę: ${report.rolled}`]
  if (report.skipped > 0) parts.push(`pominięto ${report.skipped} (brak REF)`)
  if (report.rolled === 0) toast.error(parts.join(', '))
  else toast.success(parts.join(', '))
}

/** Initiative as an inline editable number (commit on blur / Enter, Escape reverts). */
function InitiativeInput({ value, label, onCommit }: { value: number; label: string; onCommit: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = draft ?? String(value)
  const commit = () => {
    if (draft === null) return
    const parsed = parseNumberInput(draft, { decimals: 0 })
    setDraft(null)
    if (parsed !== null && parsed !== value) onCommit(parsed)
  }
  return (
    <Input
      aria-label={`Inicjatywa: ${label}`}
      title="Inicjatywa"
      inputMode="numeric"
      className="h-8 w-12 shrink-0 px-1 text-center font-heading text-base tabular-nums pointer-coarse:h-11 pointer-coarse:w-14"
      value={shown}
      aria-invalid={draft !== null && parseNumberInput(draft, { decimals: 0 }) === null ? true : undefined}
      onChange={(e) => setDraft(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          commit()
        } else if (e.key === 'Escape') {
          e.preventDefault()
          setDraft(null)
        }
      }}
    />
  )
}

function RowPreview({ row, archetypes }: { row: EncounterRow; archetypes: ArchetypeSource }) {
  const token = row.token
  if (!token) {
    return (
      <span className="flex size-8 shrink-0 items-center justify-center bg-ice text-ice-foreground" aria-hidden="true">
        <ShieldAlert className="size-5" />
      </span>
    )
  }
  const archetype = resolveArchetype(archetypes, token.archetypeId)
  return (
    <ArchetypePreview
      shape={archetype.shape}
      icon={archetype.icon}
      color={archetype.color}
      bodyColor={tokenFill(token.side, token.color, { primary: PRIMARY })}
      initials={tokenInitials(token.label)}
      size={32}
      className="shrink-0"
    />
  )
}

function WoundBadge({ wound }: { wound: EncounterRow['wound'] }) {
  if (wound === 'healthy') return null
  const mortal = wound === 'mortallyWounded'
  return (
    <span
      className={cn(
        'inline-flex items-center px-1.5 py-0.5 text-[11px] leading-none font-semibold tracking-wide uppercase',
        mortal ? 'bg-destructive text-white' : 'text-black',
      )}
      style={mortal ? undefined : { backgroundColor: WOUND_YELLOW }}
    >
      {WOUND_LABELS[wound]}
    </span>
  )
}

function HpBar({ row }: { row: EncounterRow }) {
  const hp = row.hp
  if (!hp) return null
  const fraction = Math.min(Math.max(hp.current / hp.max, 0), 1)
  const color =
    row.wound === 'mortallyWounded' ? PRIMARY : row.wound === 'seriouslyWounded' ? WOUND_YELLOW : 'var(--foreground)'
  return (
    <div
      className="h-2 min-w-8 flex-1 border border-border bg-muted"
      role="meter"
      aria-label={row.kind === 'netContent' ? 'REZ' : 'HP'}
      aria-valuemin={0}
      aria-valuemax={hp.max}
      aria-valuenow={hp.current}
    >
      <div className="h-full" style={{ width: `${fraction * 100}%`, backgroundColor: color }} />
    </div>
  )
}

interface RowProps {
  row: EncounterRow
  index: number
  count: number
  selected: boolean
  archetypes: ArchetypeSource
  /** „Podgląd: widok gracza” is on and the players would not see this row's HP / REZ. */
  hpHidden: boolean
}

/** Would the players not see this row's HP (a token's rule) or REZ (an unrevealed floor's ICE)? */
function hpHiddenFromPlayers(row: EncounterRow, scene: Scene): boolean {
  if (row.token) return !(row.token.side === 'player' || row.token.showHpToPlayers) || row.token.hiddenFromPlayers
  const ref = row.entry.ref
  return ref.kind === 'netContent' && !scene.reveal.floorIds.includes(ref.floorId)
}

function EncounterRowView({ row, index, count, selected, archetypes, hpHidden }: RowProps) {
  const [popOpen, setPopOpen] = useState(false)
  const id = row.entry.id
  const token = row.token
  const canRoll = token !== null && token.reflexes !== null

  const select = () => {
    if (token) {
      const editor = useEditorStore.getState()
      const project = useProjectStore.getState().project
      const map = project?.scenes.find((s) => s.id === project.activeSceneId)?.map
      // a token inside a group: enter its group and focus on its absolute position
      const found = map ? findElement(map, token.id) : undefined
      editor.setGroupScope(found?.path ?? [])
      editor.setSelectedIds([token.id])
      editor.requestFocus(found ? { x: found.abs.x, y: found.abs.y } : { x: token.x, y: token.y })
    } else if (row.entry.ref.kind === 'netContent') {
      // Black ICE / Demon: show its floor and content row in the NET editor
      useNetEditorStore.getState().selectFloor(row.entry.ref.floorId, row.entry.ref.contentId)
    }
  }

  return (
    <li
      data-testid="encounter-row"
      data-active={row.active || undefined}
      data-selected-row={selected || undefined}
      className={cn(
        'flex flex-col gap-1 border-b border-l-4 border-border px-2 py-1.5',
        row.active ? 'border-l-primary' : 'border-l-transparent',
        selected && 'bg-accent',
      )}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={select}
          aria-current={row.active ? 'true' : undefined}
          title={token ? 'Zaznacz i pokaż na mapie' : 'Zaznacz piętro w Sieci'}
          className="flex min-h-10 min-w-0 flex-1 items-center gap-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11"
        >
          <RowPreview row={row} archetypes={archetypes} />
          <span className="flex min-w-0 flex-col">
            <span className={cn('truncate text-sm', row.active ? 'font-bold' : 'font-medium')}>{row.label}</span>
            <span className="truncate text-xs text-muted-foreground">
              {row.side === 'ice' ? 'Czarny LOD' : TOKEN_SIDE_NAMES[row.side]}
            </span>
          </span>
        </button>
        <InitiativeInput value={row.entry.initiative} label={row.label} onCommit={(v) => setInitiative(id, v)} />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className={cn('size-8', TOUCH)} aria-label={`Więcej: ${row.label}`}>
              <EllipsisVertical />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem disabled={!canRoll} onSelect={() => reportRoll(rollFor([id]))}>
              <Dices /> Rzuć inicjatywę
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setActiveEntry(id)}>
              <Swords /> Ustaw jako aktywnego
            </DropdownMenuItem>
            <DropdownMenuItem disabled={index === 0} onSelect={() => moveEntry(id, 'up')}>
              Wyżej
            </DropdownMenuItem>
            <DropdownMenuItem disabled={index === count - 1} onSelect={() => moveEntry(id, 'down')}>
              Niżej
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => removeEntry(id)}>
              <Trash2 /> Usuń z walki
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {row.hp && (
        <div className="flex flex-wrap items-center gap-2 pl-10">
          {hpHidden && (
            <span className="w-full text-xs text-muted-foreground" data-testid="hp-hidden-badge">
              ukryte przed graczami
            </span>
          )}
          <HpBar row={row} />
          <span className="w-16 shrink-0 text-right text-xs tabular-nums">
            {row.kind === 'netContent' ? 'REZ ' : ''}
            {row.hp.current}/{row.hp.max}
          </span>
          <Button
            variant="outline"
            className={cn('size-7', TOUCH)}
            aria-label={`Obrażenia −1: ${row.label}`}
            onClick={() => damage(id, 1)}
          >
            <Minus />
          </Button>
          <Button
            variant="outline"
            className={cn('size-7', TOUCH)}
            aria-label={`Leczenie +1: ${row.label}`}
            onClick={() => heal(id, 1)}
          >
            <Plus />
          </Button>
          <Popover open={popOpen} onOpenChange={setPopOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" className={cn('size-7', TOUCH)} aria-label={`Obrażenia / leczenie: ${row.label}`}>
                ±
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-60">
              <DamageForm targetId={id} onDone={() => setPopOpen(false)} />
            </PopoverContent>
          </Popover>
        </div>
      )}
      {row.wound !== 'healthy' && (
        <div className="pl-10">
          <WoundBadge wound={row.wound} />
        </div>
      )}
    </li>
  )
}

function EmptyState({ canAddAll }: { canAddAll: boolean }) {
  return (
    <div className="flex flex-col items-start gap-3 px-3 py-6">
      <p className="text-sm text-muted-foreground">
        Brak uczestników. Zaznacz tokeny i wybierz »Dodaj do walki« albo dodaj wszystkie tokeny ze sceny.
      </p>
      <Button disabled={!canAddAll} className="pointer-coarse:h-11" onClick={() => addAllTokensToEncounter()}>
        Dodaj wszystkie tokeny
      </Button>
    </div>
  )
}

interface PanelBodyProps {
  project: Project
  scene: Scene
}

function PanelBody({ project, scene }: PanelBodyProps) {
  const archetypes = useArchetypeSource()
  const selectedIds = useEditorStore((s) => s.selectedIds)
  const previewOn = useEditorStore((s) => s.playerView)
  const listRef = useRef<HTMLUListElement>(null)
  const rows = useMemo(() => buildRows(project, scene), [project, scene])
  const tokenCount = useMemo(() => tokensOfScene(scene).size, [scene])
  const selected = useMemo(() => new Set(selectedIds), [selectedIds])
  const { round, activeEntryId } = scene.encounter
  const hasEntries = rows.length > 0
  const selectedTokens = useMemo(
    () => selectedIds.filter((id) => tokensOfScene(scene).has(id)),
    [selectedIds, scene],
  )

  // a token picked on the map: bring its row into view
  const selectedKey = selectedIds.join(',')
  useEffect(() => {
    listRef.current?.querySelector('[data-selected-row="true"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [selectedKey])

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="encounter-panel">
      <div className="flex shrink-0 flex-col gap-2 border-b border-border px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-heading text-lg tracking-wide uppercase" data-testid="encounter-round">
            Runda {round}
          </h3>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className={cn('size-8', TOUCH)} aria-label="Menu walki">
                <EllipsisVertical />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem
                disabled={selectedTokens.length === 0}
                onSelect={() => addTokensToEncounter(selectedTokens)}
              >
                Dodaj zaznaczone{selectedTokens.length > 0 ? ` (${selectedTokens.length})` : ''}
              </DropdownMenuItem>
              <DropdownMenuItem disabled={tokenCount === 0} onSelect={() => addAllTokensToEncounter()}>
                Dodaj wszystkie tokeny
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled={!hasEntries} onSelect={() => reportRoll(rollAllMissing())}>
                Rzuć dla brakujących
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!hasEntries} onSelect={() => reportRoll(rollAll())}>
                Rzuć dla wszystkich
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled={!hasEntries && round === 1} onSelect={() => resetEncounter()}>
                Nowa runda od początku
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" disabled={!hasEntries} onSelect={() => clearEncounter()}>
                Wyczyść walkę
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div className="grid grid-cols-2 gap-2 pointer-coarse:hidden">
          <Button variant="outline" size="sm" disabled={!hasEntries || activeEntryId === null} onClick={() => prevTurnAction()}>
            <ChevronLeft /> Poprzedni
          </Button>
          <Button size="sm" disabled={!hasEntries} onClick={() => nextTurnAction()}>
            Następny <ChevronRight />
          </Button>
        </div>
      </div>

      {hasEntries ? (
        <ul ref={listRef} className="min-h-0 flex-1 overflow-y-auto" aria-label="Kolejność tur">
          {rows.map((row, i) => (
            <EncounterRowView
              key={row.entry.id}
              row={row}
              index={i}
              count={rows.length}
              selected={row.token !== null && selected.has(row.token.id)}
              archetypes={archetypes}
              hpHidden={previewOn && hpHiddenFromPlayers(row, scene)}
            />
          ))}
        </ul>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <EmptyState canAddAll={tokenCount > 0} />
        </div>
      )}

      <div className="sticky bottom-0 hidden shrink-0 gap-2 border-t border-border bg-card p-2 pointer-coarse:flex">
        <Button
          variant="outline"
          className="size-14"
          aria-label="Poprzedni uczestnik"
          disabled={!hasEntries || activeEntryId === null}
          onClick={() => prevTurnAction()}
        >
          <ChevronLeft className="size-6" />
        </Button>
        <Button className="h-14 flex-1 text-base" aria-label="Następny uczestnik" disabled={!hasEntries} onClick={() => nextTurnAction()}>
          Następny <ChevronRight className="size-6" />
        </Button>
      </div>
    </div>
  )
}

/** Combat tracker of the active scene (initiative order, HP / REZ, wounds). Mounted by the map side panel. */
export function EncounterPanel() {
  const project = useProjectStore((s) => s.project)
  const scene = project?.scenes.find((s) => s.id === project.activeSceneId)
  if (!project || !scene) return null
  return <PanelBody project={project} scene={scene} />
}
