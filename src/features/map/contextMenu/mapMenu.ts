import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDownToLine,
  ArrowUpToLine,
  ArrowDown,
  ArrowUp,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Eye,
  EyeOff,
  Grid3x3,
  Layers,
  ListOrdered,
  Lock,
  LockOpen,
  Magnet,
  Maximize,
  MousePointer2,
  Pencil,
  SlidersHorizontal,
  Trash2,
  Type,
} from 'lucide-react'
import { buildMenu, type MenuContributor, type MenuIcon, type MenuItem } from '@/components/context-menu'
import type { TacticalMap } from '@/model'
import type { Point } from '../geometry'
import type { AlignMode, ReorderMode } from '../mapActions'
import { allElements, editableIds } from '../selection'

/** What the menu was opened on: empty ground (with the world point) or a set of elements. */
export type MapMenuTarget = { kind: 'canvas'; world: Point } | { kind: 'elements'; ids: string[] }

/** Everything a menu item can do; implemented over the stores in mapMenuActions.ts. */
export interface MapMenuActions {
  paste: (at: Point) => void
  addText: (at: Point) => void
  setGridVisible: (visible: boolean) => void
  setSnap: (snap: boolean) => void
  selectAll: () => void
  fitView: () => void
  openProperties: () => void
  editText: (id: string) => void
  duplicate: (ids: string[]) => void
  copy: (ids: string[]) => void
  reorder: (ids: string[], mode: ReorderMode) => void
  setLocked: (ids: string[], locked: boolean) => void
  setHidden: (ids: string[], hidden: boolean) => void
  moveToLayer: (ids: string[], layerId: string) => void
  align: (ids: string[], mode: AlignMode) => void
  remove: (ids: string[]) => void
}

/** Read-only snapshot + actions the builders work on (keeps them pure). */
export interface MapMenuContext {
  map: TacticalMap
  hasClipboard: boolean
  actions: MapMenuActions
}

const ALIGN_ITEMS: { mode: AlignMode; label: string; icon: MenuIcon }[] = [
  { mode: 'left', label: 'Do lewej', icon: AlignStartVertical },
  { mode: 'center', label: 'Do środka w poziomie', icon: AlignCenterVertical },
  { mode: 'right', label: 'Do prawej', icon: AlignEndVertical },
  { mode: 'top', label: 'Do góry', icon: AlignStartHorizontal },
  { mode: 'middle', label: 'Do środka w pionie', icon: AlignCenterHorizontal },
  { mode: 'bottom', label: 'Do dołu', icon: AlignEndHorizontal },
]

const canvasOnly =
  (fn: (target: Extract<MapMenuTarget, { kind: 'canvas' }>) => MenuItem[]): MenuContributor<MapMenuTarget> =>
  (target) =>
    target.kind === 'canvas' ? fn(target) : []

const elementsOnly =
  (fn: (ids: string[]) => MenuItem[]): MenuContributor<MapMenuTarget> =>
  (target) =>
    target.kind === 'elements' && target.ids.length > 0 ? fn(target.ids) : []

