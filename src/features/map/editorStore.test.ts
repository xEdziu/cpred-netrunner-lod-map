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
