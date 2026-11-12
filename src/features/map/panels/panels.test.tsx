import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { createProject, createToken, projectSchema } from '@/model'
import type { MapElement, Project } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { useEditorStore } from '../editorStore'
import { LayersPanel } from './LayersPanel'
import { MapSidePanel } from './MapSidePanel'
import { PropertiesPanel } from './PropertiesPanel'

const rect = (id: string, extra: Partial<MapElement> = {}): MapElement =>
  ({
    id,
    type: 'rect',
    x: 1,
    y: 2,
    rotation: 0,
    locked: false,
    hiddenFromPlayers: false,
    width: 2,
    height: 3,
    stroke: '#ffffff',
    fill: null,
    strokeWidth: 0.1,
    ...extra,
  }) as MapElement

const project = (): Project => useProjectStore.getState().project!
const layers = () => project().scenes[0].map.layers
const steps = () => useProjectStore.temporal.getState().pastStates.length
const select = (...ids: string[]) => useEditorStore.getState().setSelectedIds(ids)

beforeEach(() => {
  useEditorStore.getState().reset()
  const p = createProject('Test')
  p.scenes[0].map.layers[0].id = 'L1'
  p.scenes[0].map.layers[0].elements = [
    rect('r1'),
    rect('r2', { x: 5 }),
    createToken('enemy', { id: 'tk', label: 'Goon' }),
  ]
  p.scenes[0].map.layers.push({ id: 'L2', name: 'Górna', visible: true, locked: false, elements: [] })
  useProjectStore.setState({ project: p, status: 'ready' })
  useEditorStore.getState().setActiveLayerId('L2')
  useProjectStore.temporal.getState().clear()
})

describe('PropertiesPanel', () => {
  it('shows a hint without selection', () => {
    render(<PropertiesPanel />)
    expect(screen.getByText(/Zaznacz element na mapie/)).toBeInTheDocument()
  })

  it('edits a rectangle: metres with one decimal, one undo step per committed field', async () => {
    const user = userEvent.setup()
    select('r1')
    render(<PropertiesPanel />)
    expect(screen.getByText('Prostokąt')).toBeInTheDocument()
    const width = screen.getByLabelText('Szerokość (m)')
    expect(width).toHaveValue('2.0')
    await user.clear(width)
    await user.type(width, '4,26')
    await user.keyboard('{Enter}')
    expect(layers()[0].elements[0]).toMatchObject({ width: 4.3, height: 3 })
    expect(steps()).toBe(1)
    expect(projectSchema.safeParse(project()).success).toBe(true)
    expect(width).toHaveValue('4.3')
  })

  it('rejects a non-positive size and reverts the field', async () => {
    const user = userEvent.setup()
    select('r1')
    render(<PropertiesPanel />)
    const height = screen.getByLabelText('Wysokość (m)')
    await user.clear(height)
    await user.type(height, '0')
    expect(height).toHaveAttribute('aria-invalid', 'true')
    await user.tab()
    expect(height).toHaveValue('3.0')
    expect(steps()).toBe(0)
  })

  it('does not commit when the value is unchanged', async () => {
    const user = userEvent.setup()
    select('r1')
    render(<PropertiesPanel />)
    const x = screen.getByLabelText('X (m)')
    await user.click(x)
    await user.tab()
    expect(steps()).toBe(0)
  })

  it('commits a hex colour and toggles the fill off/on', async () => {
    const user = userEvent.setup()
    select('r1')
    render(<PropertiesPanel />)
    const hex = screen.getByLabelText('Kolor linii – kod szesnastkowy')
    await user.clear(hex)
    await user.type(hex, 'ff0000{Enter}')
    expect(layers()[0].elements[0]).toMatchObject({ stroke: '#ff0000' })
    const none = screen.getByRole('checkbox', { name: 'Brak' })
    expect(none).toBeChecked()
    await user.click(none)
    expect(layers()[0].elements[0]).toMatchObject({ fill: '#ff0000' })
    await user.click(screen.getByRole('checkbox', { name: 'Brak' }))
    expect(layers()[0].elements[0]).toMatchObject({ fill: null })
    expect(steps()).toBe(3)
  })

  it('edits token fields with labels from the model', async () => {
    const user = userEvent.setup()
    select('tk')
    render(<PropertiesPanel />)
    expect(screen.getAllByText('Żeton').length).toBeGreaterThan(0)
    const label = screen.getByLabelText('Etykieta')
    await user.clear(label)
    await user.type(label, 'Boss{Enter}')
    await user.selectOptions(screen.getByLabelText('Strona'), 'Neutralny')
    const max = screen.getByLabelText('HP maks.')
    await user.clear(max)
    await user.type(max, '4{Enter}')
    expect(layers()[0].elements[2]).toMatchObject({ label: 'Boss', side: 'neutral', hp: { current: 4, max: 4 } })
    expect(projectSchema.safeParse(project()).success).toBe(true)
  })

  it('shows only common fields for a multi-selection and applies them to all', async () => {
    const user = userEvent.setup()
    select('r1', 'r2', 'tk')
    render(<PropertiesPanel />)
    expect(screen.getByText('Zaznaczono: 3 elementy')).toBeInTheDocument()
    expect(screen.queryByLabelText('X (m)')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Etykieta')).not.toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Zablokuj' }))
    expect(layers()[0].elements.map((e) => e.locked)).toEqual([true, true, true])
    expect(steps()).toBe(1)
    await user.click(screen.getByRole('checkbox', { name: 'Ukryj przed graczami' }))
    expect(layers()[0].elements.every((e) => e.hiddenFromPlayers)).toBe(true)
    // stroke only applies to the rectangles
    const hex = screen.getByLabelText('Kolor linii – kod szesnastkowy')
    await user.clear(hex)
    await user.type(hex, '#00ff00{Enter}')
    expect(layers()[0].elements.map((e) => ('stroke' in e ? e.stroke : null))).toEqual(['#00ff00', '#00ff00', null])
  })

  it('edits an access point range', async () => {
    const user = userEvent.setup()
    useProjectStore.getState().updateProject((p) => {
      p.scenes[0].map.layers[0].elements.push({
        id: 'ap',
        type: 'accessPoint',
        x: 0,
        y: 0,
        rotation: 0,
        locked: false,
        hiddenFromPlayers: false,
        label: '',
        rangeM: 6,
      })
    })
    select('ap')
    render(<PropertiesPanel />)
    await user.click(screen.getByRole('button', { name: '8 m' }))
    expect(layers()[0].elements.at(-1)).toMatchObject({ rangeM: 8 })
  })
})

