import { create } from 'zustand'

/** Whether the "Skróty i pomoc" screen is open. Ephemeral. */
interface HelpState {
  open: boolean
  setOpen: (open: boolean) => void
}

export const useHelpStore = create<HelpState>()((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}))
