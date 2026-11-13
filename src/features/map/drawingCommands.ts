import { createAccessPoint, createDevice, flattenElements, resolveArchetype, type DeviceKind, type MapElement } from '@/model'
import { toast } from 'sonner'
import { buildText } from './drawing'
import { useEditorStore, type TextEdit } from './editorStore'
import { NO_LAYER_MESSAGE } from './imageMessages'
import { addElement, updateElements } from './mapActions'
import { getActiveScene } from './mapCommands'
import { pickInsertTarget } from './selection'
import { createTokenFromArchetype, placementPoint } from './tokens'
import { useProjectStore } from '@/store/projectStore'

/** Store-aware glue of the drawing tools (one gesture = one project update). */

/** Layer new content goes to, or null (with a toast) when every layer is locked or hidden. */
export function requireEditableLayer(insertType?: MapElement['type']): {
  sceneId: string
  layerId: string
  /** Group the editor is inside: new content goes into it. */
  parentId: string | null
  background: string
} | null {
  const scene = getActiveScene()
  const editor = useEditorStore.getState()
  const target = scene ? pickInsertTarget(scene.map, editor.activeLayerId, editor.groupScope, insertType) : null
  if (!scene || !target) {
    toast.error(NO_LAYER_MESSAGE)
    return null
  }
  return { sceneId: scene.id, layerId: target.layerId, parentId: target.parentId, background: scene.map.background }
}

/**
 * Adds a finished element to the active layer, selects it and returns to the select tool
 * (unless `keepTool`, used by the token tool to place several in a row).
 */
export function commitNewElement(
  element: MapElement | null,
  options: { position?: 'top' | 'bottom'; keepTool?: boolean } = {},
): string | null {
  if (!element) return null
  const target = requireEditableLayer(element.type)
  if (!target) return null
  const id = addElement(target.sceneId, target.layerId, element, options.position ?? 'top', target.parentId)
  if (!id) return null
  const editor = useEditorStore.getState()
  editor.setSelectedIds([id])
  if (!options.keepTool) editor.setTool('select')
  return id
}

/** Finishes the text overlay: new text -> element; existing text -> single text update. */
export function commitTextEdit(edit: TextEdit, text: string): string | null {
  if (text.trim() === '') return null // nothing created / nothing changed
  if (edit.elementId) {
    if (text !== edit.text) updateElements([edit.elementId], () => ({ text: text.slice(0, 2000) }))
    return edit.elementId
  }
  const scene = getActiveScene()
  if (!scene) return null
  return commitNewElement(buildText(text, edit.at, scene.map.background))
}

/** Places a token of the archetype at `at` (cell centre when snapping), numbering its label. */
export function placeToken(archetypeId: string, at: { x: number; y: number }, bypass = false): string | null {
  const scene = getActiveScene()
  const project = useProjectStore.getState().project
  if (!scene || !project) return null
  const archetype = resolveArchetype(project, archetypeId)
  const labels: string[] = []
  // numbering counts tokens inside groups too
  for (const { el } of flattenElements(scene.map)) if (el.type === 'token') labels.push(el.label)
  const grid = scene.map.grid
  const token = createTokenFromArchetype(archetype, {
    at,
    grid: { enabled: grid.snap, cellM: grid.metersPerCell },
    bypass,
    existingLabels: labels,
  })
  return commitNewElement(token, { keepTool: true })
}

/** Where a device / access point lands: the cell centre when snapping, `at` itself with Ctrl / Alt. */
function placementOnGrid(at: { x: number; y: number }, bypass: boolean): { x: number; y: number } | null {
  const scene = getActiveScene()
  if (!scene) return null
  const grid = scene.map.grid
  return placementPoint(at, { enabled: grid.snap, cellM: grid.metersPerCell }, bypass)
}

/** Places an (unlinked) device of the kind at `at`; the tool stays active to place several in a row. */
export function placeDevice(kind: DeviceKind, at: { x: number; y: number }, bypass = false): string | null {
  const point = placementOnGrid(at, bypass)
  return point ? commitNewElement(createDevice({ kind, ...point }), { keepTool: true }) : null
}

/** Places an access point with the range at `at`. */
export function placeAccessPoint(rangeM: 6 | 8, at: { x: number; y: number }, bypass = false): string | null {
  const point = placementOnGrid(at, bypass)
  return point ? commitNewElement(createAccessPoint({ rangeM, ...point }), { keepTool: true }) : null
}
