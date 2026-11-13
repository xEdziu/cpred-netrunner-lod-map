import { useMemo, useState } from 'react'
import { resolveArchetype } from '@/model'
import type { TokenElement } from '@/model'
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
import { useProjectStore } from '@/store/projectStore'
import {
  archetypeNameFromLabel,
  DEFAULTS_KEYS,
  DEFAULTS_KEY_LABELS,
  defaultsFromToken,
  describeDefault,
  describeDefaultsChanges,
  isValidArchetypeDraft,
  MAX_ARCHETYPE_NAME,
  type ArchetypeDraft,
  type DefaultsKey,
} from '../archetypeEdit'
import { useEditorStore } from '../editorStore'
import { saveTokenAsArchetype, updateArchetypeFromToken } from '../mapActions'
import { CheckField } from '../panels/fields'
import { findElement } from '../selection'
import { tokenFill, tokenInitials } from '../tokens'
import { useArchetypeSource } from '../useArchetypes'
import { ArchetypeLookFields } from './ArchetypeLookFields'
import { ArchetypePreview } from './ArchetypePreview'

const PRIMARY = '#CD2417'

/** The token with `id` in the active scene (undefined when it is gone). */
function useToken(id: string | null): TokenElement | undefined {
  return useProjectStore((s) => {
    if (!id || !s.project) return undefined
    const scene = s.project.scenes.find((x) => x.id === s.project?.activeSceneId)
    const found = scene ? findElement(scene.map, id) : undefined
    return found?.el.type === 'token' ? found.el : undefined
  })
}

/** „Zapisz jako archetyp…”: name, look and the settings to store as defaults. */
export function SaveArchetypeDialog() {
  const tokenId = useEditorStore((s) => s.saveArchetypeTokenId)
  const setTokenId = useEditorStore((s) => s.setSaveArchetypeTokenId)
  const token = useToken(tokenId)
  return (
    <Dialog open={tokenId !== null && token !== undefined} onOpenChange={(o) => !o && setTokenId(null)}>
      <DialogContent className="max-h-[90dvh] gap-3 overflow-y-auto sm:max-w-lg">
        {token && <SaveBody token={token} onClose={() => setTokenId(null)} />}
      </DialogContent>
    </Dialog>
  )
}

function SaveBody({ token, onClose }: { token: TokenElement; onClose: () => void }) {
  const source = useArchetypeSource()
  const current = resolveArchetype(source, token.archetypeId)
  const [draft, setDraft] = useState<ArchetypeDraft>(() => ({
    name: archetypeNameFromLabel(token.label) || current.name,
    shape: current.shape,
    icon: current.icon,
    color: current.color,
  }))
  const [keys, setKeys] = useState<ReadonlySet<DefaultsKey>>(() => new Set(DEFAULTS_KEYS))
  const all = useMemo(() => defaultsFromToken(token), [token])
  const valid = isValidArchetypeDraft(draft)
  const initials = tokenInitials(draft.name) || 'AB'
  const body = tokenFill(token.side, token.color, { primary: PRIMARY })

  const toggle = (key: DefaultsKey, on: boolean) =>
    setKeys((prev) => {
      const next = new Set(prev)
      if (on) next.add(key)
      else next.delete(key)
      return next
    })

  const submit = () => {
    if (!valid) return
    const picked = defaultsFromToken(
      token,
      DEFAULTS_KEYS.filter((k) => keys.has(k)),
    )
    const id = saveTokenAsArchetype(token.id, draft, picked)
    if (id) onClose()
  }

  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <DialogHeader>
        <DialogTitle className="font-heading text-xl tracking-wide uppercase">Zapisz jako archetyp</DialogTitle>
        <DialogDescription>
          Nowy archetyp trafi do palety tego projektu, a token zostanie do niego przypisany.
        </DialogDescription>
      </DialogHeader>

      <div className="flex items-center gap-3">
        <ArchetypePreview
          shape={draft.shape}
          icon={draft.icon}
          color={draft.color}
          bodyColor={body}
          initials={initials}
          size={64}
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label htmlFor="save-archetype-name" className="text-xs font-medium text-muted-foreground">
            Nazwa
          </label>
          <Input
            id="save-archetype-name"
            className="pointer-coarse:h-11"
            maxLength={MAX_ARCHETYPE_NAME}
            value={draft.name}
            aria-invalid={draft.name.trim() === '' || undefined}
            autoFocus
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
        </div>
      </div>

      <ArchetypeLookFields draft={draft} onChange={(patch) => setDraft({ ...draft, ...patch })} />

      <div className="flex flex-col gap-1" role="group" aria-label="Zapisz jako domyślne">
        <span className="font-heading text-sm tracking-wide text-muted-foreground uppercase">Zapisz jako domyślne</span>
        <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
          {DEFAULTS_KEYS.map((key) => (
            <CheckField
              key={key}
              compact
              label={`${DEFAULTS_KEY_LABELS[key]} (${describeDefault(key, all[key], all)})`}
              checked={keys.has(key)}
              onChange={(on) => toggle(key, on)}
            />
          ))}
        </div>
      </div>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" className="pointer-coarse:h-11" onClick={onClose}>
          Anuluj
        </Button>
        <Button type="submit" className="pointer-coarse:h-11" disabled={!valid}>
          Zapisz archetyp
        </Button>
      </div>
    </form>
  )
}

/** „Zaktualizuj archetyp z tego tokena”: confirmation listing what changes. */
export function UpdateArchetypeDialog() {
  const tokenId = useEditorStore((s) => s.updateArchetypeTokenId)
  const setTokenId = useEditorStore((s) => s.setUpdateArchetypeTokenId)
  const token = useToken(tokenId)
  const source = useArchetypeSource()
  const archetype = token ? resolveArchetype(source, token.archetypeId) : null
  const next = useMemo(() => (token ? defaultsFromToken(token) : {}), [token])
  const changes = archetype ? describeDefaultsChanges(archetype.defaults, next) : []
  return (
    <AlertDialog open={tokenId !== null && token !== undefined} onOpenChange={(o) => !o && setTokenId(null)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Zaktualizować archetyp „{archetype?.name}”?</AlertDialogTitle>
          <AlertDialogDescription>
            Ustawienia domyślne archetypu zostaną zastąpione ustawieniami tego tokena. Tokeny już umieszczone na mapie
            się nie zmienią; nowe ustawienia dostaną tylko nowo dodane tokeny.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {changes.length > 0 ? (
          <ul className="list-disc pl-5 text-sm" data-testid="archetype-update-changes">
            {changes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Archetyp ma już takie ustawienia.</p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>Anuluj</AlertDialogCancel>
          <AlertDialogAction
            disabled={changes.length === 0}
            onClick={() => {
              if (token) updateArchetypeFromToken(token.id, next)
              setTokenId(null)
            }}
          >
            Zaktualizuj
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
