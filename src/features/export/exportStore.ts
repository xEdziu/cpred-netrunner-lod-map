import { create } from 'zustand'
import { DEFAULT_SETTINGS, type ExportSettings } from './settings'

type OpenOptions = Partial<Pick<ExportSettings, 'view' | 'range' | 'sceneId'>>

interface ExportState {
  open: boolean
  /** Remembered for the session (not part of the project, not undoable). */
  settings: ExportSettings
  openDialog: (options?: OpenOptions) => void
  closeDialog: () => void
  patch: (patch: Partial<ExportSettings>) => void
}

export const useExportStore = create<ExportState>((set) => ({
  open: false,
  settings: DEFAULT_SETTINGS,
  // layers, scene and file name belong to a scene, so each opening starts from the defaults for them
  openDialog: (options = {}) =>
    set((s) => ({
      open: true,
      settings: { ...s.settings, sceneId: null, layerIds: null, fileName: null, ...options },
    })),
  closeDialog: () => set({ open: false }),
  patch: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
}))
