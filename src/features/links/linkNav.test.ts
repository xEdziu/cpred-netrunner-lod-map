import { beforeEach, describe, expect, it } from 'vitest'
import { createDevice, createProject } from '@/model'
import type { Project } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { useViewStore } from '@/store/viewStore'
import { useEditorStore } from '../map/editorStore'
import { useNetEditorStore } from '../net/netEditorStore'
import { focusNetSelectionOnMap, showDeviceOnMap, showNodeInNet } from './linkNav'

const key = () => {
  const p = useProjectStore.getState().project as Project
  return `${p.id}/${p.scenes[0].id}`
}

beforeEach(() => {
  useEditorStore.getState().reset()
  useNetEditorStore.getState().reset()
  useViewStore.setState({ view: 'mapa' })
  const p = createProject('Test')
  const s = p.scenes[0]
  s.net.floors = [
    { id: 'r', parentId: null, contents: [{ id: 'n1', type: 'controlNode', dv: 8, name: '' }] },
  ]
  s.map.layers[0].elements = [
    createDevice({ id: 'd1', x: 3, y: 4, nodeRef: { floorId: 'r', contentId: 'n1' } }),
    {
      id: 'g', type: 'group', x: 10, y: 0, rotation: 90, locked: false, hiddenFromPlayers: false, name: '',
      children: [createDevice({ id: 'd2', x: 2, y: 0 })],
    },
  ]
  useProjectStore.setState({ project: p, status: 'ready' })
})

describe('showNodeInNet', () => {
  it('switches to Sieć with the floor and node selected (and survives the net view binding the scene)', () => {
    showNodeInNet('r', 'n1')
    expect(useViewStore.getState().view).toBe('siec')
    const net = useNetEditorStore.getState()
    expect(net).toMatchObject({ selectedFloorId: 'r', selectedContentId: 'n1', panelTab: 'floor' })
    net.bindScene(key())
    expect(useNetEditorStore.getState()).toMatchObject({ selectedFloorId: 'r', selectedContentId: 'n1' })
  })
})

describe('showDeviceOnMap', () => {
  it('selects the device, centres the view on its absolute position and highlights its node', () => {
    expect(showDeviceOnMap('d1')).toBe(true)
    const editor = useEditorStore.getState()
    expect(editor.selectedIds).toEqual(['d1'])
    expect(editor.focusedNodeId).toBe('n1')
    expect(editor.focusRequest).toMatchObject({ x: 3, y: 4 })
    expect(useViewStore.getState().view).toBe('mapa')
  })

  it('enters the group of a grouped device and centres on its world position', () => {
    useViewStore.setState({ view: 'siec' })
    expect(showDeviceOnMap('d2')).toBe(true)
    const editor = useEditorStore.getState()
    expect(editor.groupScope).toEqual(['g'])
    expect(editor.selectedIds).toEqual(['d2'])
    expect(editor.focusedNodeId).toBeNull()
    expect(editor.focusRequest?.x).toBeCloseTo(10, 6)
    expect(editor.focusRequest?.y).toBeCloseTo(2, 6)
    expect(useViewStore.getState().view).toBe('mapa')
  })

  it('does nothing for an unknown id or a non-device', () => {
    expect(showDeviceOnMap('nope')).toBe(false)
    expect(showDeviceOnMap('g')).toBe(false)
    expect(useEditorStore.getState().selectedIds).toEqual([])
  })
})

describe('focusNetSelectionOnMap', () => {
  it('highlights the devices of the control node selected in the NET', () => {
    useNetEditorStore.getState().bindScene(key())
    useNetEditorStore.getState().selectFloor('r', 'n1')
    focusNetSelectionOnMap()
    expect(useEditorStore.getState().focusedNodeId).toBe('n1')
  })

  it('ignores a plain floor selection and leaves an existing focus alone', () => {
    useNetEditorStore.getState().bindScene(key())
    useNetEditorStore.getState().selectFloor('r')
    focusNetSelectionOnMap()
    expect(useEditorStore.getState().focusedNodeId).toBeNull()
    useEditorStore.getState().setFocusedNodeId('other')
    useNetEditorStore.getState().selectFloor('r', 'n1')
    focusNetSelectionOnMap()
    expect(useEditorStore.getState().focusedNodeId).toBe('other')
  })
})
