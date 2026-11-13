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
  BrickWall,
  ClipboardPaste,
  Copy,
  Combine,
  Cpu,
  CopyPlus,
  Layers2,
  Dices,
  Eye,
  EyeOff,
  Grid3x3,
  Group,
  BookmarkPlus,
  LibraryBig,
  HeartPulse,
  ImageDown,
  Layers,
  Link2,
  ListOrdered,
  LogIn,
  Lock,
  LockOpen,
  Magnet,
  Maximize,
  Merge,
  MousePointer2,
  Pencil,
  PersonStanding,
  RefreshCw,
  SlidersHorizontal,
  Scan,
  ScanEye,
  Swords,
  Trash2,
  Type,
  Ungroup,
  UserRound,
  UsersRound,
} from 'lucide-react'
import { buildMenu, type MenuContributor, type MenuIcon, type MenuItem } from '@/components/context-menu'
import {
  COMPOUND_OP_LABELS,
  COMPOUND_OPS,
  OCCLUDER_HEIGHT_PRESETS,
  STANCES,
  STANCE_LABELS,
  STANCE_OPTION_LABELS,
  TOKEN_SIDES,
  TOKEN_SIDE_NAMES,
} from '@/model'
import type { ArchetypeDefaults, CompoundOp, Occluder, Stance } from '@/model'
import { groupArchetypes } from '../archetypeEdit'
import type { TacticalMap, TokenSide } from '@/model'
import type { Point } from '../geometry'
import type { AlignMode, ReorderMode } from '../mapActions'
import { allElements, editableIds } from '../selection'
import { isBooleanShape } from '../boolean/compoundGeometry'
import { canOcclude } from '../sight/segments'
import { controlNodeLabel, type ControlNode, type NodeRef } from '../../links/links'

/** What the menu was opened on: empty ground (with the world point) or a set of elements. */
export type MapMenuTarget = { kind: 'canvas'; world: Point } | { kind: 'elements'; ids: string[] }

/** Everything a menu item can do; implemented over the stores in mapMenuActions.ts. */
export interface MapMenuActions {
  paste: (at: Point) => void
  addText: (at: Point) => void
  addToken: (at: Point, archetypeId: string) => void
  setArchetype: (ids: string[], archetypeId: string) => void
  /** Opens the „Zapisz jako archetyp…” dialog for the token. */
  saveAsArchetype: (id: string) => void
  /** Opens the „Zaktualizuj archetyp” confirmation for the token. */
  updateArchetype: (id: string) => void
  setSide: (ids: string[], side: TokenSide) => void
  setVision: (ids: string[], on: boolean) => void
  /** Makes shapes block line of sight (null = stop blocking). */
  setOccluder: (ids: string[], occluder: Occluder | null) => void
  setStance: (ids: string[], stance: Stance) => void
  /** Selects the two tokens and reports whether each sees the other (toast). */
  checkLineOfSight: (ids: string[]) => void
  /** „Widok graczy”: preview of what the player tokens see. */
  setPlayerView: (on: boolean) => void
  addToEncounter: (ids: string[]) => void
  removeFromEncounter: (ids: string[]) => void
  /** Puts the tokens into the encounter if needed and rolls REF + 1d10 for those with REF. */
  rollInitiative: (ids: string[]) => void
  openDamage: (id: string) => void
  setGridVisible: (visible: boolean) => void
  setSnap: (snap: boolean) => void
  selectAll: () => void
  fitView: () => void
  /** Opens the graphic export dialog („Eksportuj obraz…”). */
  exportImage: () => void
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
  /** Opens the „Dodaj do biblioteki…” dialog for the elements. */
  addToLibrary: (ids: string[]) => void
  /** Ctrl+G: groups the editable elements of `ids`. */
  group: (ids: string[]) => void
  /** Ctrl+Shift+G: dissolves the groups of `ids`. */
  ungroup: (ids: string[]) => void
  /** Combines the shapes of `ids` with a boolean operation (one new compound). */
  combine: (ids: string[], op: CompoundOp) => void
  /** Switches the operation of the compounds of `ids`. */
  setCompoundOp: (ids: string[], op: CompoundOp) => void
  /** Bakes the compounds of `ids` into static shapes. */
  flatten: (ids: string[]) => void
  /** Links the devices to the control node (null = unlink). */
  linkDevices: (ids: string[], ref: NodeRef | null) => void
  /** Switches to the Sieć tab with the control node selected. */
  showNode: (ref: NodeRef) => void
  /** Enters the group (edit its contents). */
  enterGroup: (id: string) => void
  /** Opens the inline rename of the group in the layers panel. */
  renameGroup: (id: string) => void
}

