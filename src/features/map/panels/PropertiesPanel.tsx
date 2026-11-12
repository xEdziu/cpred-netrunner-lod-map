import { useMemo } from 'react'
import {
  AREA_KINDS,
  AREA_KIND_LABELS,
  AREA_PATTERNS,
  AREA_PATTERN_LABELS,
  DEVICE_KINDS,
  DEVICE_KIND_LABELS,
  MAP_ELEMENT_TYPE_LABELS,
  TOKEN_SIDES,
  countLeaves,
  TOKEN_SIDE_NAMES,
} from '@/model'
import type { MapElement } from '@/model'
import { Button } from '@/components/ui/button'
import { useProjectStore } from '@/store/projectStore'
import { useEditorStore } from '../editorStore'
import { normalizeRotation, type ElementPatch } from '../interaction'
import { kindChangePatch } from '../areas'
import { ungroupSelection } from '../mapCommands'
import { updateElements } from '../mapActions'
import { MAX_TOKEN_SIZE_M, MIN_TOKEN_SIZE_M, visionFor } from '../tokens'
import { ArchetypeSelectField } from './ArchetypeSelectField'
import { selectedElements } from '../selection'
import {
  CheckField,
  ColorField,
  NullableColorField,
  NumberField,
  OptionalIntField,
  SegmentedField,
  Section,
  SelectField,
  TextField,
} from './fields'
import { pluralPl } from './numberInput'

const MIN_SIZE = 0.1

type Has<K extends string> = Extract<MapElement, Record<K, unknown>>

const options = <T extends string>(values: readonly T[], labels: Record<T, string>) =>
  values.map((value) => ({ value, label: labels[value] }))

/** Applies a patch to the given elements, skipping those that lack any of the patched keys. */
function patchIds(ids: readonly string[], patch: ElementPatch): void {
  const keys = Object.keys(patch)
  updateElements(ids, (el) => (keys.every((k) => k in el) ? patch : undefined))
}

function firstWith<K extends string>(els: readonly MapElement[], key: K): Has<K> | undefined {
  return els.find((el): el is Has<K> => key in el)
}

/** Fields shared by every selection: colours, line width, lock, hidden from players. */
function CommonFields({ els }: { els: readonly MapElement[] }) {
  const ids = els.map((e) => e.id)
  const withStroke = firstWith(els, 'stroke')
  const withWidth = firstWith(els, 'strokeWidth')
  const withFill = firstWith(els, 'fill')
  const strokeIds = els.filter((e) => 'stroke' in e).map((e) => e.id)
  const widthIds = els.filter((e) => 'strokeWidth' in e).map((e) => e.id)
  const fillIds = els.filter((e) => 'fill' in e).map((e) => e.id)
  return (
    <>
      {(withStroke || withFill || withWidth) && (
        <Section title="Wygląd">
          {withStroke && (
            <ColorField
              label="Kolor linii"
              value={withStroke.stroke}
              onCommit={(stroke) => patchIds(strokeIds, { stroke })}
            />
          )}
          {withFill && (
            <NullableColorField
              label="Wypełnienie"
              noneLabel="Brak"
              value={withFill.fill}
              fallback={withStroke?.stroke ?? '#808080'}
              onCommit={(fill) => patchIds(fillIds, { fill })}
            />
          )}
          {withWidth && (
            <NumberField
              label="Grubość linii (m)"
              value={withWidth.strokeWidth}
              min={0}
              decimals={2}
              onCommit={(strokeWidth) => patchIds(widthIds, { strokeWidth })}
            />
          )}
        </Section>
      )}
      <Section title="Widoczność">
        <CheckField
          label="Zablokuj"
          checked={els.every((e) => e.locked)}
          onChange={(locked) => patchIds(ids, { locked })}
        />
        <CheckField
          label="Ukryj przed graczami"
          checked={els.every((e) => e.hiddenFromPlayers)}
          onChange={(hiddenFromPlayers) => patchIds(ids, { hiddenFromPlayers })}
        />
      </Section>
    </>
  )
}

