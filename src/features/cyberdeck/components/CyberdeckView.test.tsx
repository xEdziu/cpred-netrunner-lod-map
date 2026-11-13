import { IDBFactory } from 'fake-indexeddb'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { closeDb } from '@/storage/db'
import { useCyberdeckStore } from '@/store/cyberdeckStore'
import { CyberdeckView } from './CyberdeckView'

beforeEach(() => {
  closeDb()
  globalThis.indexedDB = new IDBFactory()
  useCyberdeckStore.setState({ cards: [], status: 'loading', invalid: [], loadError: null })
})

describe('CyberdeckView', () => {
  it('shows the seeded cards and filters them', async () => {
    const user = userEvent.setup()
    render(<CyberdeckView />)
    expect(await screen.findByRole('article', { name: 'Żmija' })).toBeInTheDocument()
    await user.type(screen.getByRole('searchbox', { name: 'Szukaj kart' }), 'kraken')
    expect(screen.getAllByRole('article')).toHaveLength(1)
    await user.clear(screen.getByRole('searchbox', { name: 'Szukaj kart' }))
    await user.click(screen.getByRole('button', { name: 'Demony' }))
    expect(screen.getAllByRole('article')).toHaveLength(3)
  })

  it('validates the editor and saves a new card', async () => {
    const user = userEvent.setup()
    render(<CyberdeckView />)
    await screen.findByRole('article', { name: 'Żmija' })
    await user.click(screen.getByRole('button', { name: /Nowa karta/ }))
    const dialog = await screen.findByRole('dialog', { name: /Nowa karta/ })
    await user.click(within(dialog).getByRole('button', { name: 'Zapisz kartę' }))
    expect(await within(dialog).findByText('Podaj nazwę karty')).toBeInTheDocument()
    await user.type(within(dialog).getByLabelText('Nazwa'), 'Testowy')
    await user.click(within(dialog).getByRole('button', { name: 'Zapisz kartę' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Nowa karta/ })).not.toBeInTheDocument())
    expect(screen.getByRole('article', { name: 'Testowy' })).toBeInTheDocument()
  })

  it('hides a card from the menu and reveals it with the toggle', async () => {
    const user = userEvent.setup()
    render(<CyberdeckView />)
    await screen.findByRole('article', { name: 'Gumka' })
    await user.click(screen.getByRole('button', { name: 'Akcje karty Gumka' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Ukryj' }))
    await waitFor(() => expect(screen.queryByRole('article', { name: 'Gumka' })).not.toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: /Pokaż ukryte/ }))
    expect(screen.getByRole('article', { name: 'Gumka' })).toBeInTheDocument()
  })
})
