import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import { createProject } from '@/model'
import {
  closeDb,
  getLastProjectId,
  listProjects,
  loadProject,
  saveProject,
  setLastProjectId,
} from '@/storage/db'
import { deletedProjectIds, getProjectState, useProjectStore } from './projectStore'

const history = () => useProjectStore.temporal.getState()

beforeEach(() => {
  closeDb()
  globalThis.indexedDB = new IDBFactory()
  deletedProjectIds.clear()
  useProjectStore.setState({
    project: null,
    status: 'loading',
    loadError: null,
    saveState: 'saved',
    externalChange: false,
  })
  history().clear()
})

const current = () => {
  const p = getProjectState().project
  if (!p) throw new Error('no project')
  return p
}

describe('init', () => {
  it('creates and persists a project on an empty DB', async () => {
    await getProjectState().init()
    const state = getProjectState()
    expect(state.status).toBe('ready')
    expect(state.loadError).toBeNull()
    expect(state.project?.name).toBe('Nowy projekt')
    expect(await listProjects()).toHaveLength(1)
    expect(await getLastProjectId()).toBe(current().id)
  })

  it('reopens the last project', async () => {
    const saved = createProject('Zapisany')
    await saveProject(saved)
    await setLastProjectId(saved.id)
    await getProjectState().init()
    expect(current()).toEqual(saved)
    expect(await listProjects()).toHaveLength(1)
  })

  it('keeps a corrupted last project untouched and starts a new one with loadError', async () => {
    const bad = { ...createProject('Zepsuty'), name: '' }
    await saveProject(bad)
    await setLastProjectId(bad.id)
    await getProjectState().init()
    const state = getProjectState()
    expect(state.status).toBe('ready')
    expect(state.loadError?.length).toBeGreaterThan(0)
    expect(state.project?.id).not.toBe(bad.id)
    expect((await loadProject(bad.id))?.ok).toBe(false)
    expect(await listProjects()).toHaveLength(2)
  })
})

describe('projects', () => {
  it('importProject stores a new copy and never overwrites', async () => {
    await getProjectState().init()
    const original = createProject('Import')
    await saveProject(original)
    const copy = await getProjectState().importProject(original)
    expect(copy.id).not.toBe(original.id)
    expect(copy.name).toBe('Import')
    expect(current().id).toBe(copy.id)
    expect(await loadProject(original.id)).toEqual({ ok: true, project: original })
    expect((await loadProject(copy.id))?.ok).toBe(true)
  })

  it('deleteProject of the current one opens the next most recent', async () => {
    const older = { ...createProject('Starszy'), updatedAt: '2026-01-01T00:00:00.000Z' }
    const newer = { ...createProject('Nowszy'), updatedAt: '2026-02-01T00:00:00.000Z' }
    await saveProject(older)
    await saveProject(newer)
    await getProjectState().openProject(newer.id)
    const third = await getProjectState().importProject(createProject('Trzeci'))
    await getProjectState().deleteProject(third.id)
    expect(current().id).toBe(newer.id)
    expect(await listProjects()).toHaveLength(2)
  })

  it('deleteProject of the only project creates a new one', async () => {
    await getProjectState().init()
    const id = current().id
    await getProjectState().deleteProject(id)
    expect(current().id).not.toBe(id)
    expect(await listProjects()).toHaveLength(1)
  })

  it('openProject clears history', async () => {
    await getProjectState().init()
    getProjectState().renameProject('Zmiana')
    expect(history().pastStates.length).toBe(1)
    const other = createProject('Inny')
    await saveProject(other)
    expect(await getProjectState().openProject(other.id)).toBe(true)
    expect(history().pastStates).toHaveLength(0)
    expect(history().futureStates).toHaveLength(0)
  })

  it('openProject of a corrupted project keeps the current one and reports errors', async () => {
    await getProjectState().init()
    const id = current().id
    const bad = { ...createProject(), name: '' }
    await saveProject(bad)
    expect(await getProjectState().openProject(bad.id)).toBe(false)
    expect(current().id).toBe(id)
    expect(getProjectState().loadError?.length).toBeGreaterThan(0)
  })
})

describe('editing', () => {
  beforeEach(async () => {
    await getProjectState().init()
  })

  it('updateProject bumps updatedAt', () => {
    const before = current().updatedAt
    getProjectState().updateProject((d) => {
      d.name = 'Inna nazwa'
    })
    expect(current().name).toBe('Inna nazwa')
    expect(current().updatedAt > before).toBe(true)
  })

  it('deleteScene refuses the last scene', () => {
    const before = current()
    expect(getProjectState().deleteScene(before.scenes[0].id)).toBe(false)
    expect(current()).toBe(before)
  })

  it('addScene activates the new scene; deleteScene fixes activeSceneId', () => {
    const first = current().activeSceneId
    getProjectState().addScene('Druga')
    expect(current().scenes).toHaveLength(2)
    const second = current().activeSceneId
    expect(second).not.toBe(first)
    expect(getProjectState().deleteScene(second)).toBe(true)
    expect(current().activeSceneId).toBe(first)
  })

  it('renames and switches scenes', () => {
    getProjectState().addScene()
    const [a, b] = current().scenes
    getProjectState().renameScene(a.id, 'Alfa')
    getProjectState().setActiveScene(a.id)
    expect(current().scenes[0].name).toBe('Alfa')
    expect(current().activeSceneId).toBe(a.id)
    expect(b.id).not.toBe(a.id)
  })

  it('undo/redo restore previous project states', () => {
    const original = current()
    getProjectState().renameProject('A')
    getProjectState().renameProject('B')
    history().undo()
    expect(current().name).toBe('A')
    history().undo()
    expect(current()).toBe(original)
    history().redo()
    expect(current().name).toBe('A')
  })

  it('non-project state changes do not enter history', () => {
    useProjectStore.setState({ saveState: 'saving' })
    expect(history().pastStates).toHaveLength(0)
  })
})
