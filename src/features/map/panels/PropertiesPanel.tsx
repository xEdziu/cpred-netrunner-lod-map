import { useMemo } from 'react'
import {
  AREA_KINDS,
  AREA_KIND_LABELS,
  AREA_PATTERNS,
  AREA_PATTERN_LABELS,
  COMPOUND_OPS,
  COMPOUND_OP_LABELS,
  DEVICE_KINDS,
  DEVICE_KIND_LABELS,
  LOS_RESULT_LABELS,
  MAP_ELEMENT_TYPE_LABELS,
  countLeaves,
} from '@/model'
import type { MapElement, TacticalMap } from '@/model'
import { LibraryBig } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useProjectStore } from '@/store/projectStore'
import { useEditorStore } from '../editorStore'
import { normalizeRotation, type ElementPatch } from '../interaction'
import { kindChangePatch } from '../areas'
import { openAddToLibrary } from '../../library/objectCommands'
import { combineSelection, flattenSelection, ungroupSelection } from '../mapCommands'
import { compoundGeometry } from '../boolean/compoundGeometry'
import { isBooleanShape } from '../boolean/compoundGeometry'
import { setOccluder, updateElements } from '../mapActions'
import { canOcclude } from '../sight/segments'
import { sceneSight, tokenSees } from '../sight/scene'
import { MAX_TOKEN_SIZE_M, MIN_TOKEN_SIZE_M } from '../tokens'
import { TokenFields } from './TokenFields'
import { AccessPointRangeFields, DeviceLinkFields } from './LinkFields'
import { selectedElements } from '../selection'
import {
  CheckField,
  ColorField,
  NullableColorField,
  NumberField,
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

/** „Linia wzroku”: which shapes block sight and how high they are (rect / ellipse / line / area; works on a multi-selection). */
function OccluderFields({ els }: { els: readonly MapElement[] }) {
  const eligible = els.filter(canOcclude)
  if (eligible.length === 0) return null
  const ids = eligible.map((e) => e.id)
  const blocking = eligible.filter((e) => e.occluder)
  const first = blocking[0]?.occluder
  const metres = first && first.heightM !== null
  return (
    <Section title="Linia wzroku">
      <CheckField
        label="Blokuje widok"
        checked={blocking.length === eligible.length}
        onChange={(on) => setOccluder(ids, on ? { heightM: first?.heightM ?? null } : null)}
      />
      {first && (
        <>
          <SelectField
            label="Wysokość"
            value={metres ? 'metres' : 'full'}
            options={[
              { value: 'full', label: 'Do sufitu' },
              { value: 'metres', label: 'W metrach' },
            ]}
            onChange={(mode) => setOccluder(blocking.map((e) => e.id), { heightM: mode === 'full' ? null : 1 })}
          />
          {first.heightM !== null && (
            <NumberField
              label="Wysokość (m)"
              value={first.heightM}
              min={0.1}
              max={100}
              decimals={2}
              onCommit={(heightM) => setOccluder(blocking.map((e) => e.id), { heightM })}
            />
          )}
        </>
      )}
    </Section>
  )
}

/** Boolean operations on a multi-selection of shapes (also in the context menu and Ctrl+Alt+U / S / I / X). */
function CombineFields({ els }: { els: readonly MapElement[] }) {
  if (els.filter(isBooleanShape).length < 2) return null
  return (
    <Section title="Łączenie kształtów">
      <div className="grid grid-cols-2 gap-2">
        {COMPOUND_OPS.map((op) => (
          <Button
            key={op}
            variant="secondary"
            className="h-8 pointer-coarse:h-11"
            onClick={() => combineSelection(op)}
          >
            {COMPOUND_OP_LABELS[op]}
          </Button>
        ))}
      </div>
    </Section>
  )
}

/** „Czy A widzi B?” for exactly two selected tokens (both directions: eye heights differ). */
function PairSightFields({ els, map }: { els: readonly MapElement[]; map: TacticalMap }) {
  const rows = useMemo(() => {
    const sight = sceneSight(map)
    const a = sight.tokens.find((t) => t.id === els[0].id)
    const b = sight.tokens.find((t) => t.id === els[1].id)
    if (!a || !b) return []
    const name = (label: string) => label.trim() || 'Token'
    return [
      { key: 'ab', text: `${name(a.label)} → ${name(b.label)}`, result: tokenSees(a, b, sight.segments).result },
      { key: 'ba', text: `${name(b.label)} → ${name(a.label)}`, result: tokenSees(b, a, sight.segments).result },
    ]
  }, [els, map])
  if (rows.length === 0) return null
  return (
    <Section title="Linia wzroku">
      <ul className="flex flex-col gap-1 text-sm" data-testid="pair-sight">
        {rows.map((r) => (
          <li key={r.key}>
            {r.text}: <strong className="font-medium">{LOS_RESULT_LABELS[r.result]}</strong>
          </li>
        ))}
      </ul>
    </Section>
  )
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
      <OccluderFields els={els} />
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
    case 'compound': {
      const empty = compoundGeometry(el).length === 0
      return (
        <Section title="Kształt złożony">
          <TextField label="Nazwa" maxLength={60} value={el.name} onCommit={(name) => set({ name: name.trim() })} />
          <SelectField
            label="Operacja"
            value={el.op}
            options={options(COMPOUND_OPS, COMPOUND_OP_LABELS)}
            onChange={(op) => set({ op })}
          />
          <p className="text-sm text-muted-foreground">
            {el.children.length} {pluralPl(el.children.length, 'kształt', 'kształty', 'kształtów')}
          </p>
          {empty && <p className="text-sm text-destructive">Wynik jest pusty</p>}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              className="h-8 pointer-coarse:h-11"
              onClick={() => useEditorStore.getState().enterGroup(el.id)}
            >
              Edytuj kształty
            </Button>
            <Button variant="secondary" className="h-8 pointer-coarse:h-11" disabled={empty} onClick={() => flattenSelection()}>
              Spłaszcz
            </Button>
            <Button variant="secondary" className="h-8 pointer-coarse:h-11" onClick={() => ungroupSelection()}>
              Rozłącz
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
      return <TokenFields el={el} set={set} />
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

const useSceneOf = () =>
  useProjectStore((s) => {
    const p = s.project
    return p?.scenes.find((sc) => sc.id === p.activeSceneId)
  })

/** Properties of the selection; every committed field change is one undo step. */
export function PropertiesPanel() {
  const scene = useSceneOf()
  const map = scene?.map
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
      <div className="border-b border-border px-3 py-2">
        <Button
          variant="outline"
          className="h-8 w-full justify-start pointer-coarse:h-11"
          onClick={() => openAddToLibrary(selectedIds)}
        >
          <LibraryBig aria-hidden="true" />
          Dodaj do biblioteki…
        </Button>
      </div>
      {single && (
        // keyed so field drafts never leak from one element to another
        <div key={single.id}>
          <PositionFields el={single} />
          <TypeFields el={single} />
          {single.type === 'accessPoint' && map && <AccessPointRangeFields el={single} map={map} />}
        </div>
      )}
      {scene && <DeviceLinkFields els={els} net={scene.net} />}
      <CombineFields els={els} />
      {map && els.length === 2 && els.every((e) => e.type === 'token') && <PairSightFields els={els} map={map} />}
      <CommonFields key={`common-${single?.id ?? 'multi'}`} els={els} />
    </div>
  )
}
