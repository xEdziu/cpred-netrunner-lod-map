import type { StoreApi } from 'zustand'
import type { Project } from '@/model'
import * as db from '@/storage/db'
import { deletedProjectIds } from './projectStore'
import type { ProjectState } from './projectStore'

export const CHANNEL_NAME = 'cpred-netmap'

export interface SavedMessage {
  type: 'saved'
  projectId: string
  updatedAt: string
}

export interface AutosaveOptions {
  delayMs?: number
}

export function startAutosave(
  store: StoreApi<ProjectState>,
  { delayMs = 400 }: AutosaveOptions = {},
): () => void {
  let pending: Project | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let inFlight = 0
  let chain: Promise<void> = Promise.resolve()

  const channel =
    typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL_NAME)

  const write = async (project: Project): Promise<void> => {
    try {
      if (!deletedProjectIds.has(project.id)) {
        await db.saveProject(project)
        await db.setLastProjectId(project.id)
        const message: SavedMessage = {
          type: 'saved',
          projectId: project.id,
          updatedAt: project.updatedAt,
        }
        channel?.postMessage(message)
      }
      inFlight -= 1
      if (inFlight === 0 && pending === null) store.setState({ saveState: 'saved' })
    } catch (error) {
      inFlight -= 1
      console.error('Nie udało się zapisać projektu', error)
      store.setState({ saveState: 'error' })
    }
  }

  const flush = (): void => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
    if (!pending) return
    const project = pending
    pending = null
    inFlight += 1
    store.setState({ saveState: 'saving' })
    chain = chain.then(() => write(project))
  }

  const unsubscribe = store.subscribe((state, prev) => {
    if (state.project === prev.project || !state.project) return
    // switching projects: persist the previous one's pending edits first
    if (pending && pending.id !== state.project.id) flush()
    // loaded/created/imported projects are already in the DB; saving them again
    // would broadcast a false "changed in another tab" signal
    if (state.projectOrigin === 'load') return
    pending = state.project
    if (timer !== null) clearTimeout(timer)
    timer = setTimeout(flush, delayMs)
  })

  const onPageHide = (): void => flush()
  const onVisibility = (): void => {
    if (document.visibilityState === 'hidden') flush()
  }
  window.addEventListener('pagehide', onPageHide)
  document.addEventListener('visibilitychange', onVisibility)

  if (channel) {
    channel.onmessage = (event: MessageEvent<unknown>) => {
      const data = event.data as Partial<SavedMessage> | null
      if (data?.type !== 'saved') return
      const current = store.getState().project
      // BroadcastChannel never delivers to the sender, so any save of the open
      // project comes from another tab. Not comparing updatedAt on purpose:
      // an undo there restores an older timestamp but is still a change.
      if (current && data.projectId === current.id) {
        store.setState({ externalChange: true })
      }
    }
  }

  return () => {
    unsubscribe()
    window.removeEventListener('pagehide', onPageHide)
    document.removeEventListener('visibilitychange', onVisibility)
    if (timer !== null) clearTimeout(timer)
    timer = null
    channel?.close()
  }
}