function PositionFields({ el }: { el: MapElement }) {
  const set = (patch: ElementPatch) => patchIds([el.id], patch)
  const sized = (() => {
    switch (el.type) {
      case 'rect':
      case 'image':
        return (
          <>
            <NumberField label="Szerokość (m)" value={el.width} min={MIN_SIZE} onCommit={(width) => set({ width })} />
            <NumberField label="Wysokość (m)" value={el.height} min={MIN_SIZE} onCommit={(height) => set({ height })} />
          </>
        )
      case 'ellipse':
        return (
          <>
            <NumberField label="Promień X (m)" value={el.radiusX} min={MIN_SIZE} onCommit={(radiusX) => set({ radiusX })} />
            <NumberField label="Promień Y (m)" value={el.radiusY} min={MIN_SIZE} onCommit={(radiusY) => set({ radiusY })} />
          </>
        )
      case 'token':
        return (
          <NumberField
            label="Rozmiar (m)"
            value={el.size}
            min={MIN_TOKEN_SIZE_M}
            max={MAX_TOKEN_SIZE_M}
            onCommit={(size) => set({ size })}
          />
        )
      case 'area': {
        const g = el.geometry
        if (g.shape === 'rect') {
          return (
            <>
              <NumberField
                label="Szerokość (m)"
                value={g.width}
                min={MIN_SIZE}
                onCommit={(width) => set({ geometry: { ...g, width } })}
              />
              <NumberField
                label="Wysokość (m)"
                value={g.height}
                min={MIN_SIZE}
                onCommit={(height) => set({ geometry: { ...g, height } })}
              />
            </>
          )
        }
        if (g.shape === 'circle') {
          return (
            <NumberField
              label="Promień (m)"
              value={g.radius}
              min={MIN_SIZE}
              onCommit={(radius) => set({ geometry: { ...g, radius } })}
            />
          )
        }
        return null
      }
      default:
        return null
    }
  })()
  return (
    <Section title="Położenie i rozmiar">
      <div className="grid grid-cols-2 gap-2">
        <NumberField label="X (m)" value={el.x} onCommit={(x) => set({ x })} />
        <NumberField label="Y (m)" value={el.y} onCommit={(y) => set({ y })} />
        {sized}
        <NumberField
          label="Obrót (°)"
          value={el.rotation}
          onCommit={(rotation) => set({ rotation: normalizeRotation(rotation) })}
        />
      </div>
    </Section>
  )
}

