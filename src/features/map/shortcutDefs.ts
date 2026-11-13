import type { Tool } from './editorStore'
import type { KeyInfo, ShortcutAction } from './shortcuts'

/** Where a binding is active: the map editor, the NET view or everywhere. */
export type ShortcutScope = 'map' | 'net' | 'global'

export const SHORTCUT_GROUPS = [
  'Narzędzia',
  'Edycja',
  'Zaznaczenie',
  'Kształty',
  'Widok',
  'Walka',
  'Prezentacja',
  'Sieć',
  'Pomoc',
] as const
export type ShortcutGroup = (typeof SHORTCUT_GROUPS)[number]

export interface ShortcutDef {
  id: string
  group: ShortcutGroup
  scope: ShortcutScope
  /** Key combinations that trigger it, as shown to the user (`Ctrl+Shift+G`). */
  combos: readonly string[]
  /** Polish description for the help screen. */
  description: string
  /** Set when `resolveShortcut` handles it: the probe event and the action it must produce. */
  resolves?: { event: Partial<KeyInfo> & { key: string }; action: ShortcutAction }
}

/** Single-letter tool bindings; the one source for `TOOL_KEYS`, the toolbar and the help. */
export const TOOL_SHORTCUTS: readonly { key: string; tool: Tool; description: string }[] = [
  { key: 'v', tool: 'select', description: 'Zaznaczanie i przesuwanie' },
  { key: 'h', tool: 'hand', description: 'Rączka: przesuwanie widoku' },
  { key: 'r', tool: 'rect', description: 'Prostokąt' },
  { key: 'e', tool: 'ellipse', description: 'Elipsa' },
  { key: 'l', tool: 'line', description: 'Linia / wielokąt' },
  { key: 'p', tool: 'pen', description: 'Pióro (odręcznie)' },
  { key: 't', tool: 'text', description: 'Tekst' },
  { key: 'i', tool: 'image', description: 'Obraz: otwiera wybór pliku' },
  { key: 'k', tool: 'token', description: 'Token' },
  { key: 'a', tool: 'area', description: 'Obszar (osłona, trudny teren…)' },
  { key: 'w', tool: 'wall', description: 'Ściana' },
  { key: 'd', tool: 'device', description: 'Urządzenie NET' },
  { key: 'u', tool: 'accessPoint', description: 'Punkt dostępu' },
]

const toolDefs: ShortcutDef[] = TOOL_SHORTCUTS.map((t) => ({
  id: `tool-${t.tool}`,
  group: 'Narzędzia',
  scope: 'map',
  combos: [t.key.toUpperCase()],
  description: t.description,
  resolves: { event: { key: t.key }, action: { type: 'tool', tool: t.tool } },
}))

const ctrl = { ctrlKey: true }

