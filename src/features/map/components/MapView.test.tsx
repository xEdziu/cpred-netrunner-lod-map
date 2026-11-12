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