function TypeFields({ el }: { el: MapElement }) {
  const set = (patch: ElementPatch) => patchIds([el.id], patch)
  switch (el.type) {
    case 'group': {
      const leaves = countLeaves(el.children)
      return (
        <Section title="Grupa">
          <TextField
            label="Nazwa"
            maxLength={60}
            value={el.name}
            onCommit={(name) => set({ name: name.trim() })}
          />
          <p className="text-sm text-muted-foreground">
            {leaves} {pluralPl(leaves, 'element', 'elementy', 'elementów')}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              className="h-8 pointer-coarse:h-11"
              onClick={() => useEditorStore.getState().enterGroup(el.id)}
            >
              Edytuj zawartość
            </Button>
            <Button variant="secondary" className="h-8 pointer-coarse:h-11" onClick={() => ungroupSelection()}>
              Rozgrupuj
            </Button>
          </div>
        </Section>
      )
    }
    case 'line':
      return (
        <Section title="Linia">
          <CheckField label="Linia przerywana" checked={el.dashed} onChange={(dashed) => set({ dashed })} />
          <CheckField label="Zamknięta (wielokąt)" checked={el.closed} onChange={(closed) => set({ closed })} />
        </Section>
      )
    case 'text':
      return (
        <Section title="Tekst">
          <TextField label="Treść" multiline maxLength={2000} value={el.text} onCommit={(text) => set({ text })} />
          <NumberField
            label="Rozmiar czcionki (m)"
            value={el.fontSize}
            min={MIN_SIZE}
            onCommit={(fontSize) => set({ fontSize })}
          />
          <ColorField label="Kolor tekstu" value={el.color} onCommit={(color) => set({ color })} />
        </Section>
      )
    case 'token':
      return (
        <>
          <Section title="Token">
            <TextField label="Etykieta" maxLength={60} value={el.label} onCommit={(label) => set({ label })} />
            <ArchetypeSelectField
              value={el.archetypeId}
              label={el.label}
              onChange={(archetypeId) => set({ archetypeId })}
            />
            <SelectField
              label="Strona"
              value={el.side}
              options={options(TOKEN_SIDES, TOKEN_SIDE_NAMES)}
              onChange={(side) => set({ side })}
            />
            {el.side === 'player' && (
              <NullableColorField
                label="Kolor gracza"
                noneLabel="Domyślny"
                value={el.color}
                fallback="#E8E2DC"
                onCommit={(color) => set({ color })}
              />
            )}
          </Section>
          <Section title="Pole widzenia">
            <CheckField
              label="Pokaż stożek widzenia"
              checked={el.vision !== null}
              onChange={(on) => set({ vision: on ? visionFor(el.archetypeId) : null })}
            />
            {el.vision && (
              <div className="grid grid-cols-2 gap-2">
                <NumberField
                  label="Kąt (°)"
                  value={el.vision.angleDeg}
                  min={10}
                  max={360}
                  decimals={0}
                  onCommit={(angleDeg) => el.vision && set({ vision: { ...el.vision, angleDeg } })}
                />
                <NumberField
                  label="Zasięg (m)"
                  value={el.vision.rangeM}
                  min={0.5}
                  onCommit={(rangeM) => el.vision && set({ vision: { ...el.vision, rangeM } })}
                />
              </div>
            )}
          </Section>
          <Section title="Statystyki">
            <div className="grid grid-cols-2 gap-2">
              <NumberField
                label="HP"
                value={el.hp.current}
                decimals={0}
                min={0}
                max={el.hp.max}
                onCommit={(current) => set({ hp: { ...el.hp, current } })}
              />
              <NumberField
                label="HP maks."
                value={el.hp.max}
                decimals={0}
                min={1}
                onCommit={(max) => set({ hp: { current: Math.min(el.hp.current, max), max } })}
              />
              <OptionalIntField
                label="REF (inicjatywa)"
                value={el.reflexes}
                min={0}
                max={30}
                onCommit={(reflexes) => set({ reflexes })}
              />
              <div className="col-span-2">
                <CheckField
                  label="Pokaż HP graczom"
                  checked={el.showHpToPlayers}
                  onChange={(showHpToPlayers) => set({ showHpToPlayers })}
                />
              </div>
            </div>
            <TextField label="Notatki" multiline maxLength={4000} value={el.notes} onCommit={(notes) => set({ notes })} />
          </Section>
        </>
      )
    case 'area':
      return (
        <Section title="Obszar">
          <TextField label="Etykieta" maxLength={60} value={el.label} onCommit={(label) => set({ label })} />
          <SelectField
            label="Rodzaj"
            value={el.kind}
            options={options(AREA_KINDS, AREA_KIND_LABELS)}
            onChange={(kind) => set(kindChangePatch(el, kind))}
          />
          <SelectField
            label="Wzór"
            value={el.pattern}
            options={options(AREA_PATTERNS, AREA_PATTERN_LABELS)}
            onChange={(pattern) => set({ pattern })}
          />
          <ColorField label="Kolor" value={el.color} onCommit={(color) => set({ color })} />
        </Section>
      )
    case 'device':
      return (
        <Section title="Urządzenie">
          <SelectField
            label="Rodzaj"
            value={el.kind}
            options={options(DEVICE_KINDS, DEVICE_KIND_LABELS)}
            onChange={(kind) => set({ kind })}
          />
          <TextField label="Etykieta" maxLength={60} value={el.label} onCommit={(label) => set({ label })} />
        </Section>
      )
    case 'accessPoint':
      return (
        <Section title="Punkt dostępu">
          <TextField label="Etykieta" maxLength={60} value={el.label} onCommit={(label) => set({ label })} />
          <SegmentedField
            label="Zasięg"
            value={el.rangeM}
            options={[
              { value: 6, label: '6 m' },
              { value: 8, label: '8 m' },
            ]}
            onChange={(rangeM) => set({ rangeM })}
          />
        </Section>
      )
    default:
      return null
  }
}

/** Properties of the selection; every committed field change is one undo step. */
export function PropertiesPanel() {
  const map = useProjectStore((s) => {
    const p = s.project
    return p?.scenes.find((sc) => sc.id === p.activeSceneId)?.map
  })
  const selectedIds = useEditorStore((s) => s.selectedIds)
  const els = useMemo(() => (map ? selectedElements(map, selectedIds) : []), [map, selectedIds])

  if (els.length === 0) {
    return (
      <p className="px-3 py-6 text-sm text-muted-foreground">
        Zaznacz element na mapie, aby zobaczyć jego właściwości.
      </p>
    )
  }
  const single = els.length === 1 ? els[0] : null
  return (
    <div>
      <div className="border-b border-border px-3 py-2">
        <p className="font-heading text-base tracking-wide uppercase">
          {single
            ? MAP_ELEMENT_TYPE_LABELS[single.type]
            : `Zaznaczono: ${els.length} ${pluralPl(els.length, 'element', 'elementy', 'elementów')}`}
        </p>
      </div>
      {single && (
        // keyed so field drafts never leak from one element to another
        <div key={single.id}>
          <PositionFields el={single} />
          <TypeFields el={single} />
        </div>
      )}
      <CommonFields key={`common-${single?.id ?? 'multi'}`} els={els} />
    </div>
  )
}
