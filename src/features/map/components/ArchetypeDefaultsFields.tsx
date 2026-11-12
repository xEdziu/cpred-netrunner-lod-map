import type { ReactNode } from 'react'
import { TOKEN_SIDES, TOKEN_SIDE_NAMES, DEFAULT_TOKEN_SIZE_M } from '@/model'
import type { ArchetypeDefaults } from '@/model'
import { DEFAULTS_KEYS, DEFAULTS_KEY_LABELS, type DefaultsKey } from '../archetypeEdit'
import { CheckField, ColorField, NumberField, SelectField, TextField } from '../panels/fields'
import { DEFAULT_VISION, MAX_TOKEN_SIZE_M, MIN_TOKEN_SIZE_M } from '../tokens'

const SECTION_LABEL = 'font-heading text-sm tracking-wide text-muted-foreground uppercase'

/** Value a default takes when its checkbox is switched on. */
const INITIAL: { [K in DefaultsKey]: NonNullable<ArchetypeDefaults[K]> } = {
  side: 'enemy',
  color: '#e8e2dc',
  size: DEFAULT_TOKEN_SIZE_M,
  vision: { ...DEFAULT_VISION },
  hpMax: 10,
  reflexes: 5,
  notes: '',
}

interface ArchetypeDefaultsFieldsProps {
  defaults: ArchetypeDefaults
  onChange: (defaults: ArchetypeDefaults) => void
}

/** „Ustawienia domyślne”: each setting can be stored (checkbox) and edited; applied to newly placed tokens only. */
export function ArchetypeDefaultsFields({ defaults, onChange }: ArchetypeDefaultsFieldsProps) {
  const toggle = (key: DefaultsKey, on: boolean) => {
    const next: Record<string, unknown> = { ...defaults }
    if (on) next[key] = structuredClone(INITIAL[key])
    else delete next[key]
    onChange(next as ArchetypeDefaults)
  }
  const patch = (p: ArchetypeDefaults) => onChange({ ...defaults, ...p })
  const has = (key: DefaultsKey) => defaults[key] !== undefined && !(defaults[key] === null && key !== 'color')

  const editors: Record<DefaultsKey, ReactNode> = {
    side: defaults.side && (
      <SelectField
        label="Strona"
        value={defaults.side}
        options={TOKEN_SIDES.map((value) => ({ value, label: TOKEN_SIDE_NAMES[value] }))}
        onChange={(side) => patch({ side })}
      />
    ),
    color: typeof defaults.color === 'string' && (
      <ColorField label="Kolor gracza" value={defaults.color} onCommit={(color) => patch({ color })} />
    ),
    size: defaults.size !== undefined && (
      <NumberField
        label="Rozmiar (m)"
        value={defaults.size}
        min={MIN_TOKEN_SIZE_M}
        max={MAX_TOKEN_SIZE_M}
        onCommit={(size) => patch({ size })}
      />
    ),
    vision: defaults.vision && (
      <div className="grid grid-cols-2 gap-2">
        <NumberField
          label="Kąt (°)"
          value={defaults.vision.angleDeg}
          min={10}
          max={360}
          decimals={0}
          onCommit={(angleDeg) => defaults.vision && patch({ vision: { ...defaults.vision, angleDeg } })}
        />
        <NumberField
          label="Zasięg (m)"
          value={defaults.vision.rangeM}
          min={0.5}
          onCommit={(rangeM) => defaults.vision && patch({ vision: { ...defaults.vision, rangeM } })}
        />
      </div>
    ),
    hpMax: defaults.hpMax !== undefined && (
      <NumberField label="PW maks." value={defaults.hpMax} min={1} decimals={0} onCommit={(hpMax) => patch({ hpMax })} />
    ),
    reflexes: typeof defaults.reflexes === 'number' && (
      <NumberField label="REF" value={defaults.reflexes} min={0} max={30} decimals={0} onCommit={(reflexes) => patch({ reflexes })} />
    ),
    notes: defaults.notes !== undefined && (
      <TextField label="Notatki" multiline maxLength={4000} value={defaults.notes} onCommit={(notes) => patch({ notes })} />
    ),
  }

  return (
    <div className="flex flex-col gap-1" role="group" aria-label="Ustawienia domyślne">
      <span className={SECTION_LABEL}>Ustawienia domyślne</span>
      <p className="text-xs text-muted-foreground">
        Stosowane do nowo umieszczonych tokenów; tokeny już na mapie się nie zmieniają.
      </p>
      <div className="flex flex-col divide-y divide-border border border-border">
        {DEFAULTS_KEYS.map((key) => (
          <div key={key} className="flex flex-col gap-2 px-2 py-1">
            <CheckField label={DEFAULTS_KEY_LABELS[key]} checked={has(key)} onChange={(on) => toggle(key, on)} compact />
            {has(key) && <div className="pb-1">{editors[key]}</div>}
          </div>
        ))}
      </div>
    </div>
  )
}
