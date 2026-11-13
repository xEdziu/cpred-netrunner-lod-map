import { create } from 'zustand'

export type AppView = 'mapa' | 'siec' | 'cyberdeck'

/** Which top-level tab is shown. Ephemeral (not saved); lets features jump between Mapa and Sieć. */
interface ViewState {
  view: AppView
  setView: (view: AppView) => void
}

export const useViewStore = create<ViewState>()((set) => ({
  view: 'mapa',
  setView: (view) => set({ view }),
}))
