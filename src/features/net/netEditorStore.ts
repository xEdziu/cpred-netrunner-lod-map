import { create } from 'zustand'

export type NetPanelTab = 'floor' | 'cards' | 'combat' | 'hints'

/** Ephemeral state of the NET editor (selection, panel); not part of the project, not undoable. */
export interface NetEditorState {
  /** Project + scene the state belongs to; a different one clears the selection. */
  sceneKey: string | null
  selectedFloorId: string | null
  selectedContentId: string | null
  panelTab: NetPanelTab
  /** Side panel as a sheet (below lg). */
  panelOpen: boolean
  /** Floor the delete confirmation is about (null = closed). */
  deleteFloorId: string | null
  /** Scan shown in the lightbox (null = closed). */
  lightbox: { title: string; src: string } | null
  /** Architecture generator dialog. */
  generateOpen: boolean

  selectFloor: (floorId: string | null, contentId?: string | null) => void
  setPanelTab: (tab: NetPanelTab) => void
  setPanelOpen: (open: boolean) => void
  setDeleteFloorId: (id: string | null) => void
  setLightbox: (lightbox: { title: string; src: string } | null) => void
  setGenerateOpen: (open: boolean) => void
  /** Clears everything when `key` differs from the scene the state was built for. */
  bindScene: (key: string) => void
  reset: () => void
}

const initial = {
  sceneKey: null as string | null,
  selectedFloorId: null as string | null,
  selectedContentId: null as string | null,
  panelTab: 'floor' as NetPanelTab,
  panelOpen: false,
  deleteFloorId: null as string | null,
  lightbox: null as { title: string; src: string } | null,
  generateOpen: false,
}

export const useNetEditorStore = create<NetEditorState>()((set) => ({
  ...initial,
  selectFloor: (selectedFloorId, selectedContentId = null) => set({ selectedFloorId, selectedContentId }),
  setPanelTab: (panelTab) => set({ panelTab }),
  setPanelOpen: (panelOpen) => set({ panelOpen }),
  setDeleteFloorId: (deleteFloorId) => set({ deleteFloorId }),
  setLightbox: (lightbox) => set({ lightbox }),
  setGenerateOpen: (generateOpen) => set({ generateOpen }),
  bindScene: (key) => set((s) => (s.sceneKey === key ? s : { ...initial, sceneKey: key })),
  reset: () => set(initial),
}))
