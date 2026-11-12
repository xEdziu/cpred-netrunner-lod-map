import { useState } from 'react'
import { ArrowDown, ArrowUp, Eye, EyeOff, Lock, LockOpen, Pencil, Plus, Trash2, Unlock } from 'lucide-react'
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
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { countLeaves, flattenElements } from '@/model'
import type { Layer } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { useEditorStore } from '../editorStore'
import {
  addLayer,
  deleteLayer,
  moveLayer,
  renameLayer,
  setLayerLocked,
  setLayerVisible,
  setLocked,
} from '../mapActions'
import { GroupTree } from './GroupTree'
import { pluralPl } from './numberInput'

const ICON_BTN = 'size-8 pointer-coarse:size-11'

function RenameInput({ layer, onDone }: { layer: Layer; onDone: () => void }) {
  const [text, setText] = useState(layer.name)
  const commit = () => {
    if (text.trim() && text.trim() !== layer.name) renameLayer(layer.id, text)
    onDone()
  }
  return (
    <Input
      autoFocus
      aria-label={`Nazwa warstwy „${layer.name}”`}
      className="h-8 pointer-coarse:h-11"
      maxLength={60}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          commit()
        } else if (e.key === 'Escape') {
          e.preventDefault()
          onDone()
        }
      }}
    />
  )
}

interface RowProps {
  layer: Layer
  isActive: boolean
  isTop: boolean
  isBottom: boolean
  isOnly: boolean
  renaming: boolean
  onRename: (on: boolean) => void
  onDelete: () => void
}

function LayerRow({ layer, isActive, isTop, isBottom, isOnly, renaming, onRename, onDelete }: RowProps) {
  const setActiveLayerId = useEditorStore((s) => s.setActiveLayerId)
  // elements inside groups count as well
  const lockedElements = flattenElements({ layers: [layer] })
    .filter((x) => x.el.locked)
    .map((x) => x.el)
  const count = countLeaves(layer.elements)
  return (
    <li
      className={cn('relative flex flex-col gap-1 border-b border-border px-3 py-2', isActive && 'bg-accent text-accent-foreground')}
      aria-current={isActive || undefined}
    >
      {isActive && <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-primary" />}
      {renaming ? (
        <RenameInput layer={layer} onDone={() => onRename(false)} />
      ) : (
        <button
          type="button"
          className="flex min-h-8 w-full items-baseline justify-between gap-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11"
          aria-label={`Aktywna warstwa: ${layer.name}`}
          aria-pressed={isActive}
          onClick={() => setActiveLayerId(layer.id)}
          onDoubleClick={() => onRename(true)}
        >
          <span className={cn('truncate text-sm font-medium', !layer.visible && 'text-muted-foreground line-through')}>
            {layer.name}
          </span>
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
            {count} {pluralPl(count, 'element', 'elementy', 'elementów')}
          </span>
        </button>
      )}
      <div className="flex items-center justify-between">
        <Button
          variant="ghost"
          className={ICON_BTN}
          aria-label={layer.visible ? `Ukryj warstwę ${layer.name}` : `Pokaż warstwę ${layer.name}`}
          aria-pressed={layer.visible}
          title={layer.visible ? 'Ukryj warstwę' : 'Pokaż warstwę'}
          onClick={() => setLayerVisible(layer.id, !layer.visible)}
        >
          {layer.visible ? <Eye /> : <EyeOff />}
        </Button>
        <Button
          variant="ghost"
          className={ICON_BTN}
          aria-label={layer.locked ? `Odblokuj warstwę ${layer.name}` : `Zablokuj warstwę ${layer.name}`}
          aria-pressed={layer.locked}
          title={layer.locked ? 'Odblokuj warstwę' : 'Zablokuj warstwę'}
          onClick={() => setLayerLocked(layer.id, !layer.locked)}
        >
          {layer.locked ? <Lock /> : <LockOpen />}
        </Button>
        <Button
          variant="ghost"
          className={ICON_BTN}
          aria-label={`Przenieś warstwę ${layer.name} wyżej`}
          title="Wyżej (bliżej przodu)"
          disabled={isTop}
          onClick={() => moveLayer(layer.id, 'up')}
        >
          <ArrowUp />
        </Button>
        <Button
          variant="ghost"
          className={ICON_BTN}
          aria-label={`Przenieś warstwę ${layer.name} niżej`}
          title="Niżej (bliżej tła)"
          disabled={isBottom}
          onClick={() => moveLayer(layer.id, 'down')}
        >
          <ArrowDown />
        </Button>
        <Button
          variant="ghost"
          className={ICON_BTN}
          aria-label={`Zmień nazwę warstwy ${layer.name}`}
          title="Zmień nazwę"
          onClick={() => onRename(true)}
        >
          <Pencil />
        </Button>
        <Button
          variant="ghost"
          className={ICON_BTN}
          aria-label={`Usuń warstwę ${layer.name}`}
          title={isOnly ? 'Nie można usunąć ostatniej warstwy' : 'Usuń warstwę'}
          disabled={isOnly}
          onClick={onDelete}
        >
          <Trash2 />
        </Button>
      </div>
      {lockedElements.length > 0 && (
        <Button
          variant="outline"
          size="sm"
          className="h-7 justify-start pointer-coarse:h-11"
          onClick={() =>
            setLocked(
              lockedElements.map((e) => e.id),
              false,
            )
          }
        >
          <Unlock data-icon="inline-start" />
          Odblokuj elementy ({lockedElements.length})
        </Button>
      )}
      <GroupTree layer={layer} />
    </li>
  )
}

/** Layer list, top = front. */
export function LayersPanel() {
  const layers = useProjectStore((s) => {
    const p = s.project
    return p?.scenes.find((sc) => sc.id === p.activeSceneId)?.map.layers
  })
  const activeLayerId = useEditorStore((s) => s.activeLayerId)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<Layer | null>(null)
  if (!layers) return null

  const ordered = [...layers].reverse()
  const remove = (layer: Layer) => {
    deleteLayer(layer.id)
    setPendingDelete(null)
  }
  const add = () => {
    const id = addLayer()
    if (id) useEditorStore.getState().setActiveLayerId(id)
  }

  return (
    <div>
      <div className="border-b border-border p-3">
        <Button variant="secondary" className="h-8 w-full pointer-coarse:h-11" onClick={add}>
          <Plus data-icon="inline-start" />
          Dodaj warstwę
        </Button>
      </div>
      <ul aria-label="Warstwy mapy">
        {ordered.map((layer, i) => (
          <LayerRow
            key={layer.id}
            layer={layer}
            isActive={layer.id === activeLayerId}
            isTop={i === 0}
            isBottom={i === ordered.length - 1}
            isOnly={layers.length <= 1}
            renaming={renamingId === layer.id}
            onRename={(on) => setRenamingId(on ? layer.id : null)}
            onDelete={() => (layer.elements.length > 0 ? setPendingDelete(layer) : remove(layer))}
          />
        ))}
      </ul>
      <AlertDialog open={pendingDelete !== null} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Usunąć warstwę „{pendingDelete?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              Razem z warstwą zostanie usuniętych {pendingDelete ? countLeaves(pendingDelete.elements) : 0}{' '}
              {pluralPl(pendingDelete ? countLeaves(pendingDelete.elements) : 0, 'element', 'elementy', 'elementów')}. Możesz to cofnąć
              (Ctrl+Z).
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Anuluj</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => pendingDelete && remove(pendingDelete)}>
              Usuń warstwę
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
