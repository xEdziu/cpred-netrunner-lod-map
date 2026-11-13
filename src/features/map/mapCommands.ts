import type { CompoundOp, Scene } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { useEditorStore } from './editorStore'
import type { Point } from './geometry'
import { nudgeDelta, type ArrowKey } from './interaction'
import {
  alignElements,
  copyElements,
  createCompound,
  deleteElements,
  duplicateElements,
  flattenCompounds,
  groupElements,
  moveElements,
  pasteElements,
  reorderElements,
  setCompoundOp,
  ungroupElements,
  type AlignMode,
  type ReorderMode,
} from './mapActions'
import { editableIds, selectableElements } from './selection'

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

/** Groups the selected elements (>= 2 editable) into one group and selects it; returns its id. */
export function groupSelection(): string | null {
  const ids = editableSelection()
  if (ids.length < 2) return null
  const id = groupElements(ids)
  if (id) useEditorStore.getState().setSelectedIds([id])
  return id
}

/** Combines the selected shapes (>= 2 editable) with a boolean operation; selects the new compound. */
export function combineSelection(op: CompoundOp): string | null {
  const ids = editableSelection()
  if (ids.length < 2) return null
  const id = createCompound(ids, op)
  if (id) useEditorStore.getState().setSelectedIds([id])
  return id
}

/** Switches the operation of the selected compounds. */
export function changeCompoundOp(op: CompoundOp): boolean {
  return setCompoundOp(editableSelection(), op)
}

/** Bakes the selected compounds into static shapes and selects the result. */
export function flattenSelection(): string[] {
  const ids = editableSelection()
  if (ids.length === 0) return []
  const created = flattenCompounds(ids)
  if (created.length > 0) useEditorStore.getState().setSelectedIds(created)
  return created
}

/** Dissolves the selected groups and selects their children; returns the children ids. */
export function ungroupSelection(): string[] {
  const ids = editableSelection()
  if (ids.length === 0) return []
  const freed = ungroupElements(ids)
  if (freed.length > 0) useEditorStore.getState().setSelectedIds(freed)
  return freed
}

/** Selects every selectable element of the active layer (or of the entered group). */
export function selectAllOnActiveLayer(): string[] {
  const scene = getActiveScene()
  if (!scene) return []
  const { activeLayerId, groupScope } = useEditorStore.getState()
  // inside a group: its children; otherwise the top-level elements of the active layer
  const ids = selectableElements(scene.map, groupScope)
    .filter((x) => groupScope.length > 0 || x.layer.id === activeLayerId)
    .map((x) => x.el.id)
  if (groupScope.length === 0 && !scene.map.layers.some((l) => l.id === activeLayerId)) return []
  useEditorStore.getState().setSelectedIds(ids)
  return ids
}

/** Selects every selectable element of the scene. */
export function selectAll(): string[] {
  const scene = getActiveScene()
  if (!scene) return []
  const ids = selectableElements(scene.map, useEditorStore.getState().groupScope).map((x) => x.el.id)
  useEditorStore.getState().setSelectedIds(ids)
  return ids
}