/** The slice of a resolved archetype the menu items need (builtIn/defaults only drive the grouping). */
export interface MenuArchetype {
  id: string
  name: string
  builtIn?: boolean
  overridden?: boolean
  defaults?: ArchetypeDefaults
}

/** Archetype entries grouped (Gracze / Własne / Wbudowane) with group labels when more than one group is present. */
function archetypeItems(
  archetypes: readonly MenuArchetype[],
  idPrefix: string,
  onSelect: (id: string) => void,
  checked?: (id: string) => boolean,
): MenuItem[] {
  const groups = groupArchetypes(archetypes)
  const items: MenuItem[] = []
  for (const g of groups) {
    if (groups.length > 1) items.push({ type: 'label', label: g.label })
    for (const a of g.items) {
      items.push({
        id: `${idPrefix}-${a.id}`,
        label: a.name,
        ...(checked ? { checked: checked(a.id) } : {}),
        onSelect: () => onSelect(a.id),
      })
    }
  }
  return items
}

/** Read-only snapshot + actions the builders work on (keeps them pure). */
export interface MapMenuContext {
  map: TacticalMap
  hasClipboard: boolean
  /** Archetypes offered by the token items (hidden built-ins already left out). */
  archetypes?: readonly MenuArchetype[]
  /** Ids of the tokens that are in the scene's encounter. */
  encounterTokenIds?: ReadonlySet<string>
  /** „Widok graczy” is on. */
  playerView?: boolean
  /** Control nodes of the NET (for „Powiąż z węzłem”). */
  nodes?: readonly ControlNode[]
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

const COMPOUND_OP_SHORTCUTS: Record<CompoundOp, string> = {
  union: 'Ctrl+Alt+U',
  subtract: 'Ctrl+Alt+S',
  intersect: 'Ctrl+Alt+I',
  exclude: 'Ctrl+Alt+X',
}

const canvasOnly =
  (fn: (target: Extract<MapMenuTarget, { kind: 'canvas' }>) => MenuItem[]): MenuContributor<MapMenuTarget> =>
  (target) =>
    target.kind === 'canvas' ? fn(target) : []

const elementsOnly =
  (fn: (ids: string[]) => MenuItem[]): MenuContributor<MapMenuTarget> =>
  (target) =>
    target.kind === 'elements' && target.ids.length > 0 ? fn(target.ids) : []

/** Contributors of the map, as sections (separators go between non-empty sections). */
export function mapContributors({ map, hasClipboard, archetypes = [], encounterTokenIds, playerView = false, nodes = [], actions }: MapMenuContext): MenuContributor<MapMenuTarget>[][] {
  const located = (ids: string[]) => {
    const wanted = new Set(ids)
    return allElements(map).filter((x) => wanted.has(x.el.id))
  }

  /** „Zapisz jako archetyp…” and (for custom / overridden archetypes) „Zaktualizuj archetyp z tego tokena”. */
  const singleTokenArchetypeItems = (tokenId: string, archetypeId: string, noEdit: boolean): MenuItem[] => {
    const current = archetypes.find((a) => a.id === archetypeId)
    const updatable = current !== undefined && (current.builtIn === false || current.overridden === true)
    return [
      { id: 'token-save-archetype', label: 'Zapisz jako archetyp…', icon: BookmarkPlus, disabled: noEdit, onSelect: () => actions.saveAsArchetype(tokenId) },
      ...(updatable
        ? [{ id: 'token-update-archetype', label: 'Zaktualizuj archetyp z tego tokena…', icon: RefreshCw, disabled: noEdit, onSelect: () => actions.updateArchetype(tokenId) }]
        : []),
    ]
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
        {
          id: 'add-token',
          label: 'Dodaj token tutaj',
          icon: UserRound,
          disabled: archetypes.length === 0,
          items: archetypeItems(archetypes, 'add-token', (id) => actions.addToken(t.world, id)),
        },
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
        {
          id: 'player-view',
          label: 'Widok graczy',
          icon: ScanEye,
          checked: playerView,
          onSelect: () => actions.setPlayerView(!playerView),
        },
      ]),
    ],
    [
      canvasOnly(() => [
        { id: 'select-all', label: 'Zaznacz wszystko', icon: MousePointer2, shortcut: 'Ctrl+A', onSelect: () => actions.selectAll() },
        { id: 'fit-view', label: 'Dopasuj widok', icon: Maximize, onSelect: () => actions.fitView() },
        { id: 'export-image', label: 'Eksportuj obraz…', icon: ImageDown, onSelect: () => actions.exportImage() },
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

    // ---- groups
    [
      elementsOnly((ids) => {
        const all = located(ids)
        const editable = editableIds(map, ids)
        const groups = all.filter((x) => x.el.type === 'group')
        const compounds = all.filter((x) => x.el.type === 'compound')
        const items: MenuItem[] = []
        const shapeCount = all.filter((x) => isBooleanShape(x.el)).length
        if (shapeCount >= 2) {
          items.push({
            id: 'combine',
            label: 'Łączenie kształtów',
            icon: Combine,
            disabled: editable.length < 2,
            items: COMPOUND_OPS.map((op) => ({
              id: `combine-${op}`,
              label: COMPOUND_OP_LABELS[op],
              shortcut: COMPOUND_OP_SHORTCUTS[op],
              onSelect: () => actions.combine(ids, op),
            })),
          })
        }
        if (compounds.length > 0) {
          const ops = compounds.flatMap((x) => (x.el.type === 'compound' ? [x.el.op] : []))
          const sameOp = ops.every((o) => o === ops[0]) ? ops[0] : null
          const canEdit = compounds.some((x) => editable.includes(x.el.id))
          items.push(
            {
              id: 'compound-op',
              label: 'Zmień operację',
              icon: Layers2,
              disabled: !canEdit,
              items: COMPOUND_OPS.map((op) => ({
                id: `compound-op-${op}`,
                label: COMPOUND_OP_LABELS[op],
                checked: sameOp === op,
                onSelect: () => actions.setCompoundOp(ids, op),
              })),
            },
            { id: 'compound-flatten', label: 'Spłaszcz', icon: Merge, disabled: !canEdit, onSelect: () => actions.flatten(ids) },
            { id: 'compound-split', label: 'Rozłącz', icon: Ungroup, disabled: !canEdit, onSelect: () => actions.ungroup(ids) },
          )
          if (ids.length === 1) {
            const id = ids[0]
            items.push({ id: 'compound-enter', label: 'Edytuj kształty', icon: LogIn, onSelect: () => actions.enterGroup(id) })
          }
        }
        if (ids.length >= 2) {
          items.push({
            id: 'group',
            label: 'Grupuj',
            icon: Group,
            shortcut: 'Ctrl+G',
            disabled: editable.length < 2,
            onSelect: () => actions.group(ids),
          })
        }
        if (groups.length > 0) {
          items.push({
            id: 'ungroup',
            label: 'Rozgrupuj',
            icon: Ungroup,
            shortcut: 'Ctrl+Shift+G',
            disabled: !groups.some((g) => editable.includes(g.el.id)),
            onSelect: () => actions.ungroup(ids),
          })
          if (ids.length === 1) {
            const id = ids[0]
            items.push(
              { id: 'group-enter', label: 'Edytuj zawartość grupy', icon: LogIn, onSelect: () => actions.enterGroup(id) },
              { id: 'group-rename', label: 'Zmień nazwę grupy', icon: Pencil, disabled: editable.length === 0, onSelect: () => actions.renameGroup(id) },
            )
          }
        }
        return items
      }),
    ],

    // ---- tokens: archetype / side / vision
    [
      elementsOnly((ids) => {
        const tokens = located(ids).flatMap((x) => (x.el.type === 'token' ? [x.el] : []))
        if (tokens.length === 0 || tokens.length !== ids.length) return []
        const noEdit = editableIds(map, ids).length === 0
        const sameArchetype = tokens.every((t) => t.archetypeId === tokens[0].archetypeId) ? tokens[0].archetypeId : null
        const sameSide = tokens.every((t) => t.side === tokens[0].side) ? tokens[0].side : null
        const allVision = tokens.every((t) => t.vision !== null)
        return [
          {
            id: 'token-archetype',
            label: 'Zmień archetyp',
            icon: UsersRound,
            disabled: noEdit || archetypes.length === 0,
            items: archetypeItems(
              archetypes,
              'token-archetype',
              (id) => actions.setArchetype(ids, id),
              (id) => sameArchetype === id,
            ),
          },
          {
            id: 'token-side',
            label: 'Strona',
            icon: UserRound,
            disabled: noEdit,
            items: TOKEN_SIDES.map((side) => ({
              id: `token-side-${side}`,
              label: TOKEN_SIDE_NAMES[side],
              checked: sameSide === side,
              onSelect: () => actions.setSide(ids, side),
            })),
          },
          {
            id: 'token-vision',
            label: 'Pole widzenia',
            icon: Scan,
            checked: allVision,
            disabled: noEdit,
            onSelect: () => actions.setVision(ids, !allVision),
          },
          ...(tokens.length === 1 ? singleTokenArchetypeItems(tokens[0].id, tokens[0].archetypeId, noEdit) : []),
        ]
      }),
    ],

    // ---- line of sight: walls (rect / ellipse / line / area), stance, two-token check
    [
      elementsOnly((ids) => {
        const noEdit = editableIds(map, ids).length === 0
        const all = located(ids)
        const shapes = all.flatMap((x) => (canOcclude(x.el) ? [x.el] : []))
        const tokens = all.flatMap((x) => (x.el.type === 'token' ? [x.el] : []))
        const items: MenuItem[] = []
        if (shapes.length > 0) {
          const shapeIds = shapes.map((s) => s.id)
          const blocking = shapes.filter((s) => s.occluder)
          const allBlock = blocking.length === shapes.length
          items.push(
            {
              id: 'occluder',
              label: 'Blokuje widok',
              icon: BrickWall,
              checked: allBlock,
              disabled: noEdit,
              onSelect: () => actions.setOccluder(shapeIds, allBlock ? null : { heightM: blocking[0]?.occluder?.heightM ?? null }),
            },
            {
              id: 'occluder-height',
              label: 'Wysokość',
              icon: BrickWall,
              disabled: noEdit,
              items: OCCLUDER_HEIGHT_PRESETS.map((p) => ({
                id: `occluder-height-${p.heightM ?? 'full'}`,
                label: p.label,
                checked: allBlock && blocking.every((s) => s.occluder?.heightM === p.heightM),
                onSelect: () => actions.setOccluder(shapeIds, { heightM: p.heightM }),
              })),
            },
          )
        }
        if (tokens.length > 0 && tokens.length === ids.length) {
          const sameStance = tokens.every((t) => t.stance === tokens[0].stance) ? tokens[0].stance : null
          items.push({
            id: 'token-stance',
            label: 'Postawa',
            icon: PersonStanding,
            disabled: noEdit,
            items: [
              ...STANCES.filter((s) => s !== 'custom').map((stance) => ({
                id: `token-stance-${stance}`,
                label: STANCE_OPTION_LABELS[stance as Exclude<Stance, 'custom'>],
                checked: sameStance === stance,
                onSelect: () => actions.setStance(ids, stance),
              })),
              {
                id: 'token-stance-custom',
                label: `${STANCE_LABELS.custom}…`,
                checked: sameStance === 'custom',
                onSelect: () => {
                  actions.setStance(ids, 'custom')
                  actions.openProperties()
                },
              },
            ],
          })
        }
        if (tokens.length === 2 && ids.length === 2) {
          items.push({ id: 'token-los', label: 'Sprawdź linię wzroku', icon: ScanEye, onSelect: () => actions.checkLineOfSight(ids) })
        }
        return items
      }),
    ],

    // ---- tokens: combat
    [
      elementsOnly((ids) => {
        const tokens = located(ids).flatMap((x) => (x.el.type === 'token' ? [x.el] : []))
        if (tokens.length === 0 || tokens.length !== ids.length) return []
        const inCombat = encounterTokenIds ?? new Set<string>()
        const outside = tokens.filter((t) => !inCombat.has(t.id))
        const single = tokens.length === 1
        const items: MenuItem[] = []
        if (outside.length > 0) {
          items.push({
            id: 'combat-add',
            label: single ? 'Dodaj do walki' : `Dodaj do walki (${outside.length})`,
            icon: Swords,
            onSelect: () => actions.addToEncounter(outside.map((t) => t.id)),
          })
        } else {
          items.push({
            id: 'combat-remove',
            label: single ? 'Usuń z walki' : `Usuń z walki (${tokens.length})`,
            icon: Swords,
            onSelect: () => actions.removeFromEncounter(tokens.map((t) => t.id)),
          })
        }
        if (single) {
          const id = tokens[0].id
          items.push({ id: 'combat-damage', label: 'Obrażenia / Leczenie…', icon: HeartPulse, onSelect: () => actions.openDamage(id) })
        }
        const withRef = tokens.filter((t) => t.reflexes !== null)
        if (withRef.length > 0) {
          items.push({
            id: 'combat-roll',
            label: single ? 'Rzuć inicjatywę' : `Rzuć inicjatywę (${withRef.length})`,
            icon: Dices,
            onSelect: () => actions.rollInitiative(withRef.map((t) => t.id)),
          })
        }
        return items
      }),
    ],

    // ---- devices: link to a control node of the NET
    [
      elementsOnly((ids) => {
        const devices = located(ids).flatMap((x) => (x.el.type === 'device' ? [x.el] : []))
        if (devices.length === 0) return []
        const deviceIds = devices.map((d) => d.id)
        const noEdit = editableIds(map, deviceIds).length === 0
        const allUnlinked = devices.every((d) => d.nodeRef === null)
        const items: MenuItem[] = [
          nodes.length === 0
            ? { id: 'device-link', label: 'Powiąż z węzłem (brak węzłów w Sieci)', icon: Link2, disabled: true, onSelect: () => {} }
            : {
                id: 'device-link',
                label: 'Powiąż z węzłem',
                icon: Link2,
                disabled: noEdit,
                items: [
                  {
                    id: 'device-link-none',
                    label: 'Brak powiązania',
                    checked: allUnlinked,
                    onSelect: () => actions.linkDevices(deviceIds, null),
                  },
                  ...nodes.map((n) => ({
                    id: `device-link-${n.contentId}`,
                    label: controlNodeLabel(n),
                    checked: devices.every((d) => d.nodeRef?.contentId === n.contentId),
                    onSelect: () => actions.linkDevices(deviceIds, { floorId: n.floorId, contentId: n.contentId }),
                  })),
                ],
              },
        ]
        const ref = devices[0].nodeRef
        if (ref && devices.every((d) => d.nodeRef?.contentId === ref.contentId)) {
          items.push({ id: 'device-goto-node', label: 'Przejdź do węzła', icon: Cpu, onSelect: () => actions.showNode(ref) })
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
          { id: 'add-to-library', label: 'Dodaj do biblioteki…', icon: LibraryBig, onSelect: () => actions.addToLibrary(ids) },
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
