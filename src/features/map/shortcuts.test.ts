import { beforeEach, describe, expect, it } from 'vitest'
import { createProject } from '@/model'
import type { MapElement } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { useEditorStore } from './editorStore'
import { isTypingTarget, resolveShortcut, runShortcut, type KeyInfo } from './shortcuts'

const key = (k: string, extra: Partial<KeyInfo> = {}): KeyInfo => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...extra,
})

describe('resolveShortcut', () => {
  it('maps tools and editing keys', () => {
    expect(resolveShortcut(key('v'))).toEqual({ type: 'tool', tool: 'select' })
    expect(resolveShortcut(key('H'))).toEqual({ type: 'tool', tool: 'hand' })
    expect(resolveShortcut(key('Delete'))).toEqual({ type: 'delete' })
    expect(resolveShortcut(key('Backspace'))).toEqual({ type: 'delete' })
    expect(resolveShortcut(key('Escape'))).toEqual({ type: 'deselect' })
  })
  it('maps the drawing tool keys', () => {
    const tools = { v: 'select', h: 'hand', r: 'rect', e: 'ellipse', l: 'line', p: 'pen', t: 'text', i: 'image', k: 'token', a: 'area', w: 'wall', d: 'device', u: 'accessPoint' }
    for (const [k, tool] of Object.entries(tools)) {
      expect(resolveShortcut(key(k))).toEqual({ type: 'tool', tool })
      expect(resolveShortcut(key(k.toUpperCase()))).toEqual({ type: 'tool', tool })
      expect(resolveShortcut(key(k, { shiftKey: true }))).toBeNull()
      expect(resolveShortcut(key(k, { altKey: true }))).toBeNull()
    }
  })
  it('maps ctrl combinations', () => {
    expect(resolveShortcut(key('d', { ctrlKey: true }))).toEqual({ type: 'duplicate' })
    expect(resolveShortcut(key('c', { metaKey: true }))).toEqual({ type: 'copy' })
    expect(resolveShortcut(key('v', { ctrlKey: true }))).toEqual({ type: 'paste' })
    expect(resolveShortcut(key('a', { ctrlKey: true }))).toEqual({ type: 'selectAll' })
    expect(resolveShortcut(key('z', { ctrlKey: true }))).toBeNull() // undo lives elsewhere
  })
  it('maps arrows and z-order brackets', () => {
    expect(resolveShortcut(key('ArrowLeft', { shiftKey: true }))).toEqual({ type: 'nudge', key: 'ArrowLeft', shift: true })
    expect(resolveShortcut(key(']'))).toEqual({ type: 'reorder', mode: 'forward' })
    expect(resolveShortcut(key('['))).toEqual({ type: 'reorder', mode: 'backward' })
    expect(resolveShortcut(key('}', { code: 'BracketRight', shiftKey: true }))).toEqual({ type: 'reorder', mode: 'front' })
    expect(resolveShortcut(key('{', { code: 'BracketLeft', shiftKey: true }))).toEqual({ type: 'reorder', mode: 'back' })
  })
  it('maps N / Shift+N to the next / previous turn', () => {
    expect(resolveShortcut(key('n'))).toEqual({ type: 'nextTurn' })
    expect(resolveShortcut(key('N', { shiftKey: true }))).toEqual({ type: 'prevTurn' })
    expect(resolveShortcut(key('n', { ctrlKey: true }))).toBeNull()
    expect(resolveShortcut(key('n', { altKey: true }))).toBeNull()
  })
  it('ignores unrelated keys and alt combinations', () => {
    expect(resolveShortcut(key('q'))).toBeNull()
    expect(resolveShortcut(key('v', { altKey: true }))).toBeNull()
    expect(resolveShortcut(key('v', { shiftKey: true }))).toBeNull()
  })
})

describe('isTypingTarget', () => {
  it('treats text fields, selects and dialogs as typing', () => {
    document.body.innerHTML = `
      <input id="t" type="text" /><input id="c" type="checkbox" /><textarea id="a"></textarea>
      <select id="s"></select><button id="b"></button>
      <div role="alertdialog"><button id="d"></button></div>`
    const byId = (id: string) => document.getElementById(id)
    expect(isTypingTarget(byId('t'))).toBe(true)
    expect(isTypingTarget(byId('a'))).toBe(true)
    expect(isTypingTarget(byId('s'))).toBe(true)
    expect(isTypingTarget(byId('d'))).toBe(true)
    expect(isTypingTarget(byId('c'))).toBe(false)
    expect(isTypingTarget(byId('b'))).toBe(false)
    expect(isTypingTarget(document.body)).toBe(false)
    expect(isTypingTarget(null)).toBe(false)
    document.body.innerHTML = ''
  })
})

