import { ARCHETYPE_SHAPES, ARCHETYPE_SHAPE_LABELS, ICON_INITIALS } from '@/model'
import { cn } from '@/lib/utils'
import type { ArchetypeDraft } from '../archetypeEdit'
import { ColorField } from '../panels/fields'
import { PICKABLE_ICONS, TOKEN_ICONS } from '../tokenIcons'
import { ArchetypePreview } from './ArchetypePreview'

const ICON_BTN =
  'flex size-10 items-center justify-center border border-transparent outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:size-11'
const SECTION_LABEL = 'font-heading text-sm tracking-wide text-muted-foreground uppercase'

interface ArchetypeLookFieldsProps {
  draft: Pick<ArchetypeDraft, 'shape' | 'icon' | 'color'>
  onChange: (patch: Partial<Pick<ArchetypeDraft, 'shape' | 'icon' | 'color'>>) => void
}

/** Shape, glyph and ring colour pickers of an archetype (manager and „Zapisz jako archetyp”). */
export function ArchetypeLookFields({ draft, onChange }: ArchetypeLookFieldsProps) {
  const set = onChange
  return (
    <>
      <div className="flex flex-col gap-1" role="group" aria-label="Kształt">
        <span className={SECTION_LABEL}>Kształt</span>
        <div className="flex flex-wrap gap-1">
          {ARCHETYPE_SHAPES.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={draft.shape === s}
              aria-label={ARCHETYPE_SHAPE_LABELS[s]}
              title={ARCHETYPE_SHAPE_LABELS[s]}
              onClick={() => set({ shape: s })}
              className={cn(ICON_BTN, draft.shape === s && 'border-primary bg-accent')}
            >
              <ArchetypePreview shape={s} icon="" color="#8a94a6" size={28} />
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-1" role="group" aria-label="Symbol">
        <span className={SECTION_LABEL}>Symbol</span>
        <div className="grid grid-cols-6 gap-1 sm:grid-cols-8">
          <button
            type="button"
            aria-pressed={draft.icon === ''}
            title="Brak symbolu"
            aria-label="Brak symbolu"
            onClick={() => set({ icon: '' })}
            className={cn(ICON_BTN, 'text-xs', draft.icon === '' && 'border-primary bg-accent')}
          >
            brak
          </button>
          <button
            type="button"
            aria-pressed={draft.icon === ICON_INITIALS}
            title="Inicjały z etykiety"
            aria-label="Inicjały z etykiety"
            onClick={() => set({ icon: ICON_INITIALS })}
            className={cn(ICON_BTN, 'text-sm font-bold', draft.icon === ICON_INITIALS && 'border-primary bg-accent')}
          >
            AB
          </button>
          {PICKABLE_ICONS.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={draft.icon === name}
              aria-label={name}
              title={name}
              onClick={() => set({ icon: name })}
              className={cn(ICON_BTN, draft.icon === name && 'border-primary bg-accent')}
            >
              <GlyphSvg name={name} />
            </button>
          ))}
        </div>
      </div>

      <ColorField label="Kolor" value={draft.color} onCommit={(color) => set({ color })} />
    </>
  )
}

/** A plain stroke glyph in the current text colour (the grid of the glyph picker). */
function GlyphSvg({ name }: { name: string }) {
  const node = TOKEN_ICONS[name]
  if (!node) return null
  return (
    <svg viewBox="0 0 24 24" width={22} height={22} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {node.map(([tag, attrs], i) => {
        const props = Object.fromEntries(Object.entries(attrs).filter(([, v]) => v !== undefined))
        const Tag = tag as 'path'
        return <Tag key={i} {...props} />
      })}
    </svg>
  )
}
