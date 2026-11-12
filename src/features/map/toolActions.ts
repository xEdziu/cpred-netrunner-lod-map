import { useEditorStore, type Tool } from './editorStore'
import { openImagePicker } from './imageImport'

/** Picks a tool. „Obraz” is an action rather than a mode: it opens the file picker at once. */
export function chooseTool(tool: Tool): void {
  if (tool === 'image') {
    openImagePicker()
    return
  }
  useEditorStore.getState().setTool(tool)
}
