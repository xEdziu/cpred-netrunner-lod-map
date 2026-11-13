import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { createProject } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { ExportDialog } from './ExportDialog'
import { useExportStore } from './exportStore'
import { DEFAULT_SETTINGS } from './settings'

beforeEach(() => {
  const project = createProject('Kampania')
  project.scenes[0].map.layers[0].elements = [
    { id: 'r', type: 'rect', x: 0, y: 0, width: 4, height: 2, rotation: 0, locked: false, hiddenFromPlayers: false, stroke: '#112233', fill: null, strokeWidth: 0.2 },
  ]
  useProjectStore.setState({ project })
  useExportStore.setState({ open: false, settings: DEFAULT_SETTINGS })
})

const open = () => {
  render(<ExportDialog />)
  act(() => useExportStore.getState().openDialog())
}

describe('ExportDialog', () => {
  it('renders nothing until opened, then shows the options with a default file name', () => {
    render(<ExportDialog />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    act(() => useExportStore.getState().openDialog())
    const dialog = screen.getByRole('dialog', { name: 'Eksport graficzny' })
    expect(within(dialog).getByRole('group', { name: 'Widok' })).toBeInTheDocument()
    expect(within(dialog).getByRole('group', { name: 'Format pliku' })).toBeInTheDocument()
    expect(within(dialog).getByRole('textbox', { name: 'Nazwa pliku' })).toHaveValue('kampania-scena-1-mapa.png')
    expect(within(dialog).getByTestId('png-size')).toHaveTextContent(/Mapa: \d+ × \d+ px/)
    expect(within(dialog).getByRole('button', { name: 'Eksportuj' })).toBeEnabled()
    expect(within(dialog).getByTestId('export-preview')).toBeInTheDocument()
  })

  it('disables the selection range without a selection and offers transparency only outside PDF', async () => {
    const user = userEvent.setup()
    open()
    const range = screen.getByRole('combobox', { name: 'Zakres mapy' })
    expect(within(range).getByRole('option', { name: 'Zaznaczenie (brak)' })).toBeDisabled()
    const background = screen.getByRole('combobox', { name: 'Tło' })
    expect(within(background).getByRole('option', { name: 'Przezroczyste' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'PDF' }))
    expect(within(background).getByRole('option', { name: 'Przezroczyste' })).toBeDisabled()
    expect(screen.getByRole('combobox', { name: 'Papier' })).toBeInTheDocument()
    expect(screen.getByTestId('pdf-pages')).toHaveTextContent('Stron: 1')
    expect(screen.getByRole('textbox', { name: 'Nazwa pliku' })).toHaveValue('kampania-scena-1-mapa.pdf')
  })

  it('shows the scale options and the page count of a tiled print', async () => {
    const user = userEvent.setup()
    const project = useProjectStore.getState().project!
    project.scenes[0].map.layers[0].elements = [
      { id: 'big', type: 'rect', x: 0, y: 0, width: 60, height: 40, rotation: 0, locked: false, hiddenFromPlayers: false, stroke: '#112233', fill: null, strokeWidth: 0.2 },
    ]
    open()
    await user.click(screen.getByRole('button', { name: 'PDF' }))
    await user.click(screen.getByRole('button', { name: 'Skala 1:1 do druku' }))
    expect(screen.getByRole('textbox', { name: /Milimetry na kratkę/ })).toHaveValue('25.0')
    expect(screen.getByTestId('pdf-pages')).toHaveTextContent(/Stron: \d+ \(mapa: \d+ × \d+/)
    expect(screen.getByTestId('pdf-pages').textContent).toMatch(/1 m = 12,5 mm/)
  })

  it('blocks the export when no layer is chosen and says why', async () => {
    const user = userEvent.setup()
    open()
    await user.click(screen.getByRole('checkbox', { name: 'Warstwa 1' }))
    expect(screen.getByRole('button', { name: 'Eksportuj' })).toBeDisabled()
    expect(await screen.findByText('Wybierz co najmniej jedną warstwę.')).toBeInTheDocument()
  })

  it('switching to a ZIP-producing choice explains it', async () => {
    const user = userEvent.setup()
    open()
    await user.click(screen.getByRole('button', { name: 'Oba' }))
    expect(screen.getByText(/spakowane do jednego archiwum ZIP/)).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Nazwa pliku' })).toHaveValue('kampania-scena-1.zip')
  })
})
