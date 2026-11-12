import { create } from 'zustand'
import type { View } from './geometry'

export type Tool = 'select' | 'hand'

/** Ephemeral editor UI state: never persisted, never part of undo history. */
export interface EditorState {
  tool: Tool
  selectedIds: string[]
  activeLayerId: string | null
  /** Last view per scene id. */
  views: Record<string, View>

  setTool: (tool: Tool) => void
  setSelectedIds: (ids: string[]) => void
  setActiveLayerId: (id: string | null) => void
  /** Stored view for a scene, or undefined when never set (caller fits to content). */
  getView: (sceneId: string) => View | undefined
  setView: (sceneId: string, view: View) => void
  reset: () => void
}

const initial = {
  tool: 'select' as Tool,
  selectedIds: [] as string[],
  activeLayerId: null as string | null,
  views: {} as Record<string, View>,
}

export const useEditorStore = create<EditorState>()((set, get) => ({
  ...initial,
  setTool: (tool) => set({ tool }),
  setSelectedIds: (selectedIds) => set({ selectedIds }),
  setActiveLayerId: (activeLayerId) => set({ activeLayerId }),
  getView: (sceneId) => get().views[sceneId],
  setView: (sceneId, view) => set((s) => ({ views: { ...s.views, [sceneId]: view } })),
  reset: () => set({ ...initial, views: {} }),
}))
