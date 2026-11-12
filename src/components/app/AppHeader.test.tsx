import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '@/App'
import { createProject, projectFileName, serializeProject } from '@/model'
import { closeDb } from '@/storage/db'
import { deletedProjectIds, getProjectState, useProjectStore } from '@/store/projectStore'

const history = () => useProjectStore.temporal.getState()
const project = () => {
  const p = getProjectState().project
  if (!p) throw new Error('no project')
  return p
}

beforeEach(async () => {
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
  localStorage.clear()
  document.documentElement.classList.add('dark')
  await getProjectState().init()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('loading', () => {
  it('shows a placeholder instead of tabs while loading', () => {
    useProjectStore.setState({ status: 'loading' })
    render(<App />)
    expect(screen.getByText('Wczytywanie projektu…')).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Mapa' })).not.toBeInTheDocument()
  })
})

describe('project name', () => {
  it('renames inline on Enter, cancels on Escape, rejects blank', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: /Nazwa projektu: Nowy projekt/ }))
    const input = screen.getByRole('textbox', { name: 'Nazwa projektu' })
    await user.clear(input)
    await user.type(input, 'Operacja Wiśnia{Enter}')
    expect(project().name).toBe('Operacja Wiśnia')

    await user.click(screen.getByRole('button', { name: /Nazwa projektu: Operacja Wiśnia/ }))
    await user.type(screen.getByRole('textbox', { name: 'Nazwa projektu' }), 'XYZ{Escape}')
    expect(project().name).toBe('Operacja Wiśnia')

    await user.click(screen.getByRole('button', { name: /Nazwa projektu: Operacja Wiśnia/ }))
    await user.clear(screen.getByRole('textbox', { name: 'Nazwa projektu' }))
    await user.keyboard('{Enter}')
    expect(screen.getByRole('textbox', { name: 'Nazwa projektu' })).toHaveAttribute(
      'aria-invalid',
      'true',
    )
    expect(project().name).toBe('Operacja Wiśnia')
  })
})

describe('scenes', () => {
  it('adds a scene and switches back to the first one', async () => {
    const user = userEvent.setup()
    render(<App />)
    const firstId = project().scenes[0].id
    await user.click(screen.getByRole('button', { name: /^Scena: Scena 1/ }))
    await user.click(await screen.findByRole('menuitem', { name: /Nowa scena/ }))
    expect(project().scenes).toHaveLength(2)
    expect(project().activeSceneId).toBe(project().scenes[1].id)

    await user.click(screen.getByRole('button', { name: /^Scena: Scena 2/ }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Scena 1' }))
    expect(project().activeSceneId).toBe(firstId)
  })

  it('disables scene deletion with one scene and confirms with more', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: /^Scena:/ }))
    expect(await screen.findByRole('menuitem', { name: /Usuń scenę/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    await user.keyboard('{Escape}')

    act(() => getProjectState().addScene())
    await user.click(screen.getByRole('button', { name: /^Scena:/ }))
    await user.click(await screen.findByRole('menuitem', { name: /Usuń scenę/ }))
    await user.click(await screen.findByRole('button', { name: 'Usuń' }))
    expect(project().scenes).toHaveLength(1)
  })
})

describe('export / import', () => {
  it('downloads the project under its file name and revokes the URL', async () => {
    const user = userEvent.setup()
    const create = vi.fn(() => 'blob:test')
    const revoke = vi.fn()
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke })
    const names: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download)
    })
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Projekt' }))
    await user.click(await screen.findByRole('menuitem', { name: /Eksportuj do pliku/ }))
    expect(create).toHaveBeenCalledOnce()
    expect(names).toEqual([projectFileName(project())])
    expect(revoke).toHaveBeenCalledWith('blob:test')
  })

  it('shows Polish errors for an invalid file', async () => {
    const user = userEvent.setup()
    render(<App />)
    const before = project()
    await user.upload(
      screen.getByTestId('import-input'),
      new File(['{nie json'], 'zly.json', { type: 'application/json' }),
    )
    const dialog = await screen.findByRole('dialog', { name: 'Nie można zaimportować pliku' })
    expect(within(dialog).getByText('Plik nie jest poprawnym JSON-em.')).toBeInTheDocument()
    expect(project()).toBe(before)
    await user.click(within(dialog).getByRole('button', { name: 'Zamknij' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('imports a valid file as a new copy and shows a toast', async () => {
    const user = userEvent.setup()
    render(<App />)
    const originalId = project().id
    const source = createProject('Z pliku')
    await user.upload(
      screen.getByTestId('import-input'),
      new File([serializeProject(source)], 'z-pliku.cpred.json', { type: 'application/json' }),
    )
    expect(
      await screen.findByText('Zaimportowano projekt „Z pliku” jako nową kopię.'),
    ).toBeInTheDocument()
    expect(project().name).toBe('Z pliku')
    expect(project().id).not.toBe(originalId)
    expect(project().id).not.toBe(source.id)
  })
})

describe('projects dialog', () => {
  it('lists projects, marks the open one and opens another', async () => {
    const user = userEvent.setup()
    const first = project()
    await getProjectState().newProject('Drugi')
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Projekt' }))
    await user.click(await screen.findByRole('menuitem', { name: /Projekty…/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Projekty' })
    expect(await within(dialog).findByText('otwarty')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: `Otwórz projekt ${first.name}` }))
    await waitFor(() => expect(project().id).toBe(first.id))
  })
})

describe('banners', () => {
  it('offers reload after an external change', async () => {
    const user = userEvent.setup()
    const reload = vi.fn(() => Promise.resolve())
    useProjectStore.setState({ externalChange: true, reloadCurrentProject: reload })
    render(<App />)
    expect(screen.getByText('Ten projekt został zmieniony w innej karcie.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Przeładuj' }))
    expect(reload).toHaveBeenCalledOnce()
  })

  it('shows load errors and dismisses them', async () => {
    const user = userEvent.setup()
    useProjectStore.setState({ loadError: ['a: źle', 'b: źle'] })
    render(<App />)
    expect(screen.getByText('Nie udało się wczytać projektu:')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Zamknij' }))
    expect(getProjectState().loadError).toBeNull()
  })
})

describe('undo / redo', () => {
  it('Ctrl+Z undoes and Ctrl+Shift+Z redoes, but not while typing', async () => {
    const user = userEvent.setup()
    render(<App />)
    act(() => getProjectState().renameProject('Zmieniony'))
    expect(screen.getByRole('button', { name: 'Cofnij' })).toBeEnabled()

    await user.click(screen.getByRole('button', { name: /Nazwa projektu: Zmieniony/ }))
    await user.keyboard('{Control>}z{/Control}')
    expect(project().name).toBe('Zmieniony')
    await user.keyboard('{Escape}')

    await user.keyboard('{Control>}z{/Control}')
    expect(project().name).toBe('Nowy projekt')
    expect(screen.getByRole('button', { name: 'Cofnij' })).toBeDisabled()
    await user.keyboard('{Control>}{Shift>}z{/Shift}{/Control}')
    expect(project().name).toBe('Zmieniony')
    await user.keyboard('{Control>}z{/Control}')
    await user.keyboard('{Control>}y{/Control}')
    expect(project().name).toBe('Zmieniony')
  })
})
