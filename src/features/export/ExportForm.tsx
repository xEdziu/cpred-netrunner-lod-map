import { useId, type ReactNode } from 'react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { CheckField, ColorField, NumberField, SegmentedField } from '../map/panels/fields'
import { FORMAT_LABELS, type ExportFormat, type ExportView } from './filename'
import { clampMessage } from './pixels'
import { PAPER_LABELS, type OrientationSetting, type PaperFormat, type PdfMode } from './pdf/tiling'
import type { ExportDescription } from './plan'
import { MM_PER_CELL_LIMITS, PX_PER_METRE_LIMITS, type ExportBackground, type ExportRange, type ExportSettings } from './settings'
import type { Scene } from '@/model'

const SELECT_CLASS =
  'h-8 w-full border border-input bg-background px-2 text-base text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-11 md:text-sm'

interface Option<T extends string> {
  value: T
  label: string
  disabled?: boolean
}

function OptionSelect<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: Option<T>[]
  onChange: (value: T) => void
}) {
  const id = useId()
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
        {label}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)} className={SELECT_CLASS}>
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled} className="bg-background text-foreground">
            {o.label}
          </option>
        ))}
      </select>
    </div>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-b border-border pb-4 last:border-b-0 last:pb-0">
      <h3 className="font-heading text-sm tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  )
}

const VIEW_OPTIONS: Option<ExportView>[] = [
  { value: 'map', label: 'Mapa' },
  { value: 'net', label: 'Sieć' },
  { value: 'both', label: 'Oba' },
]

const FORMAT_OPTIONS: Option<ExportFormat>[] = (['png', 'svg', 'pdf'] as const).map((f) => ({ value: f, label: FORMAT_LABELS[f] }))

const PAPER_OPTIONS: Option<PaperFormat>[] = (['a4', 'a3', 'letter'] as const).map((p) => ({ value: p, label: PAPER_LABELS[p] }))

const ORIENTATION_OPTIONS: Option<OrientationSetting>[] = [
  { value: 'auto', label: 'Automatyczna' },
  { value: 'portrait', label: 'Pionowa' },
  { value: 'landscape', label: 'Pozioma' },
]

const PDF_MODE_OPTIONS: Option<PdfMode>[] = [
  { value: 'fit', label: 'Dopasuj do strony' },
  { value: 'scale', label: 'Skala 1:1 do druku' },
]

interface ExportFormProps {
  settings: ExportSettings
  scenes: readonly Pick<Scene, 'id' | 'name' | 'map'>[]
  scene: Scene
  description: ExportDescription
  selectionCount: number
  hasViewport: boolean
  onChange: (patch: Partial<ExportSettings>) => void
}

