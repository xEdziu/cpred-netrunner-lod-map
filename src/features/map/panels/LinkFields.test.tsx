import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { createAccessPoint, createDevice, createProject, createToken, projectSchema } from '@/model'
import type { DeviceElement, Project } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { useViewStore } from '@/store/viewStore'
import { useEditorStore } from '../editorStore'
import { PropertiesPanel } from './PropertiesPanel'

const project = (): Project => useProjectStore.getState().project!
const elements = () => project().scenes[0].map.layers[0].elements
const device = (id: string) => elements().find((e) => e.id === id) as DeviceElement
const steps = () => useProjectStore.temporal.getState().pastStates.length
const select = (...ids: string[]) => useEditorStore.getState().setSelectedIds(ids)

function setup(withNodes = true) {
  useEditorStore.getState().reset()
  useViewStore.setState({ view: 'mapa' })
  const p = createProject('Test')
  const s = p.scenes[0]
  s.net.floors = withNodes
    ? [
        { id: 'r', parentId: null, contents: [{ id: 'n1', type: 'controlNode', dv: 8, name: '' }] },
        { id: 'a', parentId: 'r', contents: [{ id: 'n2', type: 'controlNode', dv: 10, name: 'Brama' }] },
      ]
    : [{ id: 'r', parentId: null, contents: [] }]
  s.map.layers[0].elements = [
    createDevice({ id: 'd1', label: 'Kamera' }),
    createDevice({ id: 'd2', nodeRef: withNodes ? { floorId: 'a', contentId: 'n2' } : null }),
    createAccessPoint({ id: 'ap', x: 0, y: 0, rangeM: 6 }),
    createToken('player', { id: 't1', label: 'Vex', x: 2, y: 0 }),
    createToken('enemy', { id: 't2', label: '', x: 5, y: 0 }),
    createToken('enemy', { id: 't3', label: 'Daleko', x: 30, y: 0 }),
  ]
  useProjectStore.setState({ project: p, status: 'ready' })
  useProjectStore.temporal.getState().clear()
}

describe('device „Węzeł kontrolny”', () => {
  beforeEach(() => setup())

  it('lists the nodes, links in one undo step and keeps the project valid', async () => {
    const user = userEvent.setup()
    select('d1')
    render(<PropertiesPanel />)
    const field = screen.getByLabelText('Węzeł kontrolny')
    expect(field).toHaveValue('')
    expect([...(field as HTMLSelectElement).options].map((o) => o.text)).toEqual([
      'Brak',
      'Piętro 1 · Węzeł kontrolny PT 8',
      'Piętro 2 · Węzeł kontrolny PT 10 – Brama',
    ])
    expect(screen.queryByRole('button', { name: /Przejdź do węzła/ })).toBeNull()
    await user.selectOptions(field, 'n2')
    expect(device('d1').nodeRef).toEqual({ floorId: 'a', contentId: 'n2' })
    expect(steps()).toBe(1)
    expect(projectSchema.safeParse(project()).success).toBe(true)
    expect(screen.getByRole('button', { name: /Przejdź do węzła/ })).toBeInTheDocument()
    await user.selectOptions(field, '')
    expect(device('d1').nodeRef).toBeNull()
  })

  it('applies the choice to every selected device as ONE undo step', async () => {
    const user = userEvent.setup()
    select('d1', 'd2', 't1')
    render(<PropertiesPanel />)
    const field = screen.getByLabelText('Węzeł kontrolny') as HTMLSelectElement
    expect(field).toHaveValue('__mixed')
    expect(field.options[0].text).toBe('Różne')
    await user.selectOptions(field, 'n1')
    expect(device('d1').nodeRef).toEqual({ floorId: 'r', contentId: 'n1' })
    expect(device('d2').nodeRef).toEqual({ floorId: 'r', contentId: 'n1' })
    expect(steps()).toBe(1)
    useProjectStore.temporal.getState().undo()
    expect(device('d1').nodeRef).toBeNull()
    expect(device('d2').nodeRef).toEqual({ floorId: 'a', contentId: 'n2' })
  })

  it('jumps to the node in the Sieć tab', async () => {
    const user = userEvent.setup()
    select('d2')
    render(<PropertiesPanel />)
    await user.click(screen.getByRole('button', { name: /Przejdź do węzła/ }))
    expect(useViewStore.getState().view).toBe('siec')
  })

  it('is absent for selections without devices', () => {
    select('t1')
    render(<PropertiesPanel />)
    expect(screen.queryByLabelText('Węzeł kontrolny')).toBeNull()
  })
})

describe('device without control nodes in the NET', () => {
  beforeEach(() => setup(false))

  it('shows the empty state with a way to the Sieć tab', async () => {
    const user = userEvent.setup()
    select('d1')
    render(<PropertiesPanel />)
    expect(screen.getByText('Brak węzłów kontrolnych w Sieci')).toBeInTheDocument()
    expect(screen.queryByLabelText('Węzeł kontrolny')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Przejdź do Sieci' }))
    expect(useViewStore.getState().view).toBe('siec')
  })
})

describe('access point „W zasięgu”', () => {
  beforeEach(() => setup())

  it('names the tokens in reach (nearest first, „Token” for unnamed ones)', () => {
    select('ap')
    render(<PropertiesPanel />)
    expect(screen.getByTestId('ap-in-range')).toHaveTextContent('W zasięgu: Vex, Token')
  })

  it('says nobody is in reach', () => {
    useProjectStore.getState().updateProject((d) => {
      d.scenes[0].map.layers[0].elements = d.scenes[0].map.layers[0].elements.filter((e) => e.type !== 'token')
    })
    select('ap')
    render(<PropertiesPanel />)
    expect(screen.getByTestId('ap-in-range')).toHaveTextContent('Nikt w zasięgu')
  })

  it('follows a token drag in progress (live patches)', () => {
    select('ap')
    render(<PropertiesPanel />)
    expect(screen.getByTestId('ap-in-range')).toHaveTextContent('Vex')
    // the token being dragged leaves the range before anything is written to the project
    act(() => useEditorStore.getState().setLivePatches({ t1: { x: 40, y: 0 }, t2: { x: 40, y: 0 } }))
    expect(screen.getByTestId('ap-in-range')).toHaveTextContent('Nikt w zasięgu')
  })
})
