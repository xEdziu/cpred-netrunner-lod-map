import {
  GESTURE_DEFS,
  SHORTCUT_DEFS,
  SHORTCUT_GROUPS,
  type GestureDef,
  type ShortcutDef,
} from '../map/shortcutDefs'

export interface HelpEntry {
  id: string
  /** Key combinations or the gesture trigger. */
  keys: readonly string[]
  description: string
}

export interface HelpSection {
  title: string
  entries: HelpEntry[]
}

export const GESTURES_TITLE = 'Modyfikatory i gesty'

const fromShortcut = (d: ShortcutDef): HelpEntry => ({ id: d.id, keys: d.combos, description: d.description })
const fromGesture = (g: GestureDef): HelpEntry => ({ id: g.id, keys: [g.trigger], description: g.description })

/** The help screen's content, generated from the shortcut definitions (the single source of truth). */
export function buildHelpSections(
  defs: readonly ShortcutDef[] = SHORTCUT_DEFS,
  gestures: readonly GestureDef[] = GESTURE_DEFS,
): HelpSection[] {
  const sections: HelpSection[] = SHORTCUT_GROUPS.map((group) => ({
    title: group,
    entries: defs.filter((d) => d.group === group).map(fromShortcut),
  })).filter((s) => s.entries.length > 0)
  if (gestures.length > 0) sections.push({ title: GESTURES_TITLE, entries: gestures.map(fromGesture) })
  return sections
}

/** True for the `?` key (Shift+/ on every layout), not with Ctrl / Alt / Meta. */
export function isHelpKey(e: {
  key: string
  code?: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  shiftKey: boolean
}): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return false
  return e.key === '?' || (e.code === 'Slash' && e.shiftKey)
}
