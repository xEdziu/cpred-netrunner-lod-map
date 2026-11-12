import { resolveArchetype, type MapElement } from '@/model'
import { toast } from 'sonner'
import { buildText } from './drawing'
import { useEditorStore, type TextEdit } from './editorStore'
import { NO_LAYER_MESSAGE } from './imageMessages'
import { addElement, updateElements } from './mapActions'
import { getActiveScene } from './mapCommands'
import { pickEditableLayerId } from './selection'
import { buildToken } from './tokens'
import { useProjectStore } from '@/store/projectStore'

/** Store-aware glue of the drawing tools (one gesture = one project update). */

/** Layer new content goes to, or null (with a toast) when every layer is locked or hidden. */
export function requireEditableLayer(): { sceneId: string; layerId: string; background: string } | null {
  const scene = getActiveScene()
  const layerId = scene ? pickEditableLayerId(scene.map, useEditorStore.getState().activeLayerId) : null
  if (!scene || !layerId) {
    toast.error(NO_LAYER_MESSAGE)
    return null
  }
  return { sceneId: scene.id, layerId, background: scene.map.background }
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
  const target = requireEditableLayer()
  if (!target) return null
  const id = addElement(target.sceneId, target.layerId, element, options.position ?? 'top')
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
  for (const layer of scene.map.layers) {
    for (const el of layer.elements) if (el.type === 'token') labels.push(el.label)
  }
  const grid = scene.map.grid
  const token = buildToken({
    archetypeId: archetype.id,
    archetypeName: archetype.name,
    at,
    grid: { enabled: grid.snap, cellM: grid.metersPerCell },
    bypass,
    existingLabels: labels,
  })
  return commitNewElement(token, { keepTool: true })
}
