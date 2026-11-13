import { useEffect } from 'react'
import { useEditorStore, type Tool } from './editorStore'
import { nextTurnAction, prevTurnAction } from '../encounter/encounterActions'
import type { ArrowKey } from './interaction'
import {
  combineSelection,
  copySelection,
  deleteSelection,
  duplicateSelection,
  groupSelection,
  nudgeSelection,
  pasteClipboard,
  reorderSelection,
  selectAllOnActiveLayer,
  ungroupSelection,
} from './mapCommands'
import type { CompoundOp } from '@/model'
import type { ReorderMode } from './mapActions'
import { chooseTool } from './toolActions'

export type ShortcutAction =
  | { type: 'tool'; tool: Tool }
  | { type: 'delete' }
  | { type: 'duplicate' }
  | { type: 'copy' }
  | { type: 'paste' }
  | { type: 'selectAll' }
  | { type: 'group' }
  | { type: 'ungroup' }
  | { type: 'combine'; op: CompoundOp }
  | { type: 'deselect' }
  | { type: 'nudge'; key: ArrowKey; shift: boolean }
  | { type: 'reorder'; mode: ReorderMode }
  | { type: 'nextTurn' }
  | { type: 'prevTurn' }

export interface KeyInfo {
  key: string
  code?: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  shiftKey: boolean
}

/** Tool shortcuts (lowercase key). */
export const TOOL_KEYS: Record<string, Tool> = {
  v: 'select',
  h: 'hand',
  r: 'rect',
  e: 'ellipse',
  l: 'line',
  p: 'pen',
  t: 'text',
  i: 'image',
  k: 'token',
  a: 'area',
  w: 'wall',
  d: 'device',
  u: 'accessPoint',
}

/** Tools that keep running after a placement; Esc leaves them before it clears the selection. */
const isPlacingTool = (tool: Tool): boolean =>
  tool === 'token' || tool === 'area' || tool === 'wall' || tool === 'device' || tool === 'accessPoint' || tool === 'reveal' || tool === 'hide'

const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']
const NON_TEXT_INPUTS = ['checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'range', 'file']

/** True when the key press belongs to a text field, a dialog or a menu rather than to the map. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  const input = target.closest('input')
  if (input) return !NON_TEXT_INPUTS.includes(input.type)
  if (target.closest('textarea, select')) return true
  if (target.closest('[contenteditable]:not([contenteditable="false"])')) return true
  return target.closest('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]') !== null
}

const COMBINE_CODES: Record<string, CompoundOp> = { KeyU: 'union', KeyS: 'subtract', KeyI: 'intersect', KeyX: 'exclude' }
const COMBINE_KEYS: Record<string, CompoundOp> = { u: 'union', s: 'subtract', i: 'intersect', x: 'exclude' }

/** Maps a key press to a map action, or null when it is not a map shortcut. Pure. */
export function resolveShortcut(e: KeyInfo): ShortcutAction | null {
  const mod = e.ctrlKey || e.metaKey
  const key = e.key.toLowerCase()
  if (mod) {
    if (e.altKey) {
      // Ctrl+Alt+U / S / I / X: boolean shape operations (AltGr layouts change e.key, so use the key code)
      const op = e.code ? COMBINE_CODES[e.code] : COMBINE_KEYS[key]
      return op ? { type: 'combine', op } : null
    }
    if (key === 'd') return { type: 'duplicate' }
    if (key === 'c') return { type: 'copy' }
    if (key === 'v') return { type: 'paste' }
    if (key === 'a') return { type: 'selectAll' }
    if (key === 'g') return { type: e.shiftKey ? 'ungroup' : 'group' }
    return null
  }
  if (e.altKey) return null
  if (ARROWS.includes(e.key)) return { type: 'nudge', key: e.key as ArrowKey, shift: e.shiftKey }
  if (e.key === 'Delete' || e.key === 'Backspace') return { type: 'delete' }
  if (e.key === 'Escape') return { type: 'deselect' }
  if (e.code === 'BracketRight' || e.key === ']' || e.key === '}') {
    return { type: 'reorder', mode: e.shiftKey ? 'front' : 'forward' }
  }
  if (e.code === 'BracketLeft' || e.key === '[' || e.key === '{') {
    return { type: 'reorder', mode: e.shiftKey ? 'back' : 'backward' }
  }
  if (key === 'n') return { type: e.shiftKey ? 'prevTurn' : 'nextTurn' }
  if (!e.shiftKey) {
    const tool = TOOL_KEYS[key]
    if (tool) return { type: 'tool', tool }
  }
  return null
}

/** Runs a shortcut action; returns whether it did something worth preventing the default for. */
export function runShortcut(action: ShortcutAction): boolean {
  const editor = useEditorStore.getState()
  switch (action.type) {
    case 'tool':
      chooseTool(action.tool)
      return true
    case 'delete':
      return deleteSelection() > 0
    case 'duplicate':
      return duplicateSelection().length > 0
    case 'copy':
      return copySelection() > 0
    case 'paste':
      return pasteClipboard().length > 0
    case 'selectAll':
      selectAllOnActiveLayer()
      return true
    case 'group':
      return groupSelection() !== null
    case 'ungroup':
      return ungroupSelection().length > 0
    case 'combine':
      return combineSelection(action.op) !== null
    case 'deselect':
      // placing tokens / drawing areas: Esc leaves the tool first, then the entered group
      if (isPlacingTool(editor.tool)) editor.setTool('select')
      else if (editor.groupScope.length > 0) editor.exitGroup()
      else editor.clearSelection()
      return true
    case 'nudge':
      return nudgeSelection(action.key, action.shift)
    case 'reorder':
      return reorderSelection(action.mode)
    case 'nextTurn':
      return nextTurnAction()
    case 'prevTurn':
      return prevTurnAction()
  }
}

/** Map keyboard shortcuts; mount it only while the map tab is shown. */
export function useMapShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.isComposing || isTypingTarget(e.target)) return
      const action = resolveShortcut(e)
      if (!action) return
      // leave a text selection on the page copyable
      if (action.type === 'copy' && window.getSelection()?.toString()) return
      const handled = runShortcut(action)
      // Ctrl+A / Ctrl+D / arrows must never fall through to the browser while the map owns them
      if (handled || action.type === 'selectAll' || action.type === 'duplicate' || action.type === 'group' || action.type === 'ungroup' || action.type === 'combine') {
        e.preventDefault()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
