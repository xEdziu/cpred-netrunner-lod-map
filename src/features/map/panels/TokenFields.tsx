import { BookmarkPlus, RefreshCw } from 'lucide-react'
import { STANCES, STANCE_HEIGHT_M, STANCE_LABELS, STANCE_OPTION_LABELS, TOKEN_SIDES, TOKEN_SIDE_NAMES, resolveArchetype } from '@/model'
import type { TokenElement } from '@/model'
import { Button } from '@/components/ui/button'
import { useEditorStore } from '../editorStore'
import type { ElementPatch } from '../interaction'
import { visionFor } from '../tokens'
import { useArchetypeSource } from '../useArchetypes'
import { ArchetypeSelectField } from './ArchetypeSelectField'
import { CheckField, NullableColorField, NumberField, OptionalIntField, Section, SelectField, TextField } from './fields'

const options = <T extends string>(values: readonly T[], labels: Record<T, string>) =>
  values.map((value) => ({ value, label: labels[value] }))

/** Properties of a single token. */
export function TokenFields({ el, set }: { el: TokenElement; set: (patch: ElementPatch) => void }) {
  const source = useArchetypeSource()
  const archetype = resolveArchetype(source, el.archetypeId)
  const updatable = !archetype.builtIn || archetype.overridden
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
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="h-9 pointer-coarse:h-11"
            onClick={() => useEditorStore.getState().setSaveArchetypeTokenId(el.id)}
          >
            <BookmarkPlus />
            Zapisz jako archetyp…
          </Button>
          {updatable && (
            <Button
              variant="outline"
              className="h-9 pointer-coarse:h-11"
              onClick={() => useEditorStore.getState().setUpdateArchetypeTokenId(el.id)}
            >
              <RefreshCw />
              Zaktualizuj archetyp
            </Button>
          )}
        </div>
      </Section>
      <Section title="Pole widzenia">
        <CheckField
          label="Pokaż stożek widzenia"
          checked={el.vision !== null}
          onChange={(on) => set({ vision: on ? visionFor(source, el.archetypeId) : null })}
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
      <Section title="Postawa">
        <SelectField
          label="Postawa (wysokość oczu)"
          value={el.stance}
          options={STANCES.map((value) => ({
            value,
            label: value === 'custom' ? STANCE_LABELS.custom : STANCE_OPTION_LABELS[value],
          }))}
          onChange={(stance) =>
            set(stance === 'custom' ? { stance, eyeHeightM: el.eyeHeightM ?? STANCE_HEIGHT_M.standing } : { stance })
          }
        />
        {el.stance === 'custom' && (
          <NumberField
            label="Wysokość oczu (m)"
            value={el.eyeHeightM ?? STANCE_HEIGHT_M.standing}
            min={0.1}
            max={100}
            decimals={2}
            onCommit={(eyeHeightM) => set({ eyeHeightM })}
          />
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
}
