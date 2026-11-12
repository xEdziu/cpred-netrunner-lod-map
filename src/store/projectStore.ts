import { create } from 'zustand'
import { temporal } from 'zundo'
import { produce } from 'immer'
import { createProject, createScene, newId } from '@/model'
import type { Project } from '@/model'
import * as db from '@/storage/db'

export type LoadStatus = 'loading' | 'ready' | 'error'
export type SaveState = 'saved' | 'saving' | 'error'

export interface ProjectState {
  project: Project | null
  status: LoadStatus
  loadError: string[] | null
  saveState: SaveState
  /** Another tab saved a newer version of the open project. */
  externalChange: boolean
  /** Where the current `project` value came from; autosave skips 'load'. */
  projectOrigin: 'load' | 'edit'

  init: () => Promise<void>
  openProject: (id: string) => Promise<boolean>
  newProject: (name?: string) => Promise<void>
  importProject: (project: Project) => Promise<Project>
  deleteProject: (id: string) => Promise<void>
  reloadCurrentProject: () => Promise<void>
  dismissLoadError: () => void
  renameProject: (name: string) => void
  addScene: (name?: string) => void
  renameScene: (id: string, name: string) => void
  deleteScene: (id: string) => boolean
  setActiveScene: (id: string) => void
  /** Generic edit (immer draft); bumps `updatedAt`. */
  updateProject: (recipe: (draft: Project) => void) => void
}

/** Ids deleted in this session; autosave must never resurrect them. */
export const deletedProjectIds = new Set<string>()

const DEFAULT_NAME = 'Nowy projekt'

function nextTimestamp(previous: string): string {
  const now = Date.now()
  const prev = Date.parse(previous)
  return new Date(Number.isNaN(prev) ? now : Math.max(now, prev + 1)).toISOString()
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export const useProjectStore = create<ProjectState>()(
  temporal(
    (set, get) => {
      /** Single place where every project edit passes (bumps updatedAt). */
      const commit = (recipe: (draft: Project) => void): void => {
        const current = get().project
        if (!current) return
        const next = produce(current, (draft) => {
          recipe(draft)
          draft.updatedAt = nextTimestamp(current.updatedAt)
        })
        set({ project: next, projectOrigin: 'edit' })
      }

      /** Replaces the open project with a different one; resets history. */
      const present = (project: Project, loadError: string[] | null = null): void => {
        set({
          project,
          projectOrigin: 'load',
          status: 'ready',
          loadError,
          externalChange: false,
          saveState: 'saved',
        })
        useProjectStore.temporal.getState().clear()
      }

      const persistNew = async (project: Project): Promise<void> => {
        await db.saveProject(project)
        await db.setLastProjectId(project.id)
      }

      return {
        project: null,
        status: 'loading',
        loadError: null,
        saveState: 'saved',
        externalChange: false,
        projectOrigin: 'load',

        async init() {
          set({ status: 'loading' })
          let loadError: string[] | null = null
          try {
            const lastId = await db.getLastProjectId()
            if (lastId) {
              const result = await db.loadProject(lastId)
              if (result?.ok) {
                present(result.project)
                return
              }
              if (result) loadError = result.errors
            }
            const fresh = createProject(DEFAULT_NAME)
            await persistNew(fresh)
            present(fresh, loadError)
          } catch (error) {
            console.error('Nie udało się otworzyć bazy projektów', error)
            // fall back to an in-memory project so the app stays usable
            present(createProject(DEFAULT_NAME), [
              ...(loadError ?? []),
              `Nie można użyć pamięci przeglądarki: ${errorMessage(error)}`,
            ])
            set({ saveState: 'error' })
          }
        },

        async openProject(id) {
          const result = await db.loadProject(id)
          if (!result) {
            set({ loadError: [`Nie znaleziono projektu "${id}".`] })
            return false
          }
          if (!result.ok) {
            set({ loadError: result.errors })
            return false
          }
          await db.setLastProjectId(id)
          present(result.project)
          return true
        },

        async newProject(name = DEFAULT_NAME) {
          const project = createProject(name)
          await persistNew(project)
          present(project)
        },

        async importProject(project) {
          const copy: Project = { ...project, id: newId(), updatedAt: new Date().toISOString() }
          await persistNew(copy)
          present(copy)
          return copy
        },

        async deleteProject(id) {
          deletedProjectIds.add(id)
          await db.deleteProject(id)
          if (get().project?.id !== id) return
          const [next] = await db.listProjects()
          if (next && (await get().openProject(next.id))) return
          await get().newProject()
        },

        async reloadCurrentProject() {
          const id = get().project?.id
          if (!id) return
          const result = await db.loadProject(id)
          if (result?.ok) {
            present(result.project, get().loadError)
          } else if (result) {
            set({ loadError: result.errors, externalChange: false })
          } else {
            const [next] = await db.listProjects()
            if (!next || !(await get().openProject(next.id))) await get().newProject()
          }
        },

        dismissLoadError() {
          set({ loadError: null })
        },

        renameProject(name) {
          commit((draft) => {
            draft.name = name
          })
        },

        addScene(name) {
          commit((draft) => {
            const scene = createScene(name ?? `Scena ${draft.scenes.length + 1}`)
            draft.scenes.push(scene)
            draft.activeSceneId = scene.id
          })
        },

        renameScene(id, name) {
          commit((draft) => {
            const scene = draft.scenes.find((s) => s.id === id)
            if (scene) scene.name = name
          })
        },

        deleteScene(id) {
          const current = get().project
          if (!current || current.scenes.length <= 1) return false
          if (!current.scenes.some((s) => s.id === id)) return false
          commit((draft) => {
            const index = draft.scenes.findIndex((s) => s.id === id)
            draft.scenes.splice(index, 1)
            if (draft.activeSceneId === id) {
              draft.activeSceneId = draft.scenes[Math.min(index, draft.scenes.length - 1)].id
            }
          })
          return true
        },

        setActiveScene(id) {
          commit((draft) => {
            if (draft.scenes.some((s) => s.id === id)) draft.activeSceneId = id
          })
        },

        updateProject(recipe) {
          commit(recipe)
        },
      }
    },
    {
      partialize: (state) => ({ project: state.project }),
      limit: 100,
      equality: (past, current) => past.project === current.project,
    },
  ),
)

/** Plain (non-hook) accessor for tests and autosave. */
export const getProjectState = (): ProjectState => useProjectStore.getState()
