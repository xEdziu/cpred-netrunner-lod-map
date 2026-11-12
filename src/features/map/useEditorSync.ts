import { useEffect } from 'react'
import type { Project } from '@/model'
import { useEditorStore } from './editorStore'
import { allElementIds, resolveActiveLayerId } from './selection'

/**
 * Keeps the ephemeral editor state consistent with the project: selection and active layer reset
 * when the project or scene changes, selected ids that vanished (undo, delete) are pruned and the
 * active layer always points at an existing layer.
 */
export function useEditorSync(project: Project | null): void {
  const projectId = project?.id
  const scene = project?.scenes.find((s) => s.id === project.activeSceneId)
  const sceneId = scene?.id
  const map = scene?.map

  useEffect(() => {
    const editor = useEditorStore.getState()
    editor.clearSelection()
    editor.setActiveLayerId(null)
    editor.setDraft(null)
    editor.setTextEdit(null)
    editor.setDamageTargetId(null)
  }, [projectId, sceneId])

  useEffect(() => {
    if (!map) return
    const editor = useEditorStore.getState()
    editor.pruneSelection(allElementIds(map))
    const active = resolveActiveLayerId(map, editor.activeLayerId)
    if (active !== editor.activeLayerId) editor.setActiveLayerId(active)
  }, [map])
}
