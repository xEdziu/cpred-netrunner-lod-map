import { useState } from 'react'
import { OBJECT_NAME_MAX } from '@/model'
import type { LibraryObject } from '@/model'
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
import { normalizeTags, objectNameError } from '../objectLogic'
import { TagsField } from './TagsField'

const titleClass = 'font-heading text-xl tracking-wide uppercase'
const btn = 'h-8 pointer-coarse:h-11'

export function DeleteObjectDialog({
  object,
  onCancel,
  onConfirm,
}: {
  object: LibraryObject | null
  onCancel: () => void
  onConfirm: (object: LibraryObject) => void
}) {
  return (
    <AlertDialog open={object !== null} onOpenChange={(o) => !o && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className={titleClass}>Usunąć obiekt?</AlertDialogTitle>
          <AlertDialogDescription>
            Obiekt „{object?.name}” zostanie usunięty z biblioteki. Obiekty już wstawione na mapy zostają. Tej operacji
            nie można cofnąć.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className={btn}>Anuluj</AlertDialogCancel>
          <AlertDialogAction className={btn} onClick={() => object && onConfirm(object)}>
            Usuń
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** „Zmień nazwę / tagi”. */
export function EditObjectDialog({
  object,
  onClose,
  onSave,
}: {
  object: LibraryObject | null
  onClose: () => void
  onSave: (object: LibraryObject, changes: { name: string; tags: string[] }) => void
}) {
  return (
    <Dialog open={object !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] gap-3 overflow-y-auto sm:max-w-md">
        {object && <EditBody key={object.id} object={object} onClose={onClose} onSave={onSave} />}
      </DialogContent>
    </Dialog>
  )
}

function EditBody({
  object,
  onClose,
  onSave,
}: {
  object: LibraryObject
  onClose: () => void
  onSave: (object: LibraryObject, changes: { name: string; tags: string[] }) => void
}) {
  const [name, setName] = useState(object.name)
  const [tags, setTags] = useState<string[]>(object.tags)
  const [tagText, setTagText] = useState('')
  const error = objectNameError(name)

  const finalTags = (): string[] => normalizeTags([...tags, ...tagText.split(',')])

  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (error) return
        onSave(object, { name: name.trim(), tags: finalTags() })
      }}
    >
      <DialogHeader>
        <DialogTitle className={titleClass}>Zmień nazwę / tagi</DialogTitle>
        <DialogDescription>Zmiana dotyczy tylko biblioteki; obiekty już wstawione na mapy się nie zmienią.</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-1">
        <label htmlFor="edit-object-name" className="text-xs font-medium text-muted-foreground">
          Nazwa
        </label>
        <Input
          id="edit-object-name"
          className="pointer-coarse:h-11"
          maxLength={OBJECT_NAME_MAX}
          value={name}
          autoFocus
          aria-invalid={error !== null || undefined}
          onChange={(e) => setName(e.target.value)}
        />
        {error && name !== '' && <p className="text-xs text-foreground">{error}</p>}
      </div>
      <TagsField id="edit-object-tags" tags={tags} onChange={setTags} pending={tagText} onPendingChange={setTagText} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" className="pointer-coarse:h-11" onClick={onClose}>
          Anuluj
        </Button>
        <Button type="submit" className="pointer-coarse:h-11" disabled={error !== null}>
          Zapisz
        </Button>
      </div>
    </form>
  )
}
