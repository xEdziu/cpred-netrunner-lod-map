import { useEffect } from 'react'
import type { Project } from '@/model'
import { useEditorStore } from './editorStore'
import { allElementIds, resolveActiveLayerId, validScope } from './selection'

/**
 * Keeps the ephemeral editor state consistent with the project: selection and active layer reset
 * when the project or scene changes, selected ids that vanished (undo, delete) are pruned and the
 * active layer always points at an existing layer. Coming back to the map tab (a remount) keeps
 * the state of the same project and scene, so another tab can leave a selection behind.
 */
let lastKey: string | null = null

export function useEditorSync(project: Project | null): void {
  const projectId = project?.id
  const scene = project?.scenes.find((s) => s.id === project.activeSceneId)
  const sceneId = scene?.id
  const map = scene?.map

  useEffect(() => {
    const key = `${projectId}/${sceneId}`
    const same = key === lastKey
    lastKey = key
    if (same) return
    const editor = useEditorStore.getState()
    editor.clearSelection()
    editor.setGroupScope([])
    editor.setRenamingGroupId(null)
    editor.setActiveLayerId(null)
    editor.setDraft(null)
    editor.setTextEdit(null)
    editor.setDamageTargetId(null)
  }, [projectId, sceneId])

  useEffect(() => {
    if (!map) return
    const editor = useEditorStore.getState()
    // a group that vanished (undo, delete, ungroup) or got locked ends the editing inside it
    editor.setGroupScope(validScope(map, editor.groupScope))
    const fresh = useEditorStore.getState()
    fresh.pruneSelection(allElementIds(map))
    if (fresh.renamingGroupId && !allElementIds(map).has(fresh.renamingGroupId)) fresh.setRenamingGroupId(null)
    const active = resolveActiveLayerId(map, editor.activeLayerId)
    if (active !== editor.activeLayerId) editor.setActiveLayerId(active)
  }, [map])
}
