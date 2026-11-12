import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { createProject, createToken } from '@/model'
import type { Project } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { useEditorStore } from '../map/editorStore'
import { MapSidePanel } from '../map/panels/MapSidePanel'
import { DamageDialog } from './DamageDialog'
import { EncounterPanel } from './EncounterPanel'
import { addAllTokensToEncounter, setInitiative } from './encounterActions'

const project = (): Project => useProjectStore.getState().project!
const tokenHp = (id: string) => {
  const el = project().scenes[0].map.layers[0].elements.find((e) => e.id === id)
  return el && el.type === 'token' ? el.hp.current : -1
}

beforeEach(() => {
  useEditorStore.getState().reset()
  const p = createProject('Test')
  p.scenes[0].map.layers[0].id = 'L1'
  p.scenes[0].map.layers[0].elements = [
    createToken('player', { id: 'a', label: 'Vex', x: 3, y: 5, hp: { current: 3, max: 10 } }),
    createToken('enemy', { id: 'b', label: 'Cieć 1', hp: { current: 0, max: 10 } }),
    createToken('enemy', { id: 'c', label: 'Cieć 2' }),
  ]
  useProjectStore.setState({ project: p, status: 'ready' })
  useProjectStore.temporal.getState().clear()
})

const entryOf = (tokenId: string) =>
  project().scenes[0].encounter.entries.find((e) => e.ref.kind === 'token' && e.ref.tokenId === tokenId)!.id

describe('EncounterPanel', () => {
  it('shows the empty state and adds all tokens from it', async () => {
    const user = userEvent.setup()
    render(<EncounterPanel />)
    expect(screen.getByText(/Brak uczestników/)).toBeInTheDocument()
    expect(screen.getByTestId('encounter-round')).toHaveTextContent('Runda 1')
    await user.click(screen.getByRole('button', { name: 'Dodaj wszystkie tokeny' }))
    expect(screen.getAllByTestId('encounter-row')).toHaveLength(3)
  })

  it('lists rows in initiative order, marks the active one and shows wound badges', async () => {
    const user = userEvent.setup()
    addAllTokensToEncounter()
    setInitiative(entryOf('a'), 12)
    setInitiative(entryOf('b'), 15)
    setInitiative(entryOf('c'), 4)
    render(<EncounterPanel />)
    const rows = screen.getAllByTestId('encounter-row')
    expect(rows.map((r) => within(r).getByText(/Vex|Cieć/).textContent)).toEqual(['Cieć 1', 'Vex', 'Cieć 2'])
    expect(rows.some((r) => r.hasAttribute('data-active'))).toBe(false)

    await user.click(screen.getByRole('button', { name: /^Następny$/ }))
    expect(screen.getAllByTestId('encounter-row')[0]).toHaveAttribute('data-active', 'true')
    expect(within(rows[0]).getByText('Na skraju śmierci')).toBeInTheDocument()
    expect(within(rows[1]).getByText('Ciężko ranny')).toBeInTheDocument()
    expect(within(rows[2]).queryByText(/ranny|śmierci/)).toBeNull()
  })

  it('advances the round after the last combatant', async () => {
    const user = userEvent.setup()
    addAllTokensToEncounter()
    render(<EncounterPanel />)
    const next = screen.getByRole('button', { name: /^Następny$/ })
    for (let i = 0; i < 4; i++) await user.click(next)
    expect(screen.getByTestId('encounter-round')).toHaveTextContent('Runda 2')
    await user.click(screen.getByRole('button', { name: /^Poprzedni$/ }))
    expect(screen.getByTestId('encounter-round')).toHaveTextContent('Runda 1')
  })

  it('applies quick damage and healing with −1 / +1', async () => {
    const user = userEvent.setup()
    addAllTokensToEncounter()
    render(<EncounterPanel />)
    await user.click(screen.getByRole('button', { name: 'Obrażenia −1: Vex' }))
    expect(tokenHp('a')).toBe(2)
    await user.click(screen.getByRole('button', { name: 'Leczenie +1: Vex' }))
    await user.click(screen.getByRole('button', { name: 'Leczenie +1: Vex' }))
    expect(tokenHp('a')).toBe(4)
  })

  it('applies damage from the ± popover with Enter and heals with Shift+Enter', async () => {
    const user = userEvent.setup()
    addAllTokensToEncounter()
    render(<EncounterPanel />)
    await user.click(screen.getByRole('button', { name: 'Obrażenia / leczenie: Cieć 2' }))
    await user.type(await screen.findByLabelText('Wartość'), '4{Enter}')
    expect(tokenHp('c')).toBe(6)
    await user.click(screen.getByRole('button', { name: 'Obrażenia / leczenie: Cieć 2' }))
    await user.type(await screen.findByLabelText('Wartość'), '3{Shift>}{Enter}{/Shift}')
    expect(tokenHp('c')).toBe(9)
  })

  it('edits the initiative inline', async () => {
    const user = userEvent.setup()
    addAllTokensToEncounter()
    render(<EncounterPanel />)
    const input = screen.getByLabelText('Inicjatywa: Cieć 2')
    await user.clear(input)
    await user.type(input, '17{Enter}')
    const entry = project().scenes[0].encounter.entries[0]
    expect(entry.initiative).toBe(17)
    expect(screen.getAllByTestId('encounter-row')[0]).toHaveTextContent('Cieć 2')
  })

  it('selects the token and asks the map to focus it when a row is clicked', async () => {
    const user = userEvent.setup()
    addAllTokensToEncounter()
    render(<EncounterPanel />)
    await user.click(screen.getByText('Vex'))
    const editor = useEditorStore.getState()
    expect(editor.selectedIds).toEqual(['a'])
    expect(editor.focusRequest).toMatchObject({ x: 3, y: 5 })
  })

  it('highlights the row of a token selected on the map', () => {
    addAllTokensToEncounter()
    useEditorStore.getState().setSelectedIds(['c'])
    render(<EncounterPanel />)
    const selected = screen.getAllByTestId('encounter-row').filter((r) => r.hasAttribute('data-selected-row'))
    expect(selected).toHaveLength(1)
    expect(selected[0]).toHaveTextContent('Cieć 2')
  })

  it('clears the encounter from the menu', async () => {
    const user = userEvent.setup()
    addAllTokensToEncounter()
    render(<EncounterPanel />)
    await user.click(screen.getByRole('button', { name: 'Menu walki' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Wyczyść walkę' }))
    expect(project().scenes[0].encounter.entries).toHaveLength(0)
  })
})

describe('DamageDialog', () => {
  it('opens for the target token and applies damage', async () => {
    const user = userEvent.setup()
    render(<DamageDialog />)
    expect(screen.queryByRole('dialog')).toBeNull()
    useEditorStore.getState().setDamageTargetId('c')
    await user.type(await screen.findByLabelText('Wartość'), '3')
    await user.click(screen.getByRole('button', { name: 'Obrażenia' }))
    expect(tokenHp('c')).toBe(7)
    expect(useEditorStore.getState().damageTargetId).toBeNull()
  })
})

describe('MapSidePanel', () => {
  it('has a „Walka” tab with the tracker', async () => {
    const user = userEvent.setup()
    render(<MapSidePanel />)
    await user.click(screen.getByRole('tab', { name: 'Walka' }))
    expect(useEditorStore.getState().panelTab).toBe('combat')
    expect(screen.getByTestId('encounter-panel')).toBeInTheDocument()
  })
})