export const SHORTCUT_DEFS: readonly ShortcutDef[] = [
  ...toolDefs,
  { id: 'undo', group: 'Edycja', scope: 'global', combos: ['Ctrl+Z'], description: 'Cofnij' },
  { id: 'redo', group: 'Edycja', scope: 'global', combos: ['Ctrl+Shift+Z', 'Ctrl+Y'], description: 'Ponów' },
  { id: 'copy', group: 'Edycja', scope: 'map', combos: ['Ctrl+C'], description: 'Kopiuj zaznaczone', resolves: { event: { key: 'c', ...ctrl }, action: { type: 'copy' } } },
  { id: 'paste', group: 'Edycja', scope: 'map', combos: ['Ctrl+V'], description: 'Wklej', resolves: { event: { key: 'v', ...ctrl }, action: { type: 'paste' } } },
  { id: 'duplicate', group: 'Edycja', scope: 'map', combos: ['Ctrl+D'], description: 'Duplikuj zaznaczone', resolves: { event: { key: 'd', ...ctrl }, action: { type: 'duplicate' } } },
  {
    id: 'delete',
    group: 'Edycja',
    scope: 'map',
    combos: ['Delete', 'Backspace'],
    description: 'Usuń zaznaczone (przy rysowaniu wielokąta Backspace cofa ostatni punkt)',
    resolves: { event: { key: 'Delete' }, action: { type: 'delete' } },
  },
  { id: 'text-commit', group: 'Edycja', scope: 'map', combos: ['Ctrl+Enter'], description: 'Zatwierdź edytowany tekst (Esc anuluje)' },
  { id: 'select-all', group: 'Zaznaczenie', scope: 'map', combos: ['Ctrl+A'], description: 'Zaznacz wszystko na aktywnej warstwie', resolves: { event: { key: 'a', ...ctrl }, action: { type: 'selectAll' } } },
  {
    id: 'deselect',
    group: 'Zaznaczenie',
    scope: 'map',
    combos: ['Esc'],
    description: 'Anuluj rysowanie, opuść narzędzie umieszczania lub grupę, wyczyść zaznaczenie',
    resolves: { event: { key: 'Escape' }, action: { type: 'deselect' } },
  },
  {
    id: 'nudge',
    group: 'Zaznaczenie',
    scope: 'map',
    combos: ['Strzałki', 'Shift+Strzałki'],
    description: 'Przesuń zaznaczone o 0,5 m; z Shift o jedno pole siatki',
    resolves: { event: { key: 'ArrowLeft' }, action: { type: 'nudge', key: 'ArrowLeft', shift: false } },
  },
  { id: 'group', group: 'Zaznaczenie', scope: 'map', combos: ['Ctrl+G'], description: 'Grupuj zaznaczone', resolves: { event: { key: 'g', ...ctrl }, action: { type: 'group' } } },
  { id: 'ungroup', group: 'Zaznaczenie', scope: 'map', combos: ['Ctrl+Shift+G'], description: 'Rozgrupuj', resolves: { event: { key: 'g', shiftKey: true, ...ctrl }, action: { type: 'ungroup' } } },
  { id: 'forward', group: 'Kształty', scope: 'map', combos: [']'], description: 'Warstwa wyżej o jeden', resolves: { event: { key: ']' }, action: { type: 'reorder', mode: 'forward' } } },
  { id: 'backward', group: 'Kształty', scope: 'map', combos: ['['], description: 'Warstwa niżej o jeden', resolves: { event: { key: '[' }, action: { type: 'reorder', mode: 'backward' } } },
  { id: 'front', group: 'Kształty', scope: 'map', combos: ['Shift+]'], description: 'Na wierzch', resolves: { event: { key: '}', code: 'BracketRight', shiftKey: true }, action: { type: 'reorder', mode: 'front' } } },
  { id: 'back', group: 'Kształty', scope: 'map', combos: ['Shift+['], description: 'Na spód', resolves: { event: { key: '{', code: 'BracketLeft', shiftKey: true }, action: { type: 'reorder', mode: 'back' } } },
  { id: 'union', group: 'Kształty', scope: 'map', combos: ['Ctrl+Alt+U'], description: 'Suma kształtów', resolves: { event: { key: 'u', code: 'KeyU', ctrlKey: true, altKey: true }, action: { type: 'combine', op: 'union' } } },
  { id: 'subtract', group: 'Kształty', scope: 'map', combos: ['Ctrl+Alt+S'], description: 'Różnica kształtów', resolves: { event: { key: 's', code: 'KeyS', ctrlKey: true, altKey: true }, action: { type: 'combine', op: 'subtract' } } },
  { id: 'intersect', group: 'Kształty', scope: 'map', combos: ['Ctrl+Alt+I'], description: 'Część wspólna kształtów', resolves: { event: { key: 'i', code: 'KeyI', ctrlKey: true, altKey: true }, action: { type: 'combine', op: 'intersect' } } },
  { id: 'exclude', group: 'Kształty', scope: 'map', combos: ['Ctrl+Alt+X'], description: 'Wykluczenie kształtów (XOR)', resolves: { event: { key: 'x', code: 'KeyX', ctrlKey: true, altKey: true }, action: { type: 'combine', op: 'exclude' } } },
  { id: 'finish-polygon', group: 'Kształty', scope: 'map', combos: ['Enter'], description: 'Zakończ rysowany wielokąt lub linię' },
  { id: 'pan-space', group: 'Widok', scope: 'map', combos: ['Spacja + przeciąganie'], description: 'Przesuń widok mapy (także środkowym przyciskiem myszy)' },
  { id: 'next-turn', group: 'Walka', scope: 'map', combos: ['N'], description: 'Następna tura', resolves: { event: { key: 'n' }, action: { type: 'nextTurn' } } },
  { id: 'prev-turn', group: 'Walka', scope: 'map', combos: ['Shift+N'], description: 'Poprzednia tura', resolves: { event: { key: 'N', shiftKey: true }, action: { type: 'prevTurn' } } },
  { id: 'laser-gm', group: 'Prezentacja', scope: 'map', combos: ['Shift+L'], description: 'Laser MG: przytrzymaj i wskaż miejsce na mapie (widzą go gracze)' },
  { id: 'laser-player', group: 'Prezentacja', scope: 'global', combos: ['L'], description: 'Widok gracza: przytrzymaj L i wskaż miejsce (widzi je MG)' },
  { id: 'net-navigate', group: 'Sieć', scope: 'net', combos: ['Strzałki'], description: 'Przejdź do sąsiedniego piętra' },
  { id: 'net-delete', group: 'Sieć', scope: 'net', combos: ['Delete'], description: 'Usuń zaznaczone piętro' },
  { id: 'net-open', group: 'Sieć', scope: 'net', combos: ['Enter'], description: 'Na nagłówku piętra: przejdź do panelu właściwości' },
  { id: 'help', group: 'Pomoc', scope: 'global', combos: ['?'], description: 'Skróty i pomoc' },
]

export interface GestureDef {
  id: string
  /** How it is triggered (`Ctrl / Alt podczas rysowania`). */
  trigger: string
  description: string
}

/** Modifiers and gestures that are not key bindings. */
export const GESTURE_DEFS: readonly GestureDef[] = [
  { id: 'no-snap', trigger: 'Ctrl / Alt podczas rysowania lub przeciągania', description: 'Bez przyciągania do siatki' },
  { id: 'rotate-snap', trigger: 'Shift podczas obracania', description: 'Obrót co 15°' },
  { id: 'square', trigger: 'Shift podczas rysowania', description: 'Kwadrat zamiast prostokąta, koło zamiast elipsy' },
  { id: 'additive', trigger: 'Shift / Ctrl + kliknięcie', description: 'Dodaj lub odejmij element od zaznaczenia' },
  { id: 'enter-group', trigger: 'Dwuklik grupy lub kształtu złożonego', description: 'Edycja zawartości (Esc wychodzi z grupy)' },
  { id: 'edit-text', trigger: 'Dwuklik tekstu', description: 'Edycja tekstu na mapie' },
  { id: 'context-menu', trigger: 'Prawy przycisk myszy / długie przytrzymanie', description: 'Menu kontekstowe' },
  { id: 'zoom', trigger: 'Kółko myszy / szczypanie dwoma palcami', description: 'Powiększenie widoku' },
]

/** Identity of a binding: unique per scope, case-insensitive. */
export const comboKey = (def: ShortcutDef, combo: string): string => `${def.scope}:${combo.toLowerCase()}`
