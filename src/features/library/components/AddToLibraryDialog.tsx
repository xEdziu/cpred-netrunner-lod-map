import { useMemo, useState } from 'react'
import { ImageOff } from 'lucide-react'
import { toast } from 'sonner'
import { DEFAULT_MAP_BACKGROUND, OBJECT_NAME_MAX } from '@/model'
import type { Asset, Project, Scene } from '@/model'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useProjectStore } from '@/store/projectStore'
import { useObjectLibraryStore } from '@/store/objectLibraryStore'
import { useEditorStore } from '../../map/editorStore'
import { selectedElements } from '../../map/selection'
import { buildLibraryObject, defaultObjectName, objectNameError } from '../objectLogic'
import { renderSelectionThumbnail } from '../thumbnail'
import { TagsField } from './TagsField'

/** „Dodaj do biblioteki”: names and tags the picked elements and stores them in the global GM library. */
export function AddToLibraryDialog() {
  const ids = useEditorStore((s) => s.librarySaveIds)
  const setIds = useEditorStore((s) => s.setLibrarySaveIds)
  const project = useProjectStore((s) => s.project)
  const scene = project?.scenes.find((x) => x.id === project.activeSceneId)
  const open = ids !== null && project !== null && scene !== undefined
  return (
    <Dialog open={open} onOpenChange={(o) => !o && setIds(null)}>
      <DialogContent className="max-h-[90dvh] gap-3 overflow-y-auto sm:max-w-md">
        {open && <Body project={project} scene={scene} ids={ids} onClose={() => setIds(null)} />}
      </DialogContent>
    </Dialog>
  )
}

function Body({
  project,
  scene,
  ids,
  onClose,
}: {
  project: Project
  scene: Scene
  ids: readonly string[]
  onClose: () => void
}) {
  const picked = useMemo(() => selectedElements(scene.map, ids), [scene, ids])
  const [name, setName] = useState(() => defaultObjectName(picked))
  const [tags, setTags] = useState<string[]>([])
  const [tagText, setTagText] = useState('')
  // rendered once when the dialog opens; null (no preview) never blocks saving
  const [thumbnail] = useState<Asset | null>(() => renderSelectionThumbnail(scene, ids))
  const [busy, setBusy] = useState(false)
  const error = objectNameError(name)

  const submit = async () => {
    if (error || busy) return
    const object = buildLibraryObject(project, scene, ids, {
      name,
      tags: [...tags, ...tagText.split(',')],
      thumbnail,
    })
    if (!object) {
      toast.error('Nie udało się utworzyć obiektu z zaznaczenia')
      return
    }
    setBusy(true)
    const ok = await useObjectLibraryStore.getState().add(object)
    setBusy(false)
    if (!ok) return
    toast.success(`Dodano do biblioteki: ${object.name}`)
    onClose()
  }

  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <DialogHeader>
        <DialogTitle className="font-heading text-xl tracking-wide uppercase">Dodaj do biblioteki</DialogTitle>
        <DialogDescription>
          Zapisany obiekt będzie dostępny w każdej scenie każdego projektu (zakładka „Biblioteka”).
        </DialogDescription>
      </DialogHeader>

      <div className="flex items-start gap-3">
        <div
          className="flex size-24 shrink-0 items-center justify-center border"
          style={{ backgroundColor: DEFAULT_MAP_BACKGROUND }}
          aria-label={thumbnail ? 'Podgląd obiektu' : 'Brak podglądu obiektu'}
          role="img"
        >
          {thumbnail ? (
            <img src={thumbnail.dataUrl} alt="" className="max-h-full max-w-full object-contain" />
          ) : (
            <ImageOff className="size-6 text-white/60" aria-hidden="true" />
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label htmlFor="library-object-name" className="text-xs font-medium text-muted-foreground">
            Nazwa
          </label>
          <Input
            id="library-object-name"
            className="pointer-coarse:h-11"
            maxLength={OBJECT_NAME_MAX}
            value={name}
            aria-invalid={error !== null || undefined}
            autoFocus
            onChange={(e) => setName(e.target.value)}
          />
          {error && name !== '' && <p className="text-xs text-foreground">{error}</p>}
        </div>
      </div>

      <TagsField id="library-object-tags" tags={tags} onChange={setTags} pending={tagText} onPendingChange={setTagText} />

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" className="pointer-coarse:h-11" onClick={onClose}>
          Anuluj
        </Button>
        <Button type="submit" className="pointer-coarse:h-11" disabled={error !== null || busy}>
          Dodaj do biblioteki
        </Button>
      </div>
    </form>
  )
}
