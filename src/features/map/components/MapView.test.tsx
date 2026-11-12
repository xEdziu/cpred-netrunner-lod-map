import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { createProject } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { useEditorStore } from '../editorStore'
import { MapView } from './MapView'

// Konva cannot render in jsdom.
vi.mock('./MapCanvas', () => ({ MapCanvas: () => <div data-testid="canvas" /> }))

beforeEach(() => {
  useEditorStore.getState().reset()
  useProjectStore.setState({ project: createProject('Test'), status: 'ready' })
})

it('wires the toolbar to the editor tool', async () => {
  const user = userEvent.setup()
  render(<MapView />)
  expect(screen.getByRole('button', { name: 'Zaznacz' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(screen.getByRole('button', { name: 'Rączka' }))
  expect(useEditorStore.getState().tool).toBe('hand')
  expect(screen.getByRole('button', { name: 'Rączka' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByTestId('canvas')).toBeInTheDocument()
})

it('opens the properties/layers panel as a sheet below lg', async () => {
  const user = userEvent.setup()
  render(<MapView />)
  await user.click(screen.getByRole('button', { name: 'Właściwości i warstwy' }))
  expect(await screen.findByRole('dialog')).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: 'Warstwy' })).toBeInTheDocument()
})

it('prunes vanished selection and keeps an active layer', async () => {
  const project = useProjectStore.getState().project!
  const layer = project.scenes[0].map.layers[0]
  render(<MapView />)
  expect(useEditorStore.getState().activeLayerId).toBe(layer.id)
  useEditorStore.getState().setSelectedIds(['ghost'])
  useProjectStore.getState().updateProject((p) => {
    p.scenes[0].map.background = '#101010'
  })
  await vi.waitFor(() => expect(useEditorStore.getState().selectedIds).toEqual([]))
})

it('offers every drawing tool with a Polish label and keeps „Obraz” as an action', async () => {
  const user = userEvent.setup()
  render(<MapView />)
  for (const name of ['Zaznacz', 'Rączka', 'Prostokąt', 'Elipsa', 'Linia / wielokąt', 'Pióro', 'Tekst', 'Obraz']) {
    expect(screen.getByRole('button', { name })).toBeInTheDocument()
  }
  await user.click(screen.getByRole('button', { name: 'Prostokąt' }))
  expect(useEditorStore.getState().tool).toBe('rect')
  expect(screen.getByRole('button', { name: 'Prostokąt' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(screen.getByRole('button', { name: 'Obraz' }))
  expect(useEditorStore.getState().tool).toBe('rect') // opens the file picker, no mode change
})
