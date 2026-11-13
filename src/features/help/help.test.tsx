import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { GESTURE_DEFS, SHORTCUT_DEFS, SHORTCUT_GROUPS, TOOL_SHORTCUTS, comboKey } from '../map/shortcutDefs'
import { resolveShortcut, TOOL_KEYS, type KeyInfo } from '../map/shortcuts'
import { buildHelpSections, GESTURES_TITLE, isHelpKey } from './helpContent'
import { HelpDialog } from './HelpDialog'
import { useHelpStore } from './helpStore'

const info = (e: Partial<KeyInfo> & { key: string }): KeyInfo => ({
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...e,
})

describe('shortcut definitions', () => {
  it('have unique ids and unique combos per scope', () => {
    const ids = SHORTCUT_DEFS.map((d) => d.id)
    expect(new Set(ids).size).toBe(ids.length)
    const combos = SHORTCUT_DEFS.flatMap((d) => d.combos.map((c) => comboKey(d, c)))
    expect(new Set(combos).size).toBe(combos.length)
  })
  it('use known groups and carry a description', () => {
    for (const d of SHORTCUT_DEFS) {
      expect(SHORTCUT_GROUPS).toContain(d.group)
      expect(d.description.length).toBeGreaterThan(2)
      expect(d.combos.length).toBeGreaterThan(0)
    }
  })
  it('feed TOOL_KEYS', () => {
    expect(Object.keys(TOOL_KEYS).sort()).toEqual(TOOL_SHORTCUTS.map((t) => t.key).sort())
  })
  it('match what resolveShortcut does', () => {
    for (const d of SHORTCUT_DEFS) {
      if (d.resolves) expect(resolveShortcut(info(d.resolves.event)), d.id).toEqual(d.resolves.action)
    }
  })
})

describe('help content', () => {
  it('lists every definition and gesture exactly once', () => {
    const entries = buildHelpSections().flatMap((s) => s.entries.map((e) => e.id))
    expect(new Set(entries).size).toBe(entries.length)
    expect([...entries].sort()).toEqual([...SHORTCUT_DEFS.map((d) => d.id), ...GESTURE_DEFS.map((g) => g.id)].sort())
  })
  it('shows every combo of every definition, grouped', () => {
    const sections = buildHelpSections()
    for (const d of SHORTCUT_DEFS) {
      const section = sections.find((s) => s.title === d.group)
      expect(section?.entries.find((e) => e.id === d.id)?.keys).toEqual(d.combos)
    }
    expect(sections.at(-1)?.title).toBe(GESTURES_TITLE)
  })
  it('recognises ? and nothing with Ctrl / Alt', () => {
    expect(isHelpKey(info({ key: '?', shiftKey: true }))).toBe(true)
    expect(isHelpKey(info({ key: '_', code: 'Slash', shiftKey: true }))).toBe(true)
    expect(isHelpKey(info({ key: '/' }))).toBe(false)
    expect(isHelpKey(info({ key: '?', ctrlKey: true }))).toBe(false)
  })
})

describe('HelpDialog', () => {
  beforeEach(() => useHelpStore.getState().setOpen(false))

  it('opens on ?, lists the shortcuts and closes on Escape', async () => {
    const user = userEvent.setup()
    render(<HelpDialog />)
    expect(screen.queryByTestId('help-body')).toBeNull()
    await user.keyboard('?')
    expect(await screen.findByTestId('help-body')).toBeTruthy()
    expect(screen.getByText('Ctrl+Alt+U')).toBeTruthy()
    expect(screen.getByText('Modyfikatory i gesty')).toBeTruthy()
    await user.keyboard('{Escape}')
    expect(screen.queryByTestId('help-body')).toBeNull()
  })
  it('links both PDF tutorials, opening in a new tab', async () => {
    const user = userEvent.setup()
    render(<HelpDialog />)
    await user.keyboard('?')
    for (const name of ['Poradnik MG (PDF)', 'Poradnik gracza (PDF)']) {
      const link = await screen.findByRole('link', { name })
      expect(link.getAttribute('target')).toBe('_blank')
      expect(link.getAttribute('href')).toMatch(/poradniki\/poradnik-(mg|gracza)\.pdf$/)
    }
  })
  it('ignores ? typed into a text field', async () => {
    const user = userEvent.setup()
    render(
      <>
        <input aria-label="pole" />
        <HelpDialog />
      </>,
    )
    await user.type(screen.getByLabelText('pole'), '?')
    expect(useHelpStore.getState().open).toBe(false)
  })
})
