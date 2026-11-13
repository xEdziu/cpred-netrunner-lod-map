import { beforeEach, describe, expect, it } from 'vitest'
import { useEditorStore } from './editorStore'

beforeEach(() => useEditorStore.getState().reset())

describe('editorStore', () => {
  it('defaults to the select tool with empty selection', () => {
    const s = useEditorStore.getState()
    expect(s.tool).toBe('select')
    expect(s.selectedIds).toEqual([])
    expect(s.activeLayerId).toBeNull()
  })
  it('keeps a separate view per scene', () => {
    useEditorStore.getState().setView('a', { x: 1, y: 2, zoom: 3 })
    useEditorStore.getState().setView('b', { x: 4, y: 5, zoom: 0.5 })
    expect(useEditorStore.getState().getView('c')).toBeUndefined()
    expect(useEditorStore.getState().getView('a')).toEqual({ x: 1, y: 2, zoom: 3 })
    expect(useEditorStore.getState().getView('b')).toEqual({ x: 4, y: 5, zoom: 0.5 })
  })
  it('sets tool and selection', () => {
    useEditorStore.getState().setTool('hand')
    useEditorStore.getState().setSelectedIds(['x'])
    expect(useEditorStore.getState().tool).toBe('hand')
    expect(useEditorStore.getState().selectedIds).toEqual(['x'])
  })
})

describe('selection helpers', () => {
  it('toggles and clears', () => {
    const s = useEditorStore.getState()
    s.toggleSelected('a')
    s.toggleSelected('b')
    s.toggleSelected('a')
    expect(useEditorStore.getState().selectedIds).toEqual(['b'])
    useEditorStore.getState().clearSelection()
    expect(useEditorStore.getState().selectedIds).toEqual([])
  })
  it('prunes vanished ids and keeps the array identity when nothing changed', () => {
    useEditorStore.getState().setSelectedIds(['a', 'b', 'c'])
    const before = useEditorStore.getState().selectedIds
    useEditorStore.getState().pruneSelection(new Set(['a', 'b', 'c', 'd']))
    expect(useEditorStore.getState().selectedIds).toBe(before)
    useEditorStore.getState().pruneSelection(new Set(['b']))
    expect(useEditorStore.getState().selectedIds).toEqual(['b'])
  })
  it('keeps a clipboard with a paste counter and clears it on reset', () => {
    useEditorStore.getState().bumpPasteCount() // no clipboard: no-op
    expect(useEditorStore.getState().clipboard).toBeNull()
    useEditorStore.getState().setClipboard({ elements: [], pasteCount: 0 })
    useEditorStore.getState().bumpPasteCount()
    expect(useEditorStore.getState().clipboard?.pasteCount).toBe(1)
    useEditorStore.getState().reset()
    expect(useEditorStore.getState().clipboard).toBeNull()
  })
  it('tracks the side panel', () => {
    useEditorStore.getState().setPanelOpen(true)
    useEditorStore.getState().setPanelTab('layers')
    expect(useEditorStore.getState().panelOpen).toBe(true)
    expect(useEditorStore.getState().panelTab).toBe('layers')
  })
})

describe('focusedNodeId', () => {
  it('is set explicitly and cleared by every selection change', () => {
    const s = useEditorStore.getState()
    s.setSelectedIds(['d1'])
    s.setFocusedNodeId('n1')
    expect(useEditorStore.getState().focusedNodeId).toBe('n1')
    useEditorStore.getState().toggleSelected('d2')
    expect(useEditorStore.getState().focusedNodeId).toBeNull()
    useEditorStore.getState().setFocusedNodeId('n1')
    useEditorStore.getState().setSelectedIds(['d3'])
    expect(useEditorStore.getState().focusedNodeId).toBeNull()
  })

  it('is cleared by Esc / a click on empty ground even without a selection', () => {
    useEditorStore.getState().setFocusedNodeId('n1')
    useEditorStore.getState().clearSelection()
    expect(useEditorStore.getState().focusedNodeId).toBeNull()
  })

  it('keeps the placement options of the device tools', () => {
    useEditorStore.getState().setDeviceKind('drone')
    useEditorStore.getState().setAccessPointRangeM(8)
    expect(useEditorStore.getState()).toMatchObject({ deviceKind: 'drone', accessPointRangeM: 8 })
    useEditorStore.getState().reset()
    expect(useEditorStore.getState()).toMatchObject({ deviceKind: 'camera', accessPointRangeM: 6 })
  })
})
