import { useEffect, type RefObject } from 'react'
import { currentView, imageFilesFrom, importImageFile } from '../imageImport'
import { screenToWorld } from '../geometry'
import { isTypingTarget } from '../shortcuts'

const DROP_STAGGER_M = 0.5

/** Images dropped onto the canvas (placed at the drop point) or pasted from the system clipboard. */
export function useImageInput(containerRef: RefObject<HTMLDivElement | null>): void {
  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files')

    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
    }

    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      const files = imageFilesFrom(e.dataTransfer?.files)
      if (files.length === 0) {
        // let importImageFile explain why a non-image file is refused
        const first = e.dataTransfer?.files?.[0]
        if (first) void importImageFile(first)
        return
      }
      const rect = el.getBoundingClientRect()
      const view = currentView()
      const base = view
        ? screenToWorld(view, { x: e.clientX - rect.left, y: e.clientY - rect.top })
        : undefined
      void (async () => {
        for (const [i, file] of files.entries()) {
          await importImageFile(
            file,
            base ? { x: base.x + i * DROP_STAGGER_M, y: base.y + i * DROP_STAGGER_M } : undefined,
          )
        }
      })()
    }

    const onPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented || isTypingTarget(e.target)) return
      const files = imageFilesFrom(e.clipboardData?.files)
      if (files.length === 0) return
      e.preventDefault()
      void importImageFile(files[0])
    }

    el.addEventListener('dragover', onDragOver)
    el.addEventListener('drop', onDrop)
    window.addEventListener('paste', onPaste)
    return () => {
      el.removeEventListener('dragover', onDragOver)
      el.removeEventListener('drop', onDrop)
      window.removeEventListener('paste', onPaste)
    }
  }, [containerRef])
}
