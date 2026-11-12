import { useState } from 'react'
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
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { MAX_NAME_LENGTH } from './ProjectNameField'

interface SceneRef {
  id: string
  name: string
}

interface RenameSceneDialogProps {
  scene: SceneRef | null
  onRename: (id: string, name: string) => void
  onClose: () => void
}

export function RenameSceneDialog({ scene, onRename, onClose }: RenameSceneDialogProps) {
  return (
    <Dialog open={scene !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        {scene && <RenameForm key={scene.id} scene={scene} onRename={onRename} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  )
}

function RenameForm({
  scene,
  onRename,
  onClose,
}: {
  scene: SceneRef
  onRename: (id: string, name: string) => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState(scene.name)
  const blank = draft.trim() === ''
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (blank) return
        if (draft.trim() !== scene.name) onRename(scene.id, draft.trim())
        onClose()
      }}
    >
      <DialogHeader>
        <DialogTitle className="font-heading text-xl tracking-wide uppercase">
          Zmień nazwę sceny
        </DialogTitle>
      </DialogHeader>
      <Input
        autoFocus
        aria-label="Nazwa sceny"
        aria-invalid={blank}
        maxLength={MAX_NAME_LENGTH}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.currentTarget.select()}
        className="h-8 pointer-coarse:h-11"
      />
      <DialogFooter>
        <Button type="button" variant="outline" className="h-8 pointer-coarse:h-11" onClick={onClose}>
          Anuluj
        </Button>
        <Button type="submit" className="h-8 pointer-coarse:h-11" disabled={blank}>
          Zapisz
        </Button>
      </DialogFooter>
    </form>
  )
}

interface DeleteSceneDialogProps {
  scene: SceneRef | null
  onDelete: (id: string) => void
  onClose: () => void
}

export function DeleteSceneDialog({ scene, onDelete, onClose }: DeleteSceneDialogProps) {
  return (
    <AlertDialog open={scene !== null} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Usunąć scenę?</AlertDialogTitle>
          <AlertDialogDescription>
            Usunąć scenę „{scene?.name}”? Możesz to cofnąć skrótem Ctrl+Z.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="h-8 pointer-coarse:h-11">Anuluj</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            className="h-8 pointer-coarse:h-11"
            onClick={() => scene && onDelete(scene.id)}
          >
            Usuń
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