/** All the export options; a pure view over the settings (the dialog owns the state). */
export function ExportForm({ settings, scenes, scene, description, selectionCount, hasViewport, onChange }: ExportFormProps) {
  const fileNameId = useId()
  const { prepared, png, pdf, pdfPages } = description
  const showMap = settings.view !== 'net'
  const showNet = settings.view !== 'map'
  const layerIds = new Set(prepared.layers.map((l) => l.id))

  const toggleLayer = (id: string, on: boolean): void => {
    const next = new Set(layerIds)
    if (on) next.add(id)
    else next.delete(id)
    onChange({ layerIds: scene.map.layers.filter((l) => next.has(l.id)).map((l) => l.id) })
  }

  const rangeOptions: Option<ExportRange>[] = [
    { value: 'content', label: 'Cała zawartość' },
    { value: 'viewport', label: 'Bieżący widok', disabled: !hasViewport },
    {
      value: 'selection',
      label: selectionCount > 0 ? `Zaznaczenie (${selectionCount})` : 'Zaznaczenie (brak)',
      disabled: selectionCount === 0,
    },
  ]
  const backgroundOptions: Option<ExportBackground>[] = [
    { value: 'map', label: 'Kolor mapy' },
    { value: 'custom', label: 'Własny kolor' },
    { value: 'transparent', label: 'Przezroczyste', disabled: settings.format === 'pdf' },
  ]
  // a stale choice (selection gone, transparent for PDF) is shown as what is actually used
  const range: ExportRange =
    settings.range === 'selection' && selectionCount === 0 ? 'content' : settings.range === 'viewport' && !hasViewport ? 'content' : settings.range
  const background: ExportBackground = settings.format === 'pdf' && settings.background === 'transparent' ? 'map' : settings.background
  const mapMetres = prepared.map

  return (
    <div className="flex flex-col gap-4">
      <Group title="Co eksportować">
        {scenes.length > 1 && (
          <OptionSelect
            label="Scena"
            value={scene.id}
            options={scenes.map((s) => ({ value: s.id, label: s.name }))}
            onChange={(sceneId) => onChange({ sceneId, layerIds: null, range: 'content' })}
          />
        )}
        <SegmentedField label="Widok" value={settings.view} options={VIEW_OPTIONS} onChange={(view) => onChange({ view })} />
        {showMap && (
          <>
            <OptionSelect label="Zakres mapy" value={range} options={rangeOptions} onChange={(r) => onChange({ range: r })} />
            <fieldset className="flex flex-col gap-0.5">
              <legend className="mb-1 text-xs font-medium text-muted-foreground">Warstwy</legend>
              {scene.map.layers.map((layer) => (
                <CheckField
                  key={layer.id}
                  label={layer.visible ? layer.name : `${layer.name} (ukryta)`}
                  checked={layerIds.has(layer.id)}
                  onChange={(on) => toggleLayer(layer.id, on)}
                />
              ))}
              <CheckField
                label="Każda warstwa do osobnego pliku"
                checked={settings.separateLayers}
                onChange={(separateLayers) => onChange({ separateLayers })}
              />
            </fieldset>
          </>
        )}
      </Group>

      <Group title="Wygląd">
        <OptionSelect label="Tło" value={background} options={backgroundOptions} onChange={(b) => onChange({ background: b })} />
        {background === 'custom' && (
          <ColorField label="Kolor tła" value={settings.customColor} onCommit={(customColor) => onChange({ customColor })} />
        )}
        {showMap && (
          <>
            <CheckField label="Siatka" checked={settings.includeGrid} onChange={(includeGrid) => onChange({ includeGrid })} />
            <CheckField label="Stożki widzenia" checked={settings.showVision} onChange={(showVision) => onChange({ showVision })} />
          </>
        )}
        <CheckField
          label="Wersja dla graczy"
          checked={settings.playerSafe}
          onChange={(playerSafe) => onChange({ playerSafe })}
        />
        {settings.playerSafe && (
          <p className="text-xs text-muted-foreground">
            Bez elementów ukrytych przed graczami i ukrytych warstw; pasek HP tylko graczy i żetonów z jawnym HP
            {showNet ? '; w Sieci tylko odsłonięte piętra, bez Czarnego LODu, Demonów i notatek.' : '.'}
          </p>
        )}
        {settings.playerSafe && showNet && (
          <OptionSelect
            label="Nieodsłonięte piętra Sieci"
            value={settings.unrevealed}
            options={[
              { value: 'placeholder', label: 'Karty „???”' },
              { value: 'omit', label: 'Pomiń' },
            ]}
            onChange={(unrevealed) => onChange({ unrevealed })}
          />
        )}
      </Group>

      <Group title="Format">
        <SegmentedField label="Format pliku" value={settings.format} options={FORMAT_OPTIONS} onChange={(format) => onChange({ format })} />

        {settings.format === 'png' && (
          <>
            <NumberField
              label="Rozdzielczość (px na metr)"
              value={settings.pxPerMetre}
              decimals={0}
              min={PX_PER_METRE_LIMITS.min}
              max={PX_PER_METRE_LIMITS.max}
              onCommit={(pxPerMetre) => onChange({ pxPerMetre })}
            />
            {png && (
              <p className="text-xs text-muted-foreground" data-testid="png-size">
                {png.map && `Mapa: ${png.map.width} × ${png.map.height} px. `}
                {png.net && `Sieć: ${png.net.width} × ${png.net.height} px.`}
                {(png.map?.clamped || png.net?.clamped) && (
                  <span className="mt-1 block text-foreground" role="status" data-testid="png-clamped">
                    {clampMessage((png.map?.clamped ? png.map : png.net)!)}
                  </span>
                )}
              </p>
            )}
          </>
        )}

        {settings.format === 'svg' && (
          <CheckField label="Osadź czcionkę (Jost, ok. 280 KB)" checked={settings.embedFont} onChange={(embedFont) => onChange({ embedFont })} />
        )}

        {settings.format === 'pdf' && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <OptionSelect label="Papier" value={settings.paper} options={PAPER_OPTIONS} onChange={(paper) => onChange({ paper })} />
              <OptionSelect label="Orientacja" value={settings.orientation} options={ORIENTATION_OPTIONS} onChange={(orientation) => onChange({ orientation })} />
            </div>
            {showMap && (
              <>
                <SegmentedField label="Skala mapy" value={settings.pdfMode} options={PDF_MODE_OPTIONS} onChange={(pdfMode) => onChange({ pdfMode })} />
                {settings.pdfMode === 'scale' && (
                  <NumberField
                    label={`Milimetry na kratkę (${scene.map.grid.metersPerCell} m)`}
                    value={settings.mmPerCell}
                    decimals={1}
                    min={MM_PER_CELL_LIMITS.min}
                    max={MM_PER_CELL_LIMITS.max}
                    onCommit={(mmPerCell) => onChange({ mmPerCell })}
                  />
                )}
              </>
            )}
            {pdf && (
              <p className="text-xs text-muted-foreground" data-testid="pdf-pages">
                Stron: {pdfPages}
                {settings.pdfMode === 'scale' && pdf.map && showMap && (
                  <>
                    {` (mapa: ${pdf.map.cols} × ${pdf.map.rows}, strony A1…, zakładka 10 mm, znaczniki cięcia)`}. 1 m = {pdf.mmPerMetre.toFixed(1).replace('.', ',')} mm.
                  </>
                )}
              </p>
            )}
          </>
        )}
        {mapMetres && showMap && (
          <p className="text-xs text-muted-foreground">
            Obszar mapy: {mapMetres.widthM.toFixed(1).replace('.', ',')} × {mapMetres.heightM.toFixed(1).replace('.', ',')} m.
          </p>
        )}
      </Group>

      <Group title="Plik">
        <div className="flex flex-col gap-1">
          <label htmlFor={fileNameId} className="text-xs font-medium text-muted-foreground">
            Nazwa pliku
          </label>
          <Input
            id={fileNameId}
            className={cn('pointer-coarse:h-11')}
            value={description.fileName}
            onChange={(e) => onChange({ fileName: e.target.value === '' ? null : e.target.value })}
            spellCheck={false}
            autoComplete="off"
          />
          {description.zip && (
            <p className="text-xs text-muted-foreground">Kilka plików: zostaną spakowane do jednego archiwum ZIP.</p>
          )}
        </div>
      </Group>
    </div>
  )
}
