import { beforeEach, expect, it, vi } from 'vitest'
import { useExportStore } from '@/features/export/exportStore'
import { createProject, type MapElement } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { useEditorStore } from '../editorStore'
import { createMapMenuActions } from './mapMenuActions'

const rect = (id: string, locked = false): MapElement =>
  ({
    id, type: 'rect', x: 0, y: 0, rotation: 0, locked, hiddenFromPlayers: false,
    width: 2, height: 2, stroke: '#ffffff', fill: null, strokeWidth: 0.1,
  }) as MapElement

const steps = () => useProjectStore.temporal.getState().pastStates.length
const map = () => useProjectStore.getState().project!.scenes[0].map

beforeEach(() => {
  useEditorStore.getState().reset()
  const p = createProject('T')
  p.scenes[0].map.layers[0].elements = [rect('a'), rect('b', true)]
  useProjectStore.setState({ project: p, status: 'ready' })
  useProjectStore.temporal.getState().clear()
})

it('grid toggles are one undo step each', () => {
  const a = createMapMenuActions(vi.fn())
  a.setGridVisible(false)
  a.setSnap(false)
  expect(map().grid).toMatchObject({ visible: false, snap: false })
  expect(steps()).toBe(2)
})

it('unlocks a locked element but refuses to delete it', () => {
  const a = createMapMenuActions(vi.fn())
  a.remove(['b'])
  expect(map().layers[0].elements).toHaveLength(2)
  a.setLocked(['b'], false)
  expect(map().layers[0].elements[1].locked).toBe(false)
  a.remove(['b'])
  expect(map().layers[0].elements.map((e) => e.id)).toEqual(['a'])
})

it('opens the properties tab and the text editor at the click point', () => {
  const a = createMapMenuActions(vi.fn())
  useEditorStore.getState().setPanelTab('layers')
  a.openProperties()
  expect(useEditorStore.getState()).toMatchObject({ panelTab: 'properties', panelOpen: true })
  a.addText({ x: 2, y: 3 })
  expect(useEditorStore.getState().textEdit).toMatchObject({ elementId: null, at: { x: 2, y: 3 } })
})

it('exportImage opens the export dialog on the selection, or on the current view when nothing is selected', () => {
  const actions = createMapMenuActions(vi.fn())
  actions.exportImage()
  expect(useExportStore.getState()).toMatchObject({ open: true, settings: { view: 'map', range: 'viewport' } })
  useExportStore.getState().closeDialog()
  useEditorStore.getState().setSelectedIds(['a'])
  actions.exportImage()
  expect(useExportStore.getState().settings.range).toBe('selection')
  useExportStore.getState().closeDialog()
})
