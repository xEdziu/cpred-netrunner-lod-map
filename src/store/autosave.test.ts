import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createProject } from '@/model'
import * as db from '@/storage/db'
import { startAutosave } from './autosave'
import { deletedProjectIds, getProjectState, useProjectStore } from './projectStore'

vi.mock('@/storage/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/storage/db')>()
  return { ...actual, saveProject: vi.fn(actual.saveProject) }
})

let stop: (() => void) | undefined

beforeEach(() => {
  db.closeDb()
  globalThis.indexedDB = new IDBFactory()
  deletedProjectIds.clear()
  vi.mocked(db.saveProject).mockClear()
  useProjectStore.setState({
    project: createProject('Auto'),
    status: 'ready',
    loadError: null,
    saveState: 'saved',
    externalChange: false,
  })
  useProjectStore.temporal.getState().clear()
})

afterEach(() => {
  stop?.()
  stop = undefined
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const edit = (name: string) => getProjectState().renameProject(name)
const openProjectOrFail = () => {
  const p = getProjectState().project
  if (!p) throw new Error('no project')
  return p
}

describe('autosave', () => {
  it('debounces a burst of updates into one save', async () => {
    vi.useFakeTimers()
    stop = startAutosave(useProjectStore, { delayMs: 400 })
    for (let i = 0; i < 5; i++) {
      edit(`N${i}`)
      await vi.advanceTimersByTimeAsync(100)
    }
    expect(db.saveProject).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(400)
    expect(db.saveProject).toHaveBeenCalledTimes(1)
    expect(vi.mocked(db.saveProject).mock.calls[0][0].name).toBe('N4')
  })

  it('transitions saveState saving -> saved and persists', async () => {
    stop = startAutosave(useProjectStore, { delayMs: 5 })
    const seen: string[] = []
    const unsub = useProjectStore.subscribe((s, prev) => {
      if (s.saveState !== prev.saveState) seen.push(s.saveState)
    })
    edit('Zapis')
    await vi.waitFor(() => expect(seen).toEqual(['saving', 'saved']))
    unsub()
    const id = openProjectOrFail().id
    const loaded = await db.loadProject(id)
    expect(loaded?.ok && loaded.project.name).toBe('Zapis')
    expect(await db.getLastProjectId()).toBe(id)
  })

  it('sets saveState error when saving fails', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.mocked(db.saveProject).mockRejectedValueOnce(new Error('QuotaExceededError'))
    stop = startAutosave(useProjectStore, { delayMs: 5 })
    edit('X')
    await vi.waitFor(() => expect(getProjectState().saveState).toBe('error'))
    expect(spy).toHaveBeenCalled()
  })

  it('flushes immediately on pagehide', () => {
    vi.useFakeTimers()
    stop = startAutosave(useProjectStore, { delayMs: 10_000 })
    edit('Pagehide')
    expect(db.saveProject).not.toHaveBeenCalled()
    window.dispatchEvent(new Event('pagehide'))
    return vi.waitFor(() => expect(db.saveProject).toHaveBeenCalledTimes(1))
  })

  it('flushes when the page becomes hidden', () => {
    stop = startAutosave(useProjectStore, { delayMs: 10_000 })
    edit('Hidden')
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    return vi.waitFor(() => expect(db.saveProject).toHaveBeenCalledTimes(1))
  })

  it('saves pending edits of the previous project when switching', async () => {
    stop = startAutosave(useProjectStore, { delayMs: 10_000 })
    const first = openProjectOrFail()
    edit('Pierwszy')
    const other = createProject('Drugi')
    useProjectStore.setState({ project: other })
    await vi.waitFor(() => expect(db.saveProject).toHaveBeenCalledTimes(1))
    expect(vi.mocked(db.saveProject).mock.calls[0][0].id).toBe(first.id)
  })

  it('does not resurrect deleted projects', async () => {
    stop = startAutosave(useProjectStore, { delayMs: 10_000 })
    edit('Do usuniecia')
    deletedProjectIds.add(openProjectOrFail().id)
    window.dispatchEvent(new Event('pagehide'))
    await vi.waitFor(() => expect(getProjectState().saveState).toBe('saved'))
    expect(db.saveProject).not.toHaveBeenCalled()
  })

  it('sets externalChange when another tab saves the open project, even with an older updatedAt (undo)', async () => {
    stop = startAutosave(useProjectStore, { delayMs: 10_000 })
    const project = openProjectOrFail()
    const other = new BroadcastChannel('cpred-netmap')
    other.postMessage({ type: 'saved', projectId: 'other-project', updatedAt: '2999-01-01T00:00:00.000Z' })
    await new Promise((r) => setTimeout(r, 50))
    expect(getProjectState().externalChange).toBe(false)
    other.postMessage({ type: 'saved', projectId: project.id, updatedAt: '2000-01-01T00:00:00.000Z' })
    await vi.waitFor(() => expect(getProjectState().externalChange).toBe(true))
    other.close()
  })

  it('reloadCurrentProject reloads from DB and clears externalChange', async () => {
    const project = openProjectOrFail()
    await db.saveProject({ ...project, name: 'Z innej karty', updatedAt: '2999-01-01T00:00:00.000Z' })
    useProjectStore.setState({ externalChange: true })
    await getProjectState().reloadCurrentProject()
    expect(getProjectState().project?.name).toBe('Z innej karty')
    expect(getProjectState().externalChange).toBe(false)
  })
})

describe('autosave and loading', () => {
  it('does not save or broadcast when a project is merely opened', async () => {
    const stopSave = startAutosave(useProjectStore, { delayMs: 10 })
    const spy = vi.spyOn(db, 'saveProject')
    await getProjectState().newProject('Inny')
    spy.mockClear()
    const created = getProjectState().project!
    useProjectStore.setState({ project: { ...created }, projectOrigin: 'load' })
    await new Promise((r) => setTimeout(r, 40))
    expect(spy).not.toHaveBeenCalled()
    spy.mockRestore()
    stopSave()
  })

  it('still flushes pending edits of the previous project when switching', async () => {
    const stopSave = startAutosave(useProjectStore, { delayMs: 10_000 })
    const spy = vi.spyOn(db, 'saveProject')
    getProjectState().renameProject('Edytowany przed przełączeniem')
    const editedId = getProjectState().project!.id
    await getProjectState().newProject('Następny')
    await vi.waitFor(() =>
      expect(spy.mock.calls.some(([p]) => p.id === editedId && p.name === 'Edytowany przed przełączeniem')).toBe(true),
    )
    spy.mockRestore()
    stopSave()
  })
})
