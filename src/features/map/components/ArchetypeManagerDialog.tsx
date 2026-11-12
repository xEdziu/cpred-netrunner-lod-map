import { useMemo, useState } from 'react'
import { Eye, EyeOff, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import {
  ARCHETYPE_SHAPES,
  ARCHETYPE_SHAPE_LABELS,
  BUILT_IN_ARCHETYPES,
  ICON_INITIALS,
  listArchetypes,
  newId,
} from '@/model'
import type { ResolvedArchetype } from '@/model'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { useProjectStore } from '@/store/projectStore'
import {
  isValidArchetypeDraft,
  MAX_ARCHETYPE_NAME,
  overrideFromDraft,
  type ArchetypeDraft,
} from '../archetypeEdit'
import { useEditorStore } from '../editorStore'
import {
  countTokensWithArchetype,
  deleteCustomArchetype,
  resetArchetypeOverride,
  saveCustomArchetype,
  setArchetypeOverride,
} from '../mapActions'
import { ColorField } from '../panels/fields'
import { PICKABLE_ICONS, TOKEN_ICONS } from '../tokenIcons'
import { useArchetypeSource } from '../useArchetypes'
import { ArchetypePreview } from './ArchetypePreview'

const ICON_BTN =
  'flex size-10 items-center justify-center border border-transparent outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:size-11'
const SECTION_LABEL = 'font-heading text-sm tracking-wide text-muted-foreground uppercase'

/** Dialog „Zarządzaj archetypami…”: built-ins (editable via overrides, never deletable) and custom ones. */
export function ArchetypeManagerDialog() {
  const open = useEditorStore((s) => s.archetypeDialogOpen)
  const setOpen = useEditorStore((s) => s.setArchetypeDialogOpen)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[90dvh] gap-3 overflow-y-auto sm:max-w-lg">
        {open && <ManagerBody />}
      </DialogContent>
    </Dialog>
  )
}

type Editing = { id: string | null; builtIn: boolean; draft: ArchetypeDraft }

