import { beforeEach, describe, expect, it } from 'vitest'
import { createDevice, createProject, createToken, projectSchema } from '@/model'
import type { DeviceElement, MapElement, Project } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { deleteFloor, removeContent } from '../net/netActions'
import { linkDevice, linkDevices, unlinkAllFromNode } from './linkActions'

const project = (): Project => useProjectStore.getState().project as Project
const steps = () => useProjectStore.temporal.getState().pastStates.length
const device = (id: string): DeviceElement => {
  const found: DeviceElement[] = []
  const visit = (els: MapElement[]) =>
    els.forEach((el) => {
      if (el.type === 'device' && el.id === id) found.push(el)
      if (el.type === 'group') visit(el.children)
    })
  project().scenes[0].map.layers.forEach((l) => visit(l.elements))
  return found[0]
}

const N1 = { floorId: 'a', contentId: 'n1' }
const N2 = { floorId: 'b', contentId: 'n2' }

beforeEach(() => {
  const p = createProject('Test')
  const s = p.scenes[0]
  s.net.floors = [
    { id: 'r', parentId: null, contents: [] },
    {
      id: 'a',
      parentId: 'r',
      contents: [
        { id: 'n1', type: 'controlNode', dv: 8, name: '' },
        { id: 'pw', type: 'password', dv: 8 },
      ],
    },
    { id: 'b', parentId: 'a', contents: [{ id: 'n2', type: 'controlNode', dv: 10, name: 'X' }] },
  ]
  s.map.layers[0].elements = [
    createDevice({ id: 'd1' }),
    createDevice({ id: 'd2' }),
    {
      id: 'g',
      type: 'group',
      x: 0,
      y: 0,
      rotation: 0,
      locked: false,
      hiddenFromPlayers: false,
      name: '',
      children: [createDevice({ id: 'd3' }), createToken('player', { id: 'tk' })],
    },
  ]
  useProjectStore.setState({ project: p, status: 'ready' })
  useProjectStore.temporal.getState().clear()
})

describe('linkDevice', () => {
  it('links one device in one undo step and keeps the project valid', () => {
    expect(linkDevice('d1', N1)).toBe(true)
    expect(device('d1').nodeRef).toEqual(N1)
    expect(steps()).toBe(1)
    expect(projectSchema.safeParse(project()).success).toBe(true)
  })

  it('moves an existing link to another node and unlinks with null', () => {
    linkDevice('d1', N1)
    expect(linkDevice('d1', N2)).toBe(true)
    expect(device('d1').nodeRef).toEqual(N2)
    expect(linkDevice('d1', null)).toBe(true)
    expect(device('d1').nodeRef).toBeNull()
    expect(steps()).toBe(3)
  })

  it('does nothing (no undo step) when the link would not change', () => {
    linkDevice('d1', N1)
    const before = project()
    expect(linkDevice('d1', N1)).toBe(false)
    expect(linkDevice('d2', null)).toBe(false)
    expect(project()).toBe(before)
    expect(steps()).toBe(1)
  })

  it('refuses a reference that is not a control node', () => {
    const before = project()
    expect(linkDevice('d1', { floorId: 'a', contentId: 'pw' })).toBe(false)
    expect(linkDevice('d1', { floorId: 'a', contentId: 'nope' })).toBe(false)
    expect(linkDevice('d1', { floorId: 'zz', contentId: 'n1' })).toBe(false)
    expect(project()).toBe(before)
  })

  it('skips ids that are not devices', () => {
    expect(linkDevices(['tk', 'missing'], N1)).toBe(false)
  })
})

describe('linkDevices', () => {
  it('links a multi-selection (grouped devices included) in ONE undo step', () => {
    linkDevice('d1', N2)
    useProjectStore.temporal.getState().clear()
    expect(linkDevices(['d1', 'd2', 'd3', 'tk'], N1)).toBe(true)
    expect([device('d1'), device('d2'), device('d3')].map((d) => d.nodeRef)).toEqual([N1, N1, N1])
    expect(steps()).toBe(1)
    useProjectStore.temporal.getState().undo()
    expect(device('d1').nodeRef).toEqual(N2)
    expect(device('d2').nodeRef).toBeNull()
  })

  it('unlinks a selection with null', () => {
    linkDevices(['d1', 'd2'], N1)
    expect(linkDevices(['d1', 'd2'], null)).toBe(true)
    expect(device('d1').nodeRef).toBeNull()
  })
})

describe('unlinkAllFromNode', () => {
  it('clears every link to the node and leaves the others', () => {
    linkDevices(['d1', 'd3'], N1)
    linkDevice('d2', N2)
    useProjectStore.temporal.getState().clear()
    expect(unlinkAllFromNode('n1')).toBe(true)
    expect(device('d1').nodeRef).toBeNull()
    expect(device('d3').nodeRef).toBeNull()
    expect(device('d2').nodeRef).toEqual(N2)
    expect(steps()).toBe(1)
    expect(unlinkAllFromNode('n1')).toBe(false)
  })
})

describe('integrity with the NET editing', () => {
  it('removing a node or its floor still nulls the references', () => {
    linkDevices(['d1', 'd3'], N1)
    linkDevice('d2', N2)
    removeContent('a', 'n1')
    expect(device('d1').nodeRef).toBeNull()
    expect(device('d3').nodeRef).toBeNull()
    expect(device('d2').nodeRef).toEqual(N2)
    deleteFloor('b', 'subtree')
    expect(device('d2').nodeRef).toBeNull()
    expect(projectSchema.safeParse(project()).success).toBe(true)
  })
})
