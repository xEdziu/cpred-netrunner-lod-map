import type { Scene } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { useEditorStore } from './editorStore'
import type { Point } from './geometry'
import { nudgeDelta, type ArrowKey } from './interaction'
import {
  alignElements,
  copyElements,
  deleteElements,
  duplicateElements,
  moveElements,
  pasteElements,
  reorderElements,
  type AlignMode,
  type ReorderMode,
} from './mapActions'
import { editableIds, selectableIds, selectableElements } from './selection'

/**
 * Selection-aware commands used by the keyboard shortcuts (and later the context menu).
 * They read the stores, honour locks and update the selection.
 */

export function getActiveScene(): Scene | undefined {
  const project = useProjectStore.getState().project
  return project?.scenes.find((s) => s.id === project.activeSceneId)
}

/** Selected ids that may be edited (visible/unlocked layer, unlocked element). */
export function editableSelection(): string[] {
  const scene = getActiveScene()
  if (!scene) return []
  return editableIds(scene.map, useEditorStore.getState().selectedIds)
}

export function deleteSelection(): number {
  const ids = editableSelection()
  if (ids.length === 0) return 0
  const removed = deleteElements(ids)
  useEditorStore.getState().clearSelection()
  return removed
}

export function duplicateSelection(): string[] {
  const scene = getActiveScene()
  const ids = editableSelection()
  if (!scene || ids.length === 0) return []
  const cell = scene.map.grid.metersPerCell
  const created = duplicateElements(ids, { x: cell, y: cell })
  if (created.length > 0) useEditorStore.getState().setSelectedIds(created)
  return created
}

export function copySelection(): number {
  const ids = editableSelection()
  return ids.length === 0 ? 0 : copyElements(ids)
}

export function pasteClipboard(at?: Point): string[] {
  const created = pasteElements(at)
  if (created.length > 0) useEditorStore.getState().setSelectedIds(created)
  return created
}

export function nudgeSelection(key: ArrowKey, shift: boolean): boolean {
  const scene = getActiveScene()
  const ids = editableSelection()
  if (!scene || ids.length === 0) return false
  const d = nudgeDelta(key, shift, scene.map.grid.metersPerCell)
  return moveElements(ids, d.x, d.y)
}

export function reorderSelection(mode: ReorderMode): boolean {
  const ids = editableSelection()
  return ids.length === 0 ? false : reorderElements(ids, mode)
}

export function alignSelection(mode: AlignMode): boolean {
  return alignElements(editableSelection(), mode)
}

/** Selects every selectable element of the active layer. */
export function selectAllOnActiveLayer(): string[] {
  const scene = getActiveScene()
  if (!scene) return []
  const { activeLayerId } = useEditorStore.getState()
  const layer = scene.map.layers.find((l) => l.id === activeLayerId)
  if (!layer) return []
  const ok = selectableIds(scene.map)
  const ids = layer.elements.filter((e) => ok.has(e.id)).map((e) => e.id)
  useEditorStore.getState().setSelectedIds(ids)
  return ids
}

/** Selects every selectable element of the scene. */
export function selectAll(): string[] {
  const scene = getActiveScene()
  if (!scene) return []
  const ids = selectableElements(scene.map).map((x) => x.el.id)
  useEditorStore.getState().setSelectedIds(ids)
  return ids
}
