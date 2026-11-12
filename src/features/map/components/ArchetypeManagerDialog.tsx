import { useMemo, useState } from 'react'
import { Eye, EyeOff, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import {
  BUILT_IN_ARCHETYPES,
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
import { useArchetypeSource } from '../useArchetypes'
import { ArchetypeDefaultsFields } from './ArchetypeDefaultsFields'
import { ArchetypeLookFields } from './ArchetypeLookFields'
import { ArchetypePreview } from './ArchetypePreview'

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
    setEditing({ id: a.id, builtIn: a.builtIn, draft: { name: a.name, shape: a.shape, icon: a.icon, color: a.color, defaults: structuredClone(a.defaults) } })
  const startNew = () =>
    setEditing({ id: null, builtIn: false, draft: { name: '', shape: 'circle', icon: 'user', color: '#8a94a6', defaults: {} } })

  const save = (e: Editing) => {
    const draft = { ...e.draft, name: e.draft.name.trim() }
    if (e.builtIn && e.id) {
      const def = BUILT_IN_ARCHETYPES.find((a) => a.id === e.id)
      const current = source.archetypeOverrides[e.id]
      if (def) setArchetypeOverride(e.id, overrideFromDraft(def, draft, current?.hidden === true))
    } else {
      {
      const { defaults, ...look } = draft
      saveCustomArchetype({
        id: e.id ?? newId(),
        ...look,
        ...(defaults && Object.keys(defaults).length > 0 ? { defaults } : {}),
      })
    }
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

      <ArchetypeLookFields draft={draft} onChange={set} />

      <ArchetypeDefaultsFields defaults={draft.defaults ?? {}} onChange={(defaults) => set({ defaults })} />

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
