import { useEffect, useState } from 'react'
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { listProjects } from '@/storage/db'
import type { ProjectSummary } from '@/storage/db'
import { useProjectStore } from '@/store/projectStore'

const dateFormat = new Intl.DateTimeFormat('pl-PL', { dateStyle: 'short', timeStyle: 'short' })

function formatUpdatedAt(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : dateFormat.format(date)
}

interface ProjectsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function ProjectsDialog({ open, onOpenChange }: ProjectsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85dvh] flex-col sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl tracking-wide uppercase">Projekty</DialogTitle>
          <DialogDescription>Projekty zapisane w tej przeglądarce.</DialogDescription>
        </DialogHeader>
        <ProjectsList onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

/** Mounted together with the dialog content, so the list is re-read on every open. */
function ProjectsList({ onClose }: { onClose: () => void }) {
  const currentId = useProjectStore((s) => s.project?.id)
  const [items, setItems] = useState<ProjectSummary[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<ProjectSummary | null>(null)

  const refresh = async (): Promise<void> => {
    try {
      setItems(await listProjects())
      setFailed(false)
    } catch (error) {
      console.error('Nie udało się wczytać listy projektów', error)
      setFailed(true)
    }
  }

  useEffect(() => {
    let cancelled = false
    listProjects().then(
      (list) => {
        if (!cancelled) setItems(list)
      },
      (error: unknown) => {
        console.error('Nie udało się wczytać listy projektów', error)
        if (!cancelled) setFailed(true)
      },
    )
    return () => {
      cancelled = true
    }
  }, [])

  const open = async (id: string): Promise<void> => {
    if (await useProjectStore.getState().openProject(id)) onClose()
  }

  const confirmDelete = async (): Promise<void> => {
    if (!pendingDelete) return
    const id = pendingDelete.id
    setPendingDelete(null)
    await useProjectStore.getState().deleteProject(id)
    await refresh()
  }

  return (
    <>
      <div className="-mx-4 min-h-0 flex-1 overflow-y-auto border-y">
        {failed ? (
          <p className="p-4 text-sm">Nie udało się wczytać listy projektów.</p>
        ) : items === null ? (
          <p className="p-4 text-sm text-muted-foreground">Wczytywanie…</p>
        ) : items.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">Brak zapisanych projektów.</p>
        ) : (
          <ul className="divide-y">
            {items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                <div className="min-w-0 flex-1 basis-40">
                  <p className="truncate font-medium">{item.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {formatUpdatedAt(item.updatedAt)}
                    {item.id === currentId && (
                      <span className="ml-2 border border-foreground px-1.5 font-heading text-xs tracking-wide text-foreground uppercase">
                        otwarty
                      </span>
                    )}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    className="h-8 px-3 pointer-coarse:h-11 pointer-coarse:px-4"
                    disabled={item.id === currentId}
                    aria-label={`Otwórz projekt ${item.name}`}
                    onClick={() => void open(item.id)}
                  >
                    Otwórz
                  </Button>
                  <Button
                    variant="destructive"
                    className="h-8 px-3 pointer-coarse:h-11 pointer-coarse:px-4"
                    aria-label={`Usuń projekt ${item.name}`}
                    onClick={() => setPendingDelete(item)}
                  >
                    Usuń
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <AlertDialog open={pendingDelete !== null} onOpenChange={(o) => !o && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Usunąć projekt?</AlertDialogTitle>
            <AlertDialogDescription>
              Usunąć projekt „{pendingDelete?.name}”? Tej operacji nie można cofnąć. Wyeksportuj go
              wcześniej, jeśli chcesz zachować kopię.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-8 pointer-coarse:h-11">Anuluj</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              className="h-8 pointer-coarse:h-11"
              onClick={() => void confirmDelete()}
            >
              Usuń
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
