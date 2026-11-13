import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { ContextMenuHost } from './ContextMenuHost'
import type { MenuItem } from './types'

function items(onA = vi.fn(), onSub = vi.fn()): MenuItem[] {
  return [
    { type: 'label', label: 'Zaznaczono: 2' },
    { id: 'a', label: 'Duplikuj', shortcut: 'Ctrl+D', onSelect: onA },
    { id: 'off', label: 'Wklej', disabled: true, onSelect: vi.fn() },
    { id: 'snap', label: 'Przyciąganie do siatki', checked: true, onSelect: vi.fn() },
    { type: 'separator' },
    { id: 'sub', label: 'Kolejność', items: [{ id: 's1', label: 'Na wierzch', onSelect: onSub }] },
  ]
}

it('renders nothing while closed', () => {
  render(<ContextMenuHost position={null} items={items()} onClose={() => {}} />)
  expect(screen.queryByRole('menu')).not.toBeInTheDocument()
})

it('renders items, label, shortcut, disabled and checked state', async () => {
  render(<ContextMenuHost position={{ x: 40, y: 50 }} items={items()} onClose={() => {}} />)
  expect(await screen.findByRole('menu')).toBeInTheDocument()
  expect(screen.getByText('Zaznaczono: 2')).toBeInTheDocument()
  expect(screen.getByRole('menuitem', { name: /Duplikuj/ })).toBeInTheDocument()
  expect(screen.getByText('Ctrl+D')).toBeInTheDocument()
  expect(screen.getByRole('menuitem', { name: 'Wklej' })).toHaveAttribute('aria-disabled', 'true')
  expect(screen.getByRole('menuitemcheckbox', { name: /Przyciąganie do siatki/ })).toHaveAttribute('aria-checked', 'true')
})

it('invokes onSelect and closes', async () => {
  const user = userEvent.setup()
  const onA = vi.fn()
  const onClose = vi.fn()
  render(<ContextMenuHost position={{ x: 1, y: 1 }} items={items(onA)} onClose={onClose} />)
  await user.click(await screen.findByRole('menuitem', { name: /Duplikuj/ }))
  await waitFor(() => expect(onA).toHaveBeenCalledTimes(1))
  expect(onClose).toHaveBeenCalled()
})

it('does not invoke disabled items', async () => {
  const user = userEvent.setup()
  const off = vi.fn()
  render(
    <ContextMenuHost
      position={{ x: 1, y: 1 }}
      items={[{ id: 'off', label: 'Wklej', disabled: true, onSelect: off }]}
      onClose={() => {}}
    />,
  )
  await user.click(await screen.findByRole('menuitem', { name: 'Wklej' }))
  await new Promise((r) => setTimeout(r, 120))
  expect(off).not.toHaveBeenCalled()
})

it('opens a submenu with the keyboard and selects its item', async () => {
  const user = userEvent.setup()
  const onSub = vi.fn()
  render(<ContextMenuHost position={{ x: 1, y: 1 }} items={items(vi.fn(), onSub)} onClose={() => {}} />)
  const trigger = await screen.findByRole('menuitem', { name: 'Kolejność' })
  trigger.focus()
  await user.keyboard('{ArrowRight}')
  await user.click(await screen.findByRole('menuitem', { name: 'Na wierzch' }))
  await waitFor(() => expect(onSub).toHaveBeenCalledTimes(1))
})

it('closes on Escape', async () => {
  const user = userEvent.setup()
  const onClose = vi.fn()
  render(<ContextMenuHost position={{ x: 1, y: 1 }} items={items()} onClose={onClose} />)
  await screen.findByRole('menu')
  await user.keyboard('{Escape}')
  expect(onClose).toHaveBeenCalled()
})

it('ignores picks right after opening when ignoreSelectMs is set', async () => {
  const user = userEvent.setup()
  const onA = vi.fn()
  render(<ContextMenuHost position={{ x: 1, y: 1 }} items={items(onA)} ignoreSelectMs={5000} onClose={() => {}} />)
  await user.click(await screen.findByRole('menuitem', { name: /Duplikuj/ }))
  await new Promise((r) => setTimeout(r, 120))
  expect(onA).not.toHaveBeenCalled()
})

it('stays open when the menu itself scrolls, closes on page scroll', async () => {
  const onClose = vi.fn()
  render(<ContextMenuHost position={{ x: 1, y: 1 }} items={items()} onClose={onClose} />)
  const menu = await screen.findByRole('menu')
  menu.dispatchEvent(new Event('scroll'))
  expect(onClose).not.toHaveBeenCalled()
  document.dispatchEvent(new Event('scroll'))
  expect(onClose).toHaveBeenCalled()
})

it('drills into submenus on narrow screens and goes back', async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('max-width: 639px'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
  try {
    const user = userEvent.setup()
    const onSub = vi.fn()
    render(<ContextMenuHost position={{ x: 1, y: 1 }} items={items(vi.fn(), onSub)} onClose={() => {}} />)
    await user.click(await screen.findByRole('menuitem', { name: 'Kolejność' }))
    expect(screen.queryByRole('menuitem', { name: /Duplikuj/ })).not.toBeInTheDocument()
    expect(await screen.findByRole('menuitem', { name: 'Na wierzch' })).toBeInTheDocument()
    await user.click(screen.getByRole('menuitem', { name: 'Wstecz' }))
    expect(await screen.findByRole('menuitem', { name: /Duplikuj/ })).toBeInTheDocument()
    await user.click(screen.getByRole('menuitem', { name: 'Kolejność' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Na wierzch' }))
    await waitFor(() => expect(onSub).toHaveBeenCalledTimes(1))
  } finally {
    vi.unstubAllGlobals()
  }
})
