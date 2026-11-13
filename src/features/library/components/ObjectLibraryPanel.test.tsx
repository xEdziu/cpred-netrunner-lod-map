import { IDBFactory } from 'fake-indexeddb'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { createProject, createToken } from '@/model'
import type { LibraryObject } from '@/model'
import { closeDb } from '@/storage/db'
import { useObjectLibraryStore } from '@/store/objectLibraryStore'
import { useProjectStore } from '@/store/projectStore'
import { useEditorStore } from '../../map/editorStore'
import { buildLibraryObject } from '../objectLogic'
import { ObjectLibraryPanel } from './ObjectLibraryPanel'

function makeObject(name: string, tags: string[]): LibraryObject {
  const p = createProject('Źródło')
  p.scenes[0].map.layers[0].elements = [createToken('enemy', { id: 'tok' })]
  const object = buildLibraryObject(p, p.scenes[0], ['tok'], { name, tags, thumbnail: null })
  if (!object) throw new Error('build failed')
  return object
}

beforeEach(() => {
  closeDb()
  globalThis.indexedDB = new IDBFactory()
  useObjectLibraryStore.setState({ objects: [], status: 'loading', invalid: [], loadError: null })
  useEditorStore.getState().reset()
  const p = createProject('Cel')
  p.scenes[0].map.layers[0].elements = []
  useProjectStore.setState({ project: p, status: 'ready' })
  useProjectStore.temporal.getState().clear()
})

describe('ObjectLibraryPanel', () => {
  it('shows the empty state', async () => {
    render(<ObjectLibraryPanel />)
    expect(await screen.findByText(/Biblioteka jest pusta\./)).toBeInTheDocument()
    expect(screen.getByText(/Dodaj do biblioteki…/)).toBeInTheDocument()
  })

  it('lists objects, searches ignoring diacritics and filters by tag chips', async () => {
    const user = userEvent.setup()
    await useObjectLibraryStore.getState().load()
    await useObjectLibraryStore.getState().add(makeObject('Żmijowisko', ['wróg']))
    await useObjectLibraryStore.getState().add(makeObject('Samochód', ['pojazd']))
    render(<ObjectLibraryPanel />)
    expect(await screen.findByRole('button', { name: /^Samochód/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Żmijowisko/ })).toBeInTheDocument()

    await user.type(screen.getByRole('searchbox', { name: 'Szukaj obiektów' }), 'zmij')
    expect(screen.queryByRole('button', { name: /^Samochód/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Żmijowisko/ })).toBeInTheDocument()

    await user.clear(screen.getByRole('searchbox', { name: 'Szukaj obiektów' }))
    await user.click(within(screen.getByRole('group', { name: 'Filtr tagów' })).getByRole('button', { name: 'pojazd' }))
    expect(screen.queryByRole('button', { name: /^Żmijowisko/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Samochód/ })).toBeInTheDocument()
  })

  it('inserts an object into the active scene on click and selects it', async () => {
    const user = userEvent.setup()
    await useObjectLibraryStore.getState().load()
    await useObjectLibraryStore.getState().add(makeObject('Strażnik', []))
    render(<ObjectLibraryPanel />)
    await user.click(await screen.findByRole('button', { name: /^Strażnik/ }))
    const elements = useProjectStore.getState().project!.scenes[0].map.layers[0].elements
    expect(elements).toHaveLength(1)
    expect(useEditorStore.getState().selectedIds).toEqual([elements[0].id])
  })

  it('deletes through the menu after a confirmation', async () => {
    const user = userEvent.setup()
    await useObjectLibraryStore.getState().load()
    await useObjectLibraryStore.getState().add(makeObject('Do usunięcia', []))
    render(<ObjectLibraryPanel />)
    await user.click(await screen.findByRole('button', { name: 'Akcje obiektu Do usunięcia' }))
    await user.click(await screen.findByRole('menuitem', { name: /Usuń/ }))
    await user.click(await screen.findByRole('button', { name: 'Usuń' }))
    await waitFor(() => expect(useObjectLibraryStore.getState().objects).toHaveLength(0))
  })
})
