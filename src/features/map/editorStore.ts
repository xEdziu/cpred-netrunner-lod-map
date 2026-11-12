import { create } from 'zustand'
import type { MapElement } from '@/model'
import type { View } from './geometry'

export type Tool = 'select' | 'hand'
export type PanelTab = 'properties' | 'layers'

/** Internal copy buffer (not the system clipboard). */
export interface Clipboard {
  elements: MapElement[]
  /** How many times it was pasted already; each paste shifts by one more grid cell. */
  pasteCount: number
}

/** Ephemeral editor UI state: never persisted, never part of undo history. */
export interface EditorState {
  tool: Tool
  selectedIds: string[]
  activeLayerId: string | null
  /** Last view per scene id. */
  views: Record<string, View>
  clipboard: Clipboard | null
  /** Side panel as a sheet (below lg). */
  panelOpen: boolean
  panelTab: PanelTab

  setTool: (tool: Tool) => void
  setSelectedIds: (ids: string[]) => void
  /** Adds the id when absent, removes it when present. */
  toggleSelected: (id: string) => void
  clearSelection: () => void
  /** Drops selected ids that are not in `valid`; keeps the same array when nothing changed. */
  pruneSelection: (valid: ReadonlySet<string>) => void
  setActiveLayerId: (id: string | null) => void
  /** Stored view for a scene, or undefined when never set (caller fits to content). */
  getView: (sceneId: string) => View | undefined
  setView: (sceneId: string, view: View) => void
  setClipboard: (clipboard: Clipboard | null) => void
  bumpPasteCount: () => void
  setPanelOpen: (open: boolean) => void
  setPanelTab: (tab: PanelTab) => void
  reset: () => void
}

const initial = {
  tool: 'select' as Tool,
  selectedIds: [] as string[],
  activeLayerId: null as string | null,
  views: {} as Record<string, View>,
  clipboard: null as Clipboard | null,
  panelOpen: false,
  panelTab: 'properties' as PanelTab,
}

export const useEditorStore = create<EditorState>()((set, get) => ({
  ...initial,
  setTool: (tool) => set({ tool }),
  setSelectedIds: (selectedIds) => set({ selectedIds }),
  toggleSelected: (id) =>
    set((s) => ({
      selectedIds: s.selectedIds.includes(id) ? s.selectedIds.filter((x) => x !== id) : [...s.selectedIds, id],
    })),
  clearSelection: () => {
    if (get().selectedIds.length > 0) set({ selectedIds: [] })
  },
  pruneSelection: (valid) => {
    const current = get().selectedIds
    const next = current.filter((id) => valid.has(id))
    if (next.length !== current.length) set({ selectedIds: next })
  },
  setActiveLayerId: (activeLayerId) => set({ activeLayerId }),
  getView: (sceneId) => get().views[sceneId],
  setView: (sceneId, view) => set((s) => ({ views: { ...s.views, [sceneId]: view } })),
  setClipboard: (clipboard) => set({ clipboard }),
  bumpPasteCount: () =>
    set((s) => (s.clipboard ? { clipboard: { ...s.clipboard, pasteCount: s.clipboard.pasteCount + 1 } } : s)),
  setPanelOpen: (panelOpen) => set({ panelOpen }),
  setPanelTab: (panelTab) => set({ panelTab }),
  reset: () => set({ ...initial, views: {} }),
}))
