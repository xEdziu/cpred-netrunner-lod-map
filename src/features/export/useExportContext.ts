import { useMemo } from 'react'
import { useEditorStore } from '@/features/map/editorStore'
import { visibleWorldBox } from '@/features/map/geometry'
import { useProjectStore } from '@/store/projectStore'
import type { ExportContext } from './plan'

/** Live inputs of an export: the project, the map view of the active scene and its selection. */
export function useExportContext(): ExportContext | null {
  const project = useProjectStore((s) => s.project)
  const selectedIds = useEditorStore((s) => s.selectedIds)
  const views = useEditorStore((s) => s.views)
  const canvasSize = useEditorStore((s) => s.canvasSize)
  return useMemo(() => {
    if (!project) return null
    const view = views[project.activeSceneId]
    return {
      project,
      viewport: view && canvasSize ? visibleWorldBox(view, canvasSize) : null,
      selectionIds: selectedIds,
    }
  }, [project, selectedIds, views, canvasSize])
}
