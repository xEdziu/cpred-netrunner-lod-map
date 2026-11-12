import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import { createProject } from '@/model'
import {
  closeDb,
  deleteProject,
  getLastProjectId,
  listProjects,
  loadProject,
  saveProject,
  setLastProjectId,
} from './db'

beforeEach(() => {
  closeDb()
  globalThis.indexedDB = new IDBFactory()
})

describe('db', () => {
  it('round-trips a project', async () => {
    const project = createProject('Test')
    await saveProject(project)
    const result = await loadProject(project.id)
    expect(result).toEqual({ ok: true, project })
  })

  it('returns null for an unknown id', async () => {
    expect(await loadProject('nope')).toBeNull()
  })

  it('lists projects newest first', async () => {
    const a = { ...createProject('A'), updatedAt: '2026-01-01T00:00:00.000Z' }
    const b = { ...createProject('B'), updatedAt: '2026-03-01T00:00:00.000Z' }
    const c = { ...createProject('C'), updatedAt: '2026-02-01T00:00:00.000Z' }
    await Promise.all([saveProject(a), saveProject(b), saveProject(c)])
    const list = await listProjects()
    expect(list.map((p) => p.name)).toEqual(['B', 'C', 'A'])
    expect(list[0]).toEqual({ id: b.id, name: 'B', updatedAt: b.updatedAt })
  })

  it('deletes a project', async () => {
    const project = createProject()
    await saveProject(project)
    await deleteProject(project.id)
    expect(await loadProject(project.id)).toBeNull()
    expect(await listProjects()).toEqual([])
  })

  it('stores the last project id', async () => {
    expect(await getLastProjectId()).toBeNull()
    await setLastProjectId('abc')
    expect(await getLastProjectId()).toBe('abc')
  })

  it('reports a corrupted record instead of trusting it', async () => {
    const project = createProject()
    await saveProject({ ...project, name: '' })
    const result = await loadProject(project.id)
    expect(result?.ok).toBe(false)
  })
})
