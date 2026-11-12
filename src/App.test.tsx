import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from './App'
import { ThemeToggle } from '@/components/app/ThemeToggle'
import { TooltipProvider } from '@/components/ui/tooltip'
import { getInitialTheme } from '@/lib/theme'
import { createProject } from '@/model'
import { useProjectStore } from '@/store/projectStore'

// Konva cannot render in jsdom; the map view is covered by its own tests.
vi.mock('@/features/map/components/MapView', () => ({
  MapView: () => <div data-testid="map-view" />,
}))

beforeEach(() => {
  localStorage.clear()
  document.documentElement.classList.add('dark')
  useProjectStore.setState({ project: createProject('Test'), status: 'ready' })
})

afterEach(() => {
  vi.restoreAllMocks()
})

it('renders the wordmark and three tabs, "Mapa" selected by default', async () => {
  render(<App />)
  expect(screen.getByText('Netrunner')).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: 'Mapa' })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  expect(screen.getByRole('tab', { name: 'Sieć' })).toHaveAttribute(
    'aria-selected',
    'false',
  )
  expect(screen.getByRole('tab', { name: 'Cyberdeck' })).toBeInTheDocument()
  expect(await screen.findByTestId('map-view')).toBeInTheDocument()
})

it('shows the Sieć panel after clicking its tab', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('tab', { name: 'Sieć' }))
  expect(
    screen.getByText('Edytor Architektury Sieciowej pojawi się tutaj.'),
  ).toBeInTheDocument()
})

it('ThemeToggle toggles the dark class and persists the choice', async () => {
  const user = userEvent.setup()
  render(
    <TooltipProvider>
      <ThemeToggle />
    </TooltipProvider>,
  )
  await user.click(
    screen.getByRole('button', { name: 'Przełącz na jasny motyw' }),
  )
  expect(document.documentElement).not.toHaveClass('dark')
  expect(localStorage.getItem('cpred.theme')).toBe('light')
  await user.click(
    screen.getByRole('button', { name: 'Przełącz na ciemny motyw' }),
  )
  expect(document.documentElement).toHaveClass('dark')
  expect(localStorage.getItem('cpred.theme')).toBe('dark')
})

it('getInitialTheme falls back to dark when localStorage throws', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked')
  })
  expect(getInitialTheme()).toBe('dark')
})
