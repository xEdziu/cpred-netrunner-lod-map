import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useEditorStore } from '../editorStore'
import { Toolbar } from './Toolbar'

const setViewport = (md: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: md && query.includes('min-width: 768px'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))

beforeEach(() => useEditorStore.getState().setTool('select'))
afterEach(() => vi.unstubAllGlobals())

it('groups related tools on desktop and shows the active one on the group button', async () => {
  setViewport(true)
  const user = userEvent.setup()
  render(<Toolbar />)
  const bar = screen.getByTestId('map-toolbar')
  // 8 single tools + 3 groups (+ panel toggle) instead of 15 buttons
  expect(within(bar).queryByRole('button', { name: 'Prostokąt' })).toBeNull()
  const shapes = within(bar).getByRole('button', { name: 'Kształty: Prostokąt' })
  await user.click(shapes)
  expect(useEditorStore.getState().tool).toBe('rect')
  await user.click(await screen.findByRole('button', { name: /Elipsa/ }))
  expect(useEditorStore.getState().tool).toBe('ellipse')
  expect(within(bar).getByRole('button', { name: 'Kształty: Elipsa' }).getAttribute('aria-pressed')).toBe('true')
})

it('keeps the group button in step with keyboard-chosen tools', () => {
  setViewport(true)
  render(<Toolbar />)
  act(() => useEditorStore.getState().setTool('accessPoint'))
  expect(screen.getByRole('button', { name: 'NET: Punkt dostępu' })).toBeTruthy()
})

it('keeps the flat tool list on phones', () => {
  setViewport(false)
  render(<Toolbar />)
  for (const name of ['Prostokąt', 'Elipsa', 'Pióro', 'Urządzenie', 'Punkt dostępu', 'Odsłoń obszar', 'Zasłoń obszar']) {
    expect(screen.getByRole('button', { name })).toBeTruthy()
  }
})

it('keeps the panel toggle outside the scrolling tool strip on phones', () => {
  setViewport(false)
  render(<Toolbar />)
  const toggle = screen.getByRole('button', { name: 'Właściwości i warstwy' })
  const strip = screen.getByRole('button', { name: 'Zaznacz' }).closest('.overflow-x-auto')
  expect(strip).not.toBeNull()
  expect(strip!.contains(toggle)).toBe(false)
  expect(screen.getByTestId('map-toolbar').contains(toggle)).toBe(true)
})
