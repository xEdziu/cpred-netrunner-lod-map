import { toast } from 'sonner'
import type { LibraryObject } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { useEditorStore } from '../map/editorStore'
import type { Point } from '../map/geometry'
import { viewportCentre } from '../map/imageImport'
import { insertLibraryObject } from '../map/mapActions'

/** Selection-aware commands of the object library (insert, „Dodaj do biblioteki…”). */

export const NO_PLACE_MESSAGE = 'Nie można wstawić obiektu: brak widocznej, odblokowanej warstwy'

/**
 * Inserts the object at `at` (default: the middle of the viewport), selects it and tells the GM.
 * `bypassSnap` (Ctrl/Alt held on drop) places it exactly at `at`.
 */
export function insertObject(object: LibraryObject, at?: Point, bypassSnap = false): string[] {
  if (!useProjectStore.getState().project) return []
  const ids = insertLibraryObject(object, at ?? viewportCentre(), bypassSnap)
  if (ids.length === 0) {
    toast.error(NO_PLACE_MESSAGE)
    return []
  }
  const editor = useEditorStore.getState()
  editor.setSelectedIds(ids)
  editor.setTool('select')
  toast.success(`Wstawiono ${object.name}`)
  return ids
}

/** Opens the „Dodaj do biblioteki” dialog for the ids (reading only, so locked elements are fine). */
export function openAddToLibrary(ids: readonly string[]): boolean {
  const editor = useEditorStore.getState()
  if (ids.length === 0) return false
  editor.setLibrarySaveIds([...ids])
  return true
}

/** Same for the current selection. */
export function addSelectionToLibrary(): boolean {
  return openAddToLibrary(useEditorStore.getState().selectedIds)
}