function ManagerBody() {
  const source = useArchetypeSource()
  const list = useMemo(() => listArchetypes(source, true), [source])
  const [editing, setEditing] = useState<Editing | null>(null)
  const [deleting, setDeleting] = useState<ResolvedArchetype | null>(null)

  const startEdit = (a: ResolvedArchetype) =>
    setEditing({ id: a.id, builtIn: a.builtIn, draft: { name: a.name, shape: a.shape, icon: a.icon, color: a.color } })
  const startNew = () =>
    setEditing({ id: null, builtIn: false, draft: { name: '', shape: 'circle', icon: 'user', color: '#8a94a6' } })

  const save = (e: Editing) => {
    const draft = { ...e.draft, name: e.draft.name.trim() }
    if (e.builtIn && e.id) {
      const def = BUILT_IN_ARCHETYPES.find((a) => a.id === e.id)
      const current = source.archetypeOverrides[e.id]
      if (def) setArchetypeOverride(e.id, overrideFromDraft(def, draft, current?.hidden === true))
    } else {
      saveCustomArchetype({ id: e.id ?? newId(), ...draft })
    }
    setEditing(null)
  }

  const toggleHidden = (a: ResolvedArchetype) => {
    const def = BUILT_IN_ARCHETYPES.find((x) => x.id === a.id)
    if (!def) return
    setArchetypeOverride(a.id, overrideFromDraft(def, a, !a.hidden))
  }

  if (editing) {
    return <EditForm editing={editing} onChange={setEditing} onSave={save} onCancel={() => setEditing(null)} />
  }

  const usedBy = deleting
    ? countTokensWithArchetype(useProjectStore.getState().project!, deleting.id)
    : 0
  return (
    <>
      <DialogHeader>
        <DialogTitle className="font-heading text-xl tracking-wide uppercase">Archetypy tokenów</DialogTitle>
        <DialogDescription>
          Wbudowane archetypy można zmienić w tym projekcie lub ukryć; własne można dodawać i usuwać.
        </DialogDescription>
      </DialogHeader>
      <ul className="flex flex-col divide-y divide-border border border-border" data-testid="archetype-list">
        {list.map((a) => (
          <li key={a.id} className={cn('flex flex-wrap items-center gap-2 px-2 py-1.5', a.hidden && 'opacity-60')}>
            <ArchetypePreview shape={a.shape} icon={a.icon} color={a.color} size={36} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{a.name}</p>
              <p className="text-xs text-muted-foreground">
                {a.builtIn ? (a.overridden ? 'Wbudowany (zmieniony)' : 'Wbudowany') : 'Własny'}
                {a.hidden ? ' · ukryty' : ''}
              </p>
            </div>
            <div className="flex gap-1">
              <Button variant="ghost" size="icon" className="pointer-coarse:size-11" aria-label={`Edytuj: ${a.name}`} title="Edytuj" onClick={() => startEdit(a)}>
                <Pencil />
              </Button>
              {a.builtIn && a.overridden && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="pointer-coarse:size-11"
                  aria-label={`Przywróć domyślne: ${a.name}`}
                  title="Przywróć domyślne"
                  onClick={() => resetArchetypeOverride(a.id)}
                >
                  <RotateCcw />
                </Button>
              )}
              {a.builtIn && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="pointer-coarse:size-11"
                  aria-label={a.hidden ? `Pokaż w palecie: ${a.name}` : `Ukryj w palecie: ${a.name}`}
                  title={a.hidden ? 'Pokaż w palecie' : 'Ukryj w palecie'}
                  onClick={() => toggleHidden(a)}
                >
                  {a.hidden ? <Eye /> : <EyeOff />}
                </Button>
              )}
              {!a.builtIn && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="pointer-coarse:size-11"
                  aria-label={`Usuń: ${a.name}`}
                  title="Usuń"
                  onClick={() => setDeleting(a)}
                >
                  <Trash2 />
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <Button className="h-9 self-start pointer-coarse:h-11" onClick={startNew}>
        <Plus />
        Nowy archetyp
      </Button>

      <AlertDialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Usunąć archetyp „{deleting?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              {usedBy > 0
                ? `Używa go ${usedBy} ${usedBy === 1 ? 'token' : 'tokenów'}. Zostaną zmienione na archetyp „${BUILT_IN_ARCHETYPES[0].name}”.`
                : 'Żaden token go nie używa.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Anuluj</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deleting) deleteCustomArchetype(deleting.id)
                setDeleting(null)
              }}
            >
              Usuń
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

interface EditFormProps {
  editing: Editing
  onChange: (e: Editing) => void
  onSave: (e: Editing) => void
  onCancel: () => void
}

function EditForm({ editing, onChange, onSave, onCancel }: EditFormProps) {
  const { draft } = editing
  const set = (patch: Partial<ArchetypeDraft>) => onChange({ ...editing, draft: { ...draft, ...patch } })
  const valid = isValidArchetypeDraft(draft)
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (valid) onSave(editing)
      }}
    >
      <DialogHeader>
        <DialogTitle className="font-heading text-xl tracking-wide uppercase">
          {editing.id ? 'Edytuj archetyp' : 'Nowy archetyp'}
        </DialogTitle>
        <DialogDescription>
          {editing.builtIn ? 'Zmiany dotyczą tylko tego projektu.' : 'Kształt i symbol odróżniają archetypy bez koloru.'}
        </DialogDescription>
      </DialogHeader>

      <div className="flex items-center gap-3">
        <ArchetypePreview shape={draft.shape} icon={draft.icon} color={draft.color} size={56} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label htmlFor="archetype-name" className="text-xs font-medium text-muted-foreground">
            Nazwa
          </label>
          <Input
            id="archetype-name"
            className="pointer-coarse:h-11"
            maxLength={MAX_ARCHETYPE_NAME}
            value={draft.name}
            aria-invalid={draft.name.trim() === '' || undefined}
            autoFocus
            onChange={(e) => set({ name: e.target.value })}
          />
        </div>
      </div>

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

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" className="pointer-coarse:h-11" onClick={onCancel}>
          Anuluj
        </Button>
        <Button type="submit" className="pointer-coarse:h-11" disabled={!valid}>
          Zapisz
        </Button>
      </div>
    </form>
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
