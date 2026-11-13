import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { pluralPl } from '../../map/panels/numberInput'
import type { Scene } from '@/model'
import { canDelete, deleteFloor, deleteImpact, type DeleteMode } from '../netActions'
import { useNetEditorStore } from '../netEditorStore'
import { floorLabels } from '../netTree'

/** Confirmation of „Usuń piętro…”: the floor alone or with its whole subtree, with the consequences listed. */
export function DeleteFloorDialog({ scene }: { scene: Scene }) {
  const floorId = useNetEditorStore((s) => s.deleteFloorId)
  const setFloorId = useNetEditorStore((s) => s.setDeleteFloorId)
  const [choice, setChoice] = useState<DeleteMode | null>(null)
  const floor = scene.net.floors.find((f) => f.id === floorId)
  const children = floor ? scene.net.floors.filter((f) => f.parentId === floor.id).length : 0
  const hasChildren = children > 0
  const liftAllowed = floor ? canDelete(scene, floor.id, 'lift') : false

  // lifting is the gentler default whenever it makes sense
  const mode: DeleteMode = choice ?? (hasChildren && liftAllowed ? 'lift' : 'subtree')
  const setMode = setChoice
  const close = () => {
    setChoice(null)
    setFloorId(null)
  }

  const label = floor ? (floorLabels(scene.net).get(floor.id) ?? '?') : ''
  const impact = floor ? deleteImpact(scene, floor.id, hasChildren ? mode : 'subtree') : null

  return (
    <Dialog open={floor !== undefined} onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Usuń piętro {label}</DialogTitle>
          <DialogDescription>Tę operację można cofnąć (Ctrl+Z).</DialogDescription>
        </DialogHeader>
        {hasChildren && (
          <fieldset className="flex flex-col gap-1">
            <legend className="sr-only">Zakres usuwania</legend>
            <label className="flex min-h-8 items-start gap-2 text-sm pointer-coarse:min-h-11">
              <input
                type="radio"
                name="delete-mode"
                className="mt-1 size-4 accent-primary pointer-coarse:size-6"
                checked={mode === 'lift'}
                disabled={!liftAllowed}
                onChange={() => setMode('lift')}
              />
              <span>
                Tylko to piętro
                <span className="block text-xs text-muted-foreground">
                  {liftAllowed
                    ? 'Piętra poniżej przesuną się wyżej.'
                    : 'Niedostępne: Lobby z kilkoma odgałęzieniami.'}
                </span>
              </span>
            </label>
            <label className="flex min-h-8 items-start gap-2 text-sm pointer-coarse:min-h-11">
              <input
                type="radio"
                name="delete-mode"
                className="mt-1 size-4 accent-primary pointer-coarse:size-6"
                checked={mode === 'subtree'}
                onChange={() => setMode('subtree')}
              />
              <span>
                Z całym poddrzewem
                <span className="block text-xs text-muted-foreground">Usuwa też wszystkie piętra poniżej.</span>
              </span>
            </label>
          </fieldset>
        )}
        {impact && (
          <ul className="list-disc pl-5 text-sm" data-testid="delete-impact">
            <li>
              {impact.floors} {pluralPl(impact.floors, 'piętro', 'piętra', 'pięter')}
            </li>
            <li>
              {impact.contents} {pluralPl(impact.contents, 'element zawartości', 'elementy zawartości', 'elementów zawartości')}
            </li>
            <li>
              {impact.devices} {pluralPl(impact.devices, 'powiązane urządzenie', 'powiązane urządzenia', 'powiązanych urządzeń')}
            </li>
            <li>
              {impact.encounterEntries} {pluralPl(impact.encounterEntries, 'wpis w walce', 'wpisy w walce', 'wpisów w walce')}
            </li>
          </ul>
        )}
        <DialogFooter>
          <Button variant="outline" className="pointer-coarse:h-11" onClick={close}>
            Anuluj
          </Button>
          <Button
            variant="destructive"
            className="pointer-coarse:h-11"
            onClick={() => {
              if (!floor) return
              const selected = useNetEditorStore.getState().selectedFloorId
              deleteFloor(floor.id, hasChildren ? mode : 'subtree')
              if (selected === floor.id) useNetEditorStore.getState().selectFloor(null)
              close()
            }}
          >
            Usuń
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Enlarged scan of a card. */
export function CardLightbox() {
  const lightbox = useNetEditorStore((s) => s.lightbox)
  const setLightbox = useNetEditorStore((s) => s.setLightbox)
  return (
    <Dialog open={lightbox !== null} onOpenChange={(o) => !o && setLightbox(null)}>
      <DialogContent className="flex max-h-[92dvh] flex-col sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl tracking-wide uppercase">{lightbox?.title}</DialogTitle>
          <DialogDescription className="sr-only">Powiększony skan karty</DialogDescription>
        </DialogHeader>
        {lightbox && (
          <img
            src={lightbox.src}
            alt={`Skan karty ${lightbox.title}`}
            className="mx-auto max-h-[75dvh] min-h-0 max-w-full flex-1 object-contain"
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
