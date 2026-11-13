import { useEffect, type RefObject } from 'react'
import { useObjectLibraryStore } from '@/store/objectLibraryStore'
import { currentView } from '../map/imageImport'
import { screenToWorld } from '../map/geometry'
import { isSnapBypass } from '../map/interaction'
import { insertObject } from './objectCommands'

/** MIME type the library panel puts on a dragged object (its id). */
export const OBJECT_DRAG_TYPE = 'application/x-cpred-object'

/** Library objects dragged from the side panel and dropped onto the canvas: inserted at the drop point. */
export function useObjectDrop(containerRef: RefObject<HTMLDivElement | null>): void {
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const isObject = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes(OBJECT_DRAG_TYPE)

    const onDragOver = (e: DragEvent) => {
      if (!isObject(e)) return
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
    }

    const onDrop = (e: DragEvent) => {
      if (!isObject(e)) return
      e.preventDefault()
      const id = e.dataTransfer?.getData(OBJECT_DRAG_TYPE)
      const object = useObjectLibraryStore.getState().objects.find((o) => o.id === id)
      if (!object) return
      const rect = el.getBoundingClientRect()
      const view = currentView()
      insertObject(
        object,
        view ? screenToWorld(view, { x: e.clientX - rect.left, y: e.clientY - rect.top }) : undefined,
        isSnapBypass(e),
      )
    }

    el.addEventListener('dragover', onDragOver)
    el.addEventListener('drop', onDrop)
    return () => {
      el.removeEventListener('dragover', onDragOver)
      el.removeEventListener('drop', onDrop)
    }
  }, [containerRef])
}
