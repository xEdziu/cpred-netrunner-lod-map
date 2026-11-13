import { Circle, Pentagon, Settings2, Square, type LucideIcon } from 'lucide-react'
import { AREA_KINDS, AREA_KIND_LABELS, DEVICE_KINDS, DEVICE_KIND_LABELS } from '@/model'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { NumberField } from '../panels/fields'
import { AREA_MODE_LABELS, AREA_MODES, AREA_PRESETS, type AreaMode } from '../areas'
import { useEditorStore } from '../editorStore'
import { ArchetypeList } from './ArchetypePicker'
import { usePickableArchetypes } from '../useArchetypes'
import { DEVICE_ICONS } from '../../links/deviceMeta'

const ROW =
  'flex min-h-9 items-center gap-2 border border-transparent px-2 text-left text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11'

/** Contents of the token tool flyout: archetype grid + manage link. */
export function TokenFlyoutBody({ onDone }: { onDone: () => void }) {
  const value = useEditorStore((s) => s.tokenArchetypeId)
  const archetypes = usePickableArchetypes(value)
  return (
    <div className="flex flex-col gap-2" data-testid="token-flyout">
      <p className="px-1 font-heading text-sm tracking-wide text-muted-foreground uppercase">Archetyp tokenu</p>
      <ArchetypeList
        archetypes={archetypes}
        value={value}
        onPick={(id) => {
          useEditorStore.getState().setTokenArchetypeId(id)
          onDone()
        }}
      />
      <Button
        variant="outline"
        className="h-9 pointer-coarse:h-11"
        onClick={() => {
          onDone()
          useEditorStore.getState().setArchetypeDialogOpen(true)
        }}
      >
        <Settings2 />
        Zarządzaj archetypami…
      </Button>
    </div>
  )
}

/** Height of the walls drawn next: to the ceiling, a 1 m low cover, or a custom number of metres. */
export function WallFlyoutBody({ onDone }: { onDone: () => void }) {
  const heightM = useEditorStore((s) => s.wallHeightM)
  const set = (h: number | null) => useEditorStore.getState().setWallHeightM(h)
  const custom = heightM !== null && heightM !== 1
  const rows: { key: string; label: string; active: boolean; pick: () => void }[] = [
    { key: 'full', label: 'Do sufitu', active: heightM === null, pick: () => set(null) },
    { key: 'low', label: 'Niska osłona 1 m', active: heightM === 1, pick: () => set(1) },
    { key: 'custom', label: 'Własna…', active: custom, pick: () => !custom && set(2) },
  ]
  return (
    <div className="flex flex-col gap-2" data-testid="wall-flyout">
      <p className="px-1 font-heading text-sm tracking-wide text-muted-foreground uppercase">Wysokość ściany</p>
      <div role="group" aria-label="Wysokość ściany" className="flex flex-col">
        {rows.map((r) => (
          <button
            key={r.key}
            type="button"
            aria-pressed={r.active}
            onClick={() => {
              r.pick()
              if (r.key !== 'custom') onDone()
            }}
            className={cn(ROW, r.active && 'border-primary bg-accent text-accent-foreground')}
          >
            {r.label}
          </button>
        ))}
      </div>
      {custom && (
        <NumberField label="Wysokość (m)" value={heightM} min={0.1} max={100} decimals={2} onCommit={(v) => set(v)} />
      )}
    </div>
  )
}

/** Kind of the devices placed next. */
export function DeviceFlyoutBody({ onDone }: { onDone: () => void }) {
  const kind = useEditorStore((s) => s.deviceKind)
  return (
    <div className="flex flex-col gap-2" data-testid="device-flyout">
      <p className="px-1 font-heading text-sm tracking-wide text-muted-foreground uppercase">Rodzaj urządzenia</p>
      <div role="group" aria-label="Rodzaj urządzenia" className="flex flex-col">
        {DEVICE_KINDS.map((k) => {
          const Icon = DEVICE_ICONS[k]
          return (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              onClick={() => {
                useEditorStore.getState().setDeviceKind(k)
                onDone()
              }}
              className={cn(ROW, kind === k && 'border-primary bg-accent text-accent-foreground')}
            >
              <Icon className="size-4 shrink-0" />
              {DEVICE_KIND_LABELS[k]}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Range of the access points placed next. */
export function AccessPointFlyoutBody({ onDone }: { onDone: () => void }) {
  const rangeM = useEditorStore((s) => s.accessPointRangeM)
  return (
    <div className="flex flex-col gap-2" data-testid="access-point-flyout">
      <p className="px-1 font-heading text-sm tracking-wide text-muted-foreground uppercase">Zasięg</p>
      <div role="group" aria-label="Zasięg punktu dostępu" className="flex flex-col">
        {([6, 8] as const).map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={rangeM === m}
            onClick={() => {
              useEditorStore.getState().setAccessPointRangeM(m)
              onDone()
            }}
            className={cn(ROW, rangeM === m && 'border-primary bg-accent text-accent-foreground')}
          >
            {m} m
          </button>
        ))}
      </div>
    </div>
  )
}

const MODE_ICONS: Record<AreaMode, LucideIcon> = { rect: Square, circle: Circle, polygon: Pentagon }

/** Contents of the area tool flyout: shape and kind. */
export function AreaFlyoutBody({ onDone }: { onDone: () => void }) {
  const mode = useEditorStore((s) => s.areaMode)
  const kind = useEditorStore((s) => s.areaKind)
  return (
    <div className="flex flex-col gap-2" data-testid="area-flyout">
      <p className="px-1 font-heading text-sm tracking-wide text-muted-foreground uppercase">Kształt</p>
      <div role="group" aria-label="Kształt obszaru" className="grid grid-cols-3 gap-1">
        {AREA_MODES.map((m) => {
          const Icon = MODE_ICONS[m]
          return (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => {
                useEditorStore.getState().setAreaMode(m)
                onDone()
              }}
              className={cn(
                'flex min-h-14 flex-col items-center justify-center gap-1 border border-transparent text-xs outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-16',
                mode === m && 'border-primary bg-accent text-accent-foreground',
              )}
            >
              <Icon className="size-5" />
              {AREA_MODE_LABELS[m]}
            </button>
          )
        })}
      </div>
      <p className="px-1 pt-1 font-heading text-sm tracking-wide text-muted-foreground uppercase">Rodzaj</p>
      <div role="group" aria-label="Rodzaj obszaru" className="flex flex-col">
        {AREA_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => {
              useEditorStore.getState().setAreaKind(k)
              onDone()
            }}
            className={cn(ROW, kind === k && 'border-primary bg-accent text-accent-foreground')}
          >
            <span
              aria-hidden="true"
              className="size-4 shrink-0 border border-foreground/40"
              style={{
                backgroundColor: AREA_PRESETS[k].color,
                backgroundImage:
                  AREA_PRESETS[k].pattern === 'hatched'
                    ? 'repeating-linear-gradient(135deg, transparent 0 2px, rgba(0,0,0,0.55) 2px 3px)'
                    : undefined,
                opacity: AREA_PRESETS[k].pattern === 'outline' ? 0.55 : 1,
              }}
            />
            {AREA_KIND_LABELS[k]}
          </button>
        ))}
      </div>
    </div>
  )
}