describe('LayersPanel', () => {
  it('lists layers top to bottom (front first) and marks the active one', () => {
    render(<LayersPanel />)
    const items = within(screen.getByRole('list', { name: 'Warstwy mapy' })).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('Górna')
    expect(items[1]).toHaveTextContent('Warstwa 1')
    expect(items[0]).toHaveAttribute('aria-current', 'true')
  })

  it('sets the active layer on click', async () => {
    const user = userEvent.setup()
    render(<LayersPanel />)
    await user.click(screen.getByRole('button', { name: 'Aktywna warstwa: Warstwa 1' }))
    expect(useEditorStore.getState().activeLayerId).toBe('L1')
  })

  it('adds a layer on top and activates it', async () => {
    const user = userEvent.setup()
    render(<LayersPanel />)
    await user.click(screen.getByRole('button', { name: 'Dodaj warstwę' }))
    expect(layers()).toHaveLength(3)
    expect(useEditorStore.getState().activeLayerId).toBe(layers()[2].id)
    expect(steps()).toBe(1)
  })

  it('renames inline on Enter and cancels on Escape', async () => {
    const user = userEvent.setup()
    render(<LayersPanel />)
    await user.click(screen.getByRole('button', { name: 'Zmień nazwę warstwy Górna' }))
    const input = screen.getByRole('textbox', { name: /Nazwa warstwy/ })
    await user.clear(input)
    await user.type(input, 'Sufit{Enter}')
    expect(layers()[1].name).toBe('Sufit')
    await user.click(screen.getByRole('button', { name: 'Zmień nazwę warstwy Sufit' }))
    await user.type(screen.getByRole('textbox', { name: /Nazwa warstwy/ }), 'xx{Escape}')
    expect(layers()[1].name).toBe('Sufit')
    expect(steps()).toBe(1)
  })

  it('toggles visibility and lock, and reorders', async () => {
    const user = userEvent.setup()
    render(<LayersPanel />)
    await user.click(screen.getByRole('button', { name: 'Ukryj warstwę Górna' }))
    await user.click(screen.getByRole('button', { name: 'Zablokuj warstwę Warstwa 1' }))
    expect(layers().map((l) => [l.visible, l.locked])).toEqual([
      [true, true],
      [false, false],
    ])
    expect(screen.getByRole('button', { name: 'Przenieś warstwę Górna wyżej' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Przenieś warstwę Górna niżej' }))
    expect(layers().map((l) => l.id)).toEqual(['L2', 'L1'])
  })

  it('deletes an empty layer at once and asks before deleting a non-empty one', async () => {
    const user = userEvent.setup()
    render(<LayersPanel />)
    await user.click(screen.getByRole('button', { name: 'Usuń warstwę Warstwa 1' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('3 elementy')
    await user.click(screen.getByRole('button', { name: 'Anuluj' }))
    expect(layers()).toHaveLength(2)
    await user.click(screen.getByRole('button', { name: 'Usuń warstwę Warstwa 1' }))
    await user.click(screen.getByRole('button', { name: 'Usuń warstwę' }))
    expect(layers().map((l) => l.id)).toEqual(['L2'])
    expect(steps()).toBe(1)
    // the last layer cannot be deleted
    expect(screen.getByRole('button', { name: 'Usuń warstwę Górna' })).toBeDisabled()
  })

  it('offers to unlock locked elements of a layer', async () => {
    const user = userEvent.setup()
    useProjectStore.getState().updateProject((p) => {
      p.scenes[0].map.layers[0].elements[0].locked = true
    })
    render(<LayersPanel />)
    await user.click(screen.getByRole('button', { name: /Odblokuj elementy \(1\)/ }))
    expect(layers()[0].elements[0].locked).toBe(false)
  })
})

describe('MapSidePanel', () => {
  it('switches between the properties and layers tabs', async () => {
    const user = userEvent.setup()
    render(<MapSidePanel />)
    expect(screen.getByRole('tab', { name: 'Właściwości' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText(/Zaznacz element na mapie/)).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Warstwy' }))
    expect(useEditorStore.getState().panelTab).toBe('layers')
    expect(screen.getByRole('button', { name: 'Dodaj warstwę' })).toBeInTheDocument()
  })
})