const rect = (id: string, x: number, extra: Partial<MapElement> = {}): MapElement =>
  ({
    id,
    type: 'rect',
    x,
    y: 0,
    rotation: 0,
    locked: false,
    hiddenFromPlayers: false,
    width: 2,
    height: 2,
    stroke: '#ffffff',
    fill: null,
    strokeWidth: 0.1,
    ...extra,
  }) as MapElement

describe('runShortcut', () => {
  beforeEach(() => {
    useEditorStore.getState().reset()
    const p = createProject('T')
    p.scenes[0].map.layers[0].id = 'L1'
    p.scenes[0].map.layers[0].elements = [rect('a', 0), rect('b', 10), rect('c', 20, { locked: true })]
    useProjectStore.setState({ project: p, status: 'ready' })
    useEditorStore.getState().setActiveLayerId('L1')
    useProjectStore.temporal.getState().clear()
  })
  const els = () => useProjectStore.getState().project!.scenes[0].map.layers[0].elements

  it('selects all selectable elements on the active layer', () => {
    runShortcut({ type: 'selectAll' })
    expect(useEditorStore.getState().selectedIds).toEqual(['a', 'b'])
  })
  it('deletes only editable selected elements and clears the selection', () => {
    useEditorStore.getState().setSelectedIds(['a', 'c'])
    runShortcut({ type: 'delete' })
    expect(els().map((e) => e.id)).toEqual(['b', 'c'])
    expect(useEditorStore.getState().selectedIds).toEqual([])
  })
  it('duplicates, selecting the copies', () => {
    useEditorStore.getState().setSelectedIds(['a'])
    runShortcut({ type: 'duplicate' })
    const sel = useEditorStore.getState().selectedIds
    expect(sel).toHaveLength(1)
    expect(sel[0]).not.toBe('a')
    expect(els().find((e) => e.id === sel[0])).toMatchObject({ x: 2, y: 2 })
  })
  it('copy + paste creates new elements and selects them', () => {
    useEditorStore.getState().setSelectedIds(['b'])
    runShortcut({ type: 'copy' })
    runShortcut({ type: 'paste' })
    const sel = useEditorStore.getState().selectedIds
    expect(els()).toHaveLength(4)
    expect(els().find((e) => e.id === sel[0])).toMatchObject({ x: 12, y: 2 })
  })
  it('nudges 0.5 m, or one cell with Shift, in one step each', () => {
    useEditorStore.getState().setSelectedIds(['a', 'b'])
    runShortcut({ type: 'nudge', key: 'ArrowRight', shift: false })
    expect(els().map((e) => e.x)).toEqual([0.5, 10.5, 20])
    runShortcut({ type: 'nudge', key: 'ArrowDown', shift: true })
    expect(els().map((e) => e.y)).toEqual([2, 2, 0])
    expect(useProjectStore.temporal.getState().pastStates).toHaveLength(2)
  })
  it('does not move locked selected elements', () => {
    useEditorStore.getState().setSelectedIds(['c'])
    runShortcut({ type: 'nudge', key: 'ArrowRight', shift: false })
    expect(els()[2].x).toBe(20)
  })
  it('reorders and switches tools, Esc deselects', () => {
    useEditorStore.getState().setSelectedIds(['a'])
    runShortcut({ type: 'reorder', mode: 'front' })
    expect(els().map((e) => e.id)).toEqual(['b', 'c', 'a'])
    runShortcut({ type: 'tool', tool: 'hand' })
    expect(useEditorStore.getState().tool).toBe('hand')
    runShortcut({ type: 'deselect' })
    expect(useEditorStore.getState().selectedIds).toEqual([])
  })
})

describe('device tools', () => {
  it('Esc leaves the device / access point tool before clearing the selection', () => {
    for (const tool of ['device', 'accessPoint'] as const) {
      useEditorStore.getState().setSelectedIds(['a'])
      useEditorStore.getState().setTool(tool)
      runShortcut({ type: 'deselect' })
      expect(useEditorStore.getState().tool).toBe('select')
      expect(useEditorStore.getState().selectedIds).toEqual(['a'])
    }
  })
})