/** Contributors of the map, as sections (separators go between non-empty sections). */
export function mapContributors({ map, hasClipboard, actions }: MapMenuContext): MenuContributor<MapMenuTarget>[][] {
  const located = (ids: string[]) => {
    const wanted = new Set(ids)
    return allElements(map).filter((x) => wanted.has(x.el.id))
  }

  return [
    // ---- canvas
    [
      canvasOnly((t) => [
        {
          id: 'paste',
          label: 'Wklej',
          icon: ClipboardPaste,
          shortcut: 'Ctrl+V',
          disabled: !hasClipboard,
          onSelect: () => actions.paste(t.world),
        },
        { id: 'add-text', label: 'Dodaj tekst tutaj', icon: Type, onSelect: () => actions.addText(t.world) },
      ]),
    ],
    [
      canvasOnly(() => [
        {
          id: 'grid-visible',
          label: map.grid.visible ? 'Ukryj siatkę' : 'Pokaż siatkę',
          icon: Grid3x3,
          onSelect: () => actions.setGridVisible(!map.grid.visible),
        },
        {
          id: 'grid-snap',
          label: 'Przyciąganie do siatki',
          icon: Magnet,
          checked: map.grid.snap,
          onSelect: () => actions.setSnap(!map.grid.snap),
        },
      ]),
    ],
    [
      canvasOnly(() => [
        { id: 'select-all', label: 'Zaznacz wszystko', icon: MousePointer2, shortcut: 'Ctrl+A', onSelect: () => actions.selectAll() },
        { id: 'fit-view', label: 'Dopasuj widok', icon: Maximize, onSelect: () => actions.fitView() },
      ]),
    ],

    // ---- elements: header (count / properties / text)
    [
      elementsOnly((ids) => {
        const items: MenuItem[] = []
        if (ids.length > 1) {
          items.push({ type: 'label', label: `Zaznaczono: ${ids.length}` })
        } else {
          items.push({
            id: 'properties',
            label: 'Właściwości',
            icon: SlidersHorizontal,
            onSelect: () => actions.openProperties(),
          })
          const only = located(ids)[0]
          if (only?.el.type === 'text') {
            const id = only.el.id
            items.push({ id: 'edit-text', label: 'Edytuj tekst', icon: Pencil, disabled: editableIds(map, ids).length === 0, onSelect: () => actions.editText(id) })
          }
        }
        return items
      }),
    ],

    // ---- elements: align / duplicate / copy
    [
      elementsOnly((ids) => {
        const editable = editableIds(map, ids)
        const items: MenuItem[] = []
        if (ids.length > 1) {
          items.push({
            id: 'align',
            label: 'Wyrównaj',
            icon: AlignStartVertical,
            disabled: editable.length < 2,
            items: ALIGN_ITEMS.map((a) => ({
              id: `align-${a.mode}`,
              label: a.label,
              icon: a.icon,
              onSelect: () => actions.align(ids, a.mode),
            })),
          })
        }
        items.push(
          { id: 'duplicate', label: 'Duplikuj', icon: CopyPlus, shortcut: 'Ctrl+D', disabled: editable.length === 0, onSelect: () => actions.duplicate(ids) },
          { id: 'copy', label: 'Kopiuj', icon: Copy, shortcut: 'Ctrl+C', disabled: editable.length === 0, onSelect: () => actions.copy(ids) },
        )
        return items
      }),
    ],

    // ---- elements: order / lock / layer / visibility
    [
      elementsOnly((ids) => {
        const editable = editableIds(map, ids)
        const items = located(ids)
        const allLocked = items.length > 0 && items.every((x) => x.el.locked)
        const allHidden = items.length > 0 && items.every((x) => x.el.hiddenFromPlayers)
        const noEdit = editable.length === 0
        const out: MenuItem[] = [
          {
            id: 'order',
            label: 'Kolejność',
            icon: ListOrdered,
            disabled: noEdit,
            items: [
              { id: 'order-front', label: 'Na wierzch', icon: ArrowUpToLine, shortcut: 'Shift+]', onSelect: () => actions.reorder(ids, 'front') },
              { id: 'order-forward', label: 'Wyżej', icon: ArrowUp, shortcut: ']', onSelect: () => actions.reorder(ids, 'forward') },
              { id: 'order-backward', label: 'Niżej', icon: ArrowDown, shortcut: '[', onSelect: () => actions.reorder(ids, 'backward') },
              { id: 'order-back', label: 'Na spód', icon: ArrowDownToLine, shortcut: 'Shift+[', onSelect: () => actions.reorder(ids, 'back') },
            ],
          },
          {
            id: 'lock',
            label: allLocked ? 'Odblokuj' : 'Zablokuj',
            icon: allLocked ? LockOpen : Lock,
            onSelect: () => actions.setLocked(ids, !allLocked),
          },
          {
            id: 'move-layer',
            label: 'Przenieś do warstwy',
            icon: Layers,
            disabled: noEdit,
            items: [...map.layers].reverse().map((layer) => ({
              id: `layer-${layer.id}`,
              label: layer.name.trim() || 'Warstwa',
              disabled: items.every((x) => x.layer.id === layer.id),
              onSelect: () => actions.moveToLayer(ids, layer.id),
            })),
          },
          {
            id: 'hide',
            label: allHidden ? 'Pokaż graczom' : 'Ukryj przed graczami',
            icon: allHidden ? Eye : EyeOff,
            onSelect: () => actions.setHidden(ids, !allHidden),
          },
        ]
        return out
      }),
    ],

    // ---- elements: destructive
    [
      elementsOnly((ids) => [
        {
          id: 'delete',
          label: 'Usuń',
          icon: Trash2,
          shortcut: 'Delete',
          destructive: true,
          disabled: editableIds(map, ids).length === 0,
          onSelect: () => actions.remove(ids),
        },
      ]),
    ],
  ]
}

export function buildMapMenu(target: MapMenuTarget, ctx: MapMenuContext): MenuItem[] {
  return buildMenu(target, mapContributors(ctx))
}
