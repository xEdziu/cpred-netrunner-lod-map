import { useEffect, useMemo, useRef } from 'react'
import { ArrowDown, ArrowUp, Eye, Swords, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { FLOOR_CONTENT_LABELS } from '@/model'
import type { Card, Floor, FloorContent, Project, Scene } from '@/model'
import { addNetContentToEncounter } from '../../encounter/encounterActions'
import { CheckField, NumberField, SelectField, TextField } from '../../map/panels/fields'
import { CONTENT_ICONS, isThreat, PLAIN_CONTENT_TYPES } from '../contentMeta'
import {
  addContent,
  iceRez,
  moveContent,
  removeContent,
  toggleFloorRevealed,
  updateContent,
} from '../netActions'
import { useNetEditorStore } from '../netEditorStore'
import { bottomFloorId, buildTree, floorLabels, isLobbyFloor } from '../netTree'
import { CardStatsLine } from './CardStatsLine'
import { NodeLinks } from './NodeLinks'

const ICON_BTN = 'size-8 pointer-coarse:size-11'

interface RowProps {
  project: Project
  scene: Scene
  floor: Floor
  content: FloorContent
  index: number
  count: number
  selected: boolean
  floorOptions: { value: string; label: string }[]
}

function ContentRow({ project, scene, floor, content, index, count, selected, floorOptions }: RowProps) {
  const ref = useRef<HTMLLIElement>(null)
  const setLightbox = useNetEditorStore((s) => s.setLightbox)
  const Icon = CONTENT_ICONS[content.type]
  const threat = isThreat(content.type)

  useEffect(() => {
    if (selected) ref.current?.scrollIntoView?.({ block: 'nearest' })
  }, [selected])

  const card: Card | undefined =
    content.type === 'blackIce' || content.type === 'demon'
      ? project.cards.find((c) => c.id === content.cardId)
      : undefined
  const inFight = scene.encounter.entries.some(
    (e) => e.ref.kind === 'netContent' && e.ref.floorId === floor.id && e.ref.contentId === content.id,
  )
  const cardOptions =
    content.type === 'blackIce' || content.type === 'demon'
      ? project.cards.filter((c) => c.type === content.type).map((c) => ({ value: c.id, label: c.name }))
      : []
  const scan = card?.imageAssetId ? project.assets[card.imageAssetId] : undefined
  const patch = (p: Parameters<typeof updateContent>[2]) => updateContent(floor.id, content.id, p)

  return (
    <li
      ref={ref}
      data-testid="content-row"
      data-content-row={content.id}
      className={cn('flex flex-col gap-2 border border-border p-2', selected && 'border-primary ring-2 ring-primary')}
    >
      <div className="flex items-center gap-2">
        <span
          className={cn('flex size-7 shrink-0 items-center justify-center', threat && 'bg-ice text-ice-foreground')}
          aria-hidden="true"
        >
          <Icon className="size-4" />
        </span>
        <span className="min-w-0 flex-1 truncate font-heading text-sm tracking-wide uppercase">
          {FLOOR_CONTENT_LABELS[content.type]}
        </span>
        <Button
          variant="ghost"
          className={ICON_BTN}
          aria-label={`Przesuń wyżej: ${FLOOR_CONTENT_LABELS[content.type]}`}
          disabled={index === 0}
          onClick={() => moveContent(floor.id, content.id, { direction: 'up' })}
        >
          <ArrowUp />
        </Button>
        <Button
          variant="ghost"
          className={ICON_BTN}
          aria-label={`Przesuń niżej: ${FLOOR_CONTENT_LABELS[content.type]}`}
          disabled={index === count - 1}
          onClick={() => moveContent(floor.id, content.id, { direction: 'down' })}
        >
          <ArrowDown />
        </Button>
        <Button
          variant="ghost"
          className={ICON_BTN}
          aria-label={`Usuń: ${FLOOR_CONTENT_LABELS[content.type]}`}
          onClick={() => removeContent(floor.id, content.id)}
        >
          <Trash2 />
        </Button>
      </div>

      {(content.type === 'password' || content.type === 'file' || content.type === 'controlNode') && (
        <div className="grid grid-cols-[1fr_5rem] gap-2">
          {content.type !== 'password' && (
            <TextField label="Nazwa" value={content.name} maxLength={80} onCommit={(name) => patch({ name })} />
          )}
          <NumberField
            label="PT"
            value={content.dv}
            decimals={0}
            min={0}
            max={30}
            className={content.type === 'password' ? 'col-span-2' : undefined}
            onCommit={(dv) => patch({ dv })}
          />
        </div>
      )}
      {content.type === 'controlNode' && <NodeLinks scene={scene} floorId={floor.id} contentId={content.id} />}
      {content.type === 'file' && (
        <TextField label="Treść pliku" value={content.note} maxLength={2000} multiline onCommit={(note) => patch({ note })} />
      )}
      {content.type === 'note' && (
        <TextField label="Notatka" value={content.text} maxLength={2000} multiline onCommit={(text) => patch({ text })} />
      )}
      {(content.type === 'blackIce' || content.type === 'demon') && (
        <>
          <SelectField
            label="Karta"
            value={content.cardId}
            options={
              cardOptions.some((o) => o.value === content.cardId)
                ? cardOptions
                : [{ value: content.cardId, label: 'Brak karty' }, ...cardOptions]
            }
            onChange={(cardId) => patch({ cardId })}
          />
          {card && <CardStatsLine type={card.type} stats={card.stats} />}
          {card?.effect && <p className="text-xs text-muted-foreground">{card.effect}</p>}
          <div className="flex flex-wrap gap-2">
            {scan && (
              <Button
                variant="outline"
                size="sm"
                className="pointer-coarse:h-11"
                onClick={() => setLightbox({ title: card?.name ?? '', src: scan.dataUrl })}
              >
                <Eye data-icon="inline-start" />
                Pokaż kartę
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              className="pointer-coarse:h-11"
              disabled={inFight}
              onClick={() => {
                if (addNetContentToEncounter(floor.id, content.id, iceRez(card))) toast.success('Dodano do walki')
              }}
            >
              <Swords data-icon="inline-start" />
              {inFight ? 'Już w walce' : 'Dodaj do walki'}
            </Button>
          </div>
        </>
      )}
      {floorOptions.length > 1 && (
        <SelectField
          label="Przenieś na piętro"
          value=""
          options={[{ value: '', label: 'Wybierz piętro…' }, ...floorOptions.filter((o) => o.value !== floor.id)]}
          onChange={(dest) => dest && moveContent(floor.id, content.id, { floorId: dest })}
        />
      )}
    </li>
  )
}

/** „Piętro”: the selected floor – number, reveal toggle and the editor of its contents. */
export function FloorPanel({ project, scene }: { project: Project; scene: Scene }) {
  const selectedFloorId = useNetEditorStore((s) => s.selectedFloorId)
  const selectedContentId = useNetEditorStore((s) => s.selectedContentId)
  const setPanelTab = useNetEditorStore((s) => s.setPanelTab)
  const floor = scene.net.floors.find((f) => f.id === selectedFloorId)
  const labels = useMemo(() => floorLabels(scene.net), [scene.net])
  const tree = useMemo(() => buildTree(scene.net), [scene.net])
  const floorOptions = useMemo(
    () => scene.net.floors.map((f) => ({ value: f.id, label: `Piętro ${labels.get(f.id) ?? '?'}` })),
    [scene.net.floors, labels],
  )

  if (!floor) {
    return (
      <p className="px-3 py-6 text-sm text-muted-foreground" data-testid="floor-panel-empty">
        Zaznacz piętro w drzewie, żeby edytować jego zawartość.
      </p>
    )
  }
  const label = labels.get(floor.id) ?? '?'
  const revealed = scene.reveal.floorIds.includes(floor.id)
  return (
    <div className="flex flex-col" data-testid="floor-panel" data-net-panel>
      <div className="flex flex-col gap-2 border-b border-border px-3 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-heading text-xl tracking-wide uppercase">Piętro {label}</h3>
          {isLobbyFloor(tree, floor.id) && (
            <span className="border border-current px-1.5 text-[11px] leading-5 font-semibold tracking-wide text-foreground uppercase">
              Lobby
            </span>
          )}
          {bottomFloorId(tree) === floor.id && (
            <span className="bg-foreground px-1.5 text-[11px] leading-5 font-semibold tracking-wide text-background uppercase">
              Dno
            </span>
          )}
        </div>
        <CheckField
          label="Odsłonięte graczom"
          checked={revealed}
          onChange={(checked) => toggleFloorRevealed(floor.id, checked)}
        />
      </div>

      <div className="flex flex-col gap-2 border-b border-border px-3 py-3">
        <h4 className="font-heading text-sm tracking-wide text-muted-foreground uppercase">Dodaj zawartość</h4>
        <div className="flex flex-wrap gap-2">
          {PLAIN_CONTENT_TYPES.map((type) => {
            const Icon = CONTENT_ICONS[type]
            return (
              <Button
                key={type}
                variant="outline"
                size="sm"
                className="pointer-coarse:h-11"
                onClick={() => {
                  const id = addContent(floor.id, type)
                  if (id) useNetEditorStore.getState().selectFloor(floor.id, id)
                }}
              >
                <Icon data-icon="inline-start" />
                {FLOOR_CONTENT_LABELS[type]}
              </Button>
            )
          })}
          <Button variant="outline" size="sm" className="pointer-coarse:h-11" onClick={() => setPanelTab('cards')}>
            <CONTENT_ICONS.blackIce data-icon="inline-start" />
            LOD / Demon z kart…
          </Button>
        </div>
      </div>

      {floor.contents.length === 0 ? (
        <p className="px-3 py-4 text-sm text-muted-foreground">Puste piętro. Dodaj hasło, plik, węzeł albo LOD.</p>
      ) : (
        <ul className="flex flex-col gap-2 p-3" aria-label="Zawartość piętra">
          {floor.contents.map((content, i) => (
            <ContentRow
              key={content.id}
              project={project}
              scene={scene}
              floor={floor}
              content={content}
              index={i}
              count={floor.contents.length}
              selected={selectedContentId === content.id}
              floorOptions={floorOptions}
            />
          ))}
        </ul>
      )}
    </div>
  )
}
