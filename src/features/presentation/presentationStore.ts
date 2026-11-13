import { create } from 'zustand'

/** Preview target: every player, or one player token (its id). */
export type PreviewTarget = 'all' | (string & {})
export type PreviewMode = 'overlay' | 'full'

/** Ephemeral GM-side state of the presentation: never saved, never in the undo history. */
interface PresentationState {
  /** Stop publishing: the players keep the last picture they got. */
  frozen: boolean
  /** Scene shown to the players; null = the active scene. */
  presentedSceneId: string | null
  previewTarget: PreviewTarget
  previewMode: PreviewMode
  panelOpen: boolean
  /** The GM's laser is on (touch / button; hold Shift+L on a keyboard). */
  laserOn: boolean
  setFrozen: (frozen: boolean) => void
  setPresentedSceneId: (id: string | null) => void
  setPreviewTarget: (target: PreviewTarget) => void
  setPreviewMode: (mode: PreviewMode) => void
  setPanelOpen: (open: boolean) => void
  setLaserOn: (on: boolean) => void
  reset: () => void
}

const initial = {
  frozen: false,
  presentedSceneId: null as string | null,
  previewTarget: 'all' as PreviewTarget,
  previewMode: 'overlay' as PreviewMode,
  panelOpen: false,
  laserOn: false,
}

export const usePresentationStore = create<PresentationState>()((set) => ({
  ...initial,
  setFrozen: (frozen) => set({ frozen }),
  setPresentedSceneId: (presentedSceneId) => set({ presentedSceneId }),
  setPreviewTarget: (previewTarget) => set({ previewTarget }),
  setPreviewMode: (previewMode) => set({ previewMode }),
  setPanelOpen: (panelOpen) => set({ panelOpen }),
  setLaserOn: (laserOn) => set({ laserOn }),
  reset: () => set({ ...initial }),
}))
