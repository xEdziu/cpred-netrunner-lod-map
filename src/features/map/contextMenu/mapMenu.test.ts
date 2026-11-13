import { describe, expect, it, vi } from 'vitest'
import { isAction, isLabel, isSeparator, isSubmenu, type MenuItem } from '@/components/context-menu'
import { createProject, createToken, type MapElement, type TacticalMap } from '@/model'
import { buildMapMenu, type MapMenuActions, type MapMenuContext, type MapMenuTarget } from './mapMenu'
import { hitLockedElement, resolveMenuTarget } from './menuTarget'

const rect = (id: string, x = 0, y = 0, extra: Partial<MapElement> = {}): MapElement =>
  ({
    id,
    type: 'rect',
    x,
    y,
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

const text = (id: string): MapElement =>
  ({
    id,
    type: 'text',
    x: 0,
    y: 0,
    rotation: 0,
    locked: false,
    hiddenFromPlayers: false,
    text: 'hej',
    fontSize: 0.6,
    color: '#fff',
  }) as MapElement

function makeMap(elements: MapElement[], extraLayer = true): TacticalMap {
  const map = structuredClone(createProject('T').scenes[0].map)
  map.layers[0].elements = elements
  if (extraLayer) map.layers.push({ id: 'L2', name: 'Druga', visible: true, locked: false, elements: [] })
  return map
}

const actions = (): MapMenuActions =>
  Object.fromEntries(
    [
      'paste', 'addText', 'setGridVisible', 'setSnap', 'selectAll', 'fitView', 'exportImage', 'openProperties', 'editText',
      'duplicate', 'copy', 'reorder', 'setLocked', 'setHidden', 'moveToLayer', 'align', 'remove',
      'addToken', 'setArchetype', 'setSide', 'setVision', 'saveAsArchetype', 'updateArchetype',
      'addToEncounter', 'removeFromEncounter', 'rollInitiative', 'openDamage',
      'group', 'ungroup', 'enterGroup', 'renameGroup', 'addToLibrary', 'combine', 'setCompoundOp', 'flatten',
      'setOccluder', 'setStance', 'checkLineOfSight', 'setPlayerView', 'linkDevices', 'showNode',
    ].map((k) => [k, vi.fn()]),
  ) as unknown as MapMenuActions

const ctx = (map: TacticalMap, hasClipboard = false, a = actions()): MapMenuContext => ({ map, hasClipboard, actions: a })
const labels = (items: MenuItem[]) =>
  items.map((i) => (isSeparator(i) ? '---' : isLabel(i) ? `[${i.label}]` : i.label))
const find = (items: MenuItem[], id: string): MenuItem | undefined =>
  items.find((i) => 'id' in i && i.id === id)
const canvas: MapMenuTarget = { kind: 'canvas', world: { x: 3, y: 4 } }

describe('canvas menu', () => {
  it('lists the canvas items in order', () => {
    const items = buildMapMenu(canvas, ctx(makeMap([])))
    expect(labels(items)).toEqual([
      'Wklej', 'Dodaj tekst tutaj', '---', 'Ukryj siatkę', 'Przyciąganie do siatki', 'Widok graczy', '---', 'Zaznacz wszystko', 'Dopasuj widok', 'Eksportuj obraz…',
    ])
  })

  it('disables Wklej for an empty clipboard and pastes at the click point otherwise', () => {
    const empty = find(buildMapMenu(canvas, ctx(makeMap([]), false)), 'paste')
    expect(empty && isAction(empty) && empty.disabled).toBe(true)

    const a = actions()
    const full = find(buildMapMenu(canvas, ctx(makeMap([]), true, a)), 'paste')
    expect(full && isAction(full)).toBe(true)
    if (full && isAction(full)) {
      expect(full.disabled).toBeFalsy()
      expect(full.shortcut).toBe('Ctrl+V')
      full.onSelect()
    }
    expect(a.paste).toHaveBeenCalledWith({ x: 3, y: 4 })
  })

  it('toggles grid visibility and snapping with a check state', () => {
    const map = makeMap([])
    map.grid.visible = false
    map.grid.snap = true
    const a = actions()
    const items = buildMapMenu(canvas, ctx(map, false, a))
    const grid = find(items, 'grid-visible')
    const snap = find(items, 'grid-snap')
    expect(grid && isAction(grid) && grid.label).toBe('Pokaż siatkę')
    expect(snap && isAction(snap) && snap.checked).toBe(true)
    if (grid && isAction(grid)) grid.onSelect()
    if (snap && isAction(snap)) snap.onSelect()
    expect(a.setGridVisible).toHaveBeenCalledWith(true)
    expect(a.setSnap).toHaveBeenCalledWith(false)
  })
})

describe('single element menu', () => {
  const map = makeMap([rect('r1')])
  const target: MapMenuTarget = { kind: 'elements', ids: ['r1'] }

  it('lists the element items with Usuń last after a separator', () => {
    const items = buildMapMenu(target, ctx(map))
    expect(labels(items)).toEqual([
      'Właściwości', '---', 'Blokuje widok', 'Wysokość', '---', 'Duplikuj', 'Kopiuj', 'Dodaj do biblioteki…', '---', 'Kolejność', 'Zablokuj', 'Przenieś do warstwy', 'Ukryj przed graczami', '---', 'Usuń',
    ])
    const del = items[items.length - 1]
    expect(isAction(del) && del.destructive).toBe(true)
    expect(isAction(del) && del.shortcut).toBe('Delete')
  })

  it('has the order submenu with shortcut hints', () => {
    const order = find(buildMapMenu(target, ctx(map)), 'order')
    expect(order && isSubmenu(order)).toBe(true)
    if (order && isSubmenu(order)) {
      expect(labels(order.items)).toEqual(['Na wierzch', 'Wyżej', 'Niżej', 'Na spód'])
    }
  })

  it('lists layers top first and disables the current one', () => {
    const sub = find(buildMapMenu(target, ctx(map)), 'move-layer')
    if (!sub || !isSubmenu(sub)) throw new Error('no submenu')
    expect(labels(sub.items)).toEqual(['Druga', map.layers[0].name])
    expect(sub.items.map((i) => isAction(i) && !!i.disabled)).toEqual([false, true])
  })

  it('wires actions with the target ids', () => {
    const a = actions()
    const items = buildMapMenu(target, ctx(map, false, a))
    for (const id of ['properties', 'duplicate', 'copy', 'lock', 'hide', 'delete']) {
      const it = find(items, id)
      if (it && isAction(it)) it.onSelect()
    }
    expect(a.openProperties).toHaveBeenCalled()
    expect(a.duplicate).toHaveBeenCalledWith(['r1'])
    expect(a.copy).toHaveBeenCalledWith(['r1'])
    expect(a.setLocked).toHaveBeenCalledWith(['r1'], true)
    expect(a.setHidden).toHaveBeenCalledWith(['r1'], true)
    expect(a.remove).toHaveBeenCalledWith(['r1'])
  })

  it('offers Odblokuj / Pokaż graczom for locked / hidden elements and disables editing', () => {
    const locked = makeMap([rect('r1', 0, 0, { locked: true, hiddenFromPlayers: true })])
    const items = buildMapMenu(target, ctx(locked))
    const lock = find(items, 'lock')
    const hide = find(items, 'hide')
    const dup = find(items, 'duplicate')
    expect(lock && isAction(lock) && lock.label).toBe('Odblokuj')
    expect(lock && isAction(lock) && lock.disabled).toBeFalsy()
    expect(hide && isAction(hide) && hide.label).toBe('Pokaż graczom')
    expect(dup && isAction(dup) && dup.disabled).toBe(true)
  })

  it('adds Edytuj tekst for text elements only', () => {
    const t = makeMap([text('t1')])
    const a = actions()
    const items = buildMapMenu({ kind: 'elements', ids: ['t1'] }, ctx(t, false, a))
    const edit = find(items, 'edit-text')
    expect(edit && isAction(edit)).toBe(true)
    if (edit && isAction(edit)) edit.onSelect()
    expect(a.editText).toHaveBeenCalledWith('t1')
    expect(find(buildMapMenu(target, ctx(map)), 'edit-text')).toBeUndefined()
  })
})

describe('multi-selection menu', () => {
  const map = makeMap([rect('r1'), rect('r2', 5, 5)])
  const target: MapMenuTarget = { kind: 'elements', ids: ['r1', 'r2'] }

  it('starts with the count and has no Właściwości', () => {
    const items = buildMapMenu(target, ctx(map))
    expect(labels(items)).toEqual([
      '[Zaznaczono: 2]', '---', 'Łączenie kształtów', 'Grupuj', '---', 'Blokuje widok', 'Wysokość', '---', 'Wyrównaj', 'Duplikuj', 'Kopiuj', 'Dodaj do biblioteki…', '---', 'Kolejność', 'Zablokuj', 'Przenieś do warstwy', 'Ukryj przed graczami', '---', 'Usuń',
    ])
  })

  it('offers "Dodaj do biblioteki…" for the whole selection', () => {
    const a = actions()
    const item = find(buildMapMenu(target, ctx(map, false, a)), 'add-to-library')
    if (!item || !isAction(item)) throw new Error('no add-to-library')
    expect(item.label).toBe('Dodaj do biblioteki…')
    expect(item.disabled).toBeFalsy()
    item.onSelect()
    expect(a.addToLibrary).toHaveBeenCalledWith(['r1', 'r2'])
  })

  it('aligns through the submenu', () => {
    const a = actions()
    const align = find(buildMapMenu(target, ctx(map, false, a)), 'align')
    if (!align || !isSubmenu(align)) throw new Error('no align')
    expect(labels(align.items)).toEqual([
      'Do lewej', 'Do środka w poziomie', 'Do prawej', 'Do góry', 'Do środka w pionie', 'Do dołu',
    ])
    const bottom = align.items[5]
    if (isAction(bottom)) bottom.onSelect()
    expect(a.align).toHaveBeenCalledWith(['r1', 'r2'], 'bottom')
  })
})

describe('menu target resolution', () => {
  const existing = new Set(['a', 'b', 'c'])
  const world = { x: 1, y: 2 }

  it('empty ground is the canvas with the world point', () => {
    expect(resolveMenuTarget(null, ['a'], world, existing)).toEqual({ target: { kind: 'canvas', world } })
  })
  it('a hit inside the selection targets the whole selection', () => {
    expect(resolveMenuTarget('a', ['a', 'b'], world, existing)).toEqual({ target: { kind: 'elements', ids: ['a', 'b'] } })
  })
  it('a hit outside the selection selects it first', () => {
    expect(resolveMenuTarget('c', ['a', 'b'], world, existing)).toEqual({
      target: { kind: 'elements', ids: ['c'] },
      select: ['c'],
    })
  })
  it('finds locked elements by box, topmost first, and ignores selectable ones', () => {
    const map = makeMap([rect('free', 0, 0), rect('lockedLow', 10, 10, { locked: true }), rect('lockedTop', 10, 10, { locked: true })])
    expect(hitLockedElement(map, { x: 11, y: 11 }, 0)).toBe('lockedTop')
    expect(hitLockedElement(map, { x: 1, y: 1 }, 0)).toBeNull()
    expect(hitLockedElement(map, { x: 13, y: 11 }, 0)).toBeNull()
    expect(hitLockedElement(map, { x: 12.2, y: 11 }, 0.5)).toBe('lockedTop')
  })
})

describe('token menu', () => {
  const token = (id: string, extra: Record<string, unknown> = {}): MapElement =>
    ({
      id,
      type: 'token',
      x: 0,
      y: 0,
      rotation: 0,
      locked: false,
      hiddenFromPlayers: false,
      size: 1.6,
      vision: null,
      archetypeId: 'mook',
      label: '',
      side: 'enemy',
      notes: '',
      hp: { current: 1, max: 1 },
      reflexes: null,
      showHpToPlayers: false,
      color: null,
      ...extra,
    }) as MapElement
  const archetypes = [
    { id: 'mook', name: 'Cieć' },
    { id: 'sniper', name: 'Snajper' },
  ]
  const withArch = (map: TacticalMap, a = actions()): MapMenuContext => ({ ...ctx(map, false, a), archetypes })

  it('offers the archetypes on the empty canvas and places the chosen one at the click point', () => {
    const a = actions()
    const item = find(buildMapMenu(canvas, withArch(makeMap([]), a)), 'add-token')
    expect(item && isSubmenu(item)).toBe(true)
    if (item && isSubmenu(item)) {
      expect(labels(item.items)).toEqual(['Cieć', 'Snajper'])
      const pick = item.items[1]
      if (isAction(pick)) pick.onSelect()
      expect(a.addToken).toHaveBeenCalledWith({ x: 3, y: 4 }, 'sniper')
    }
  })

  it('adds archetype, side and vision items for tokens only', () => {
    const map = makeMap([token('k1'), rect('r1')])
    const forToken = buildMapMenu({ kind: 'elements', ids: ['k1'] }, withArch(map))
    expect(find(forToken, 'token-archetype')).toBeDefined()
    expect(find(forToken, 'token-side')).toBeDefined()
    expect(find(forToken, 'token-vision')).toBeDefined()
    const mixed = buildMapMenu({ kind: 'elements', ids: ['k1', 'r1'] }, withArch(map))
    expect(find(mixed, 'token-side')).toBeUndefined()
    const rectOnly = buildMapMenu({ kind: 'elements', ids: ['r1'] }, withArch(map))
    expect(find(rectOnly, 'token-vision')).toBeUndefined()
  })

  it('marks the current side, toggles vision and changes the archetype', () => {
    const a = actions()
    const map = makeMap([token('k1', { vision: { angleDeg: 30, rangeM: 40 } })])
    const items = buildMapMenu({ kind: 'elements', ids: ['k1'] }, withArch(map, a))
    const side = find(items, 'token-side')
    if (side && isSubmenu(side)) {
      expect(labels(side.items)).toEqual(['Gracz', 'Wróg', 'Neutralny'])
      expect(side.items.map((i) => isAction(i) && i.checked)).toEqual([false, true, false])
    }
    const vision = find(items, 'token-vision')
    if (vision && isAction(vision)) {
      expect(vision.checked).toBe(true)
      vision.onSelect()
      expect(a.setVision).toHaveBeenCalledWith(['k1'], false)
    }
    const arch = find(items, 'token-archetype')
    if (arch && isSubmenu(arch)) {
      const sniper = arch.items[1]
      if (isAction(sniper)) sniper.onSelect()
      expect(a.setArchetype).toHaveBeenCalledWith(['k1'], 'sniper')
    }
  })
})

describe('archetype save / update menu items', () => {
  const tk = (id: string) =>
    ({ id, type: 'token', x: 0, y: 0, rotation: 0, locked: false, hiddenFromPlayers: false, size: 1.6, vision: null, archetypeId: 'mook', label: 'T', side: 'enemy', notes: '', hp: { current: 1, max: 1 }, reflexes: null, showHpToPlayers: false, color: null }) as unknown as MapElement
  const build = (archetypeId: string, arch: Record<string, unknown>, ids = ['k1'], a = actions()) => {
    const el = { ...tk('k1'), archetypeId } as MapElement
    const el2 = { ...tk('k2'), archetypeId } as MapElement
    const ctx0 = ctx(makeMap([el, el2]), false, a)
    return { a, items: buildMapMenu({ kind: 'elements', ids }, { ...ctx0, archetypes: [{ id: archetypeId, name: 'X', ...arch }] }) }
  }

  it('offers „Zapisz jako archetyp…” for one token and opens the dialog', () => {
    const { a, items } = build('mook', { builtIn: true, overridden: false })
    const save = find(items, 'token-save-archetype')
    expect(save && isAction(save)).toBe(true)
    if (save && isAction(save)) save.onSelect()
    expect(a.saveAsArchetype).toHaveBeenCalledWith('k1')
    expect(find(items, 'token-update-archetype')).toBeUndefined()
  })
  it('offers the update item only for custom or overridden archetypes', () => {
    const custom = build('vex', { builtIn: false })
    const upd = find(custom.items, 'token-update-archetype')
    expect(upd && isAction(upd)).toBe(true)
    if (upd && isAction(upd)) upd.onSelect()
    expect(custom.a.updateArchetype).toHaveBeenCalledWith('k1')
    expect(find(build('mook', { builtIn: true, overridden: true }).items, 'token-update-archetype')).toBeDefined()
  })
  it('hides both items for a multi-token selection', () => {
    const { items } = build('vex', { builtIn: false }, ['k1', 'k2'])
    expect(find(items, 'token-save-archetype')).toBeUndefined()
  })
  it('groups archetype entries under Gracze / Własne / Wbudowane labels', () => {
    const el = { ...tk('k1') } as MapElement
    const items = buildMapMenu(canvas, {
      ...ctx(makeMap([el])),
      archetypes: [
        { id: 'mook', name: 'Cieć', builtIn: true, defaults: {} },
        { id: 'vex', name: 'Vex', builtIn: false, defaults: { side: 'player' } },
        { id: 'smok', name: 'Smok', builtIn: false, defaults: {} },
      ],
    })
    const item = find(items, 'add-token')
    if (item && isSubmenu(item)) {
      expect(item.items.map((i) => ('label' in i ? i.label : '-'))).toEqual(['Gracze', 'Vex', 'Własne', 'Smok', 'Wbudowane', 'Cieć'])
    } else throw new Error('no submenu')
  })
})

describe('combat menu', () => {
  const labelOf = (item: MenuItem | undefined) => (item && 'label' in item ? item.label : undefined)
  const mapOf = (...ids: [string, Record<string, unknown>?][]) =>
    makeMap(ids.map(([id, extra]) => createToken('enemy', { id, ...extra }) as MapElement))
  const withCombat = (map: TacticalMap, inCombat: string[], a = actions()): MapMenuContext => ({
    ...ctx(map, false, a),
    encounterTokenIds: new Set(inCombat),
  })
  const items = (map: TacticalMap, ids: string[], inCombat: string[], a = actions()) =>
    buildMapMenu({ kind: 'elements', ids }, withCombat(map, inCombat, a))

  it('offers „Dodaj do walki” for a token outside the encounter and wires it up', () => {
    const a = actions()
    const found = find(items(mapOf(['k1']), ['k1'], [], a), 'combat-add')
    expect(labelOf(found)).toBe('Dodaj do walki')
    if (found && isAction(found)) found.onSelect()
    expect(a.addToEncounter).toHaveBeenCalledWith(['k1'])
  })

  it('offers „Usuń z walki” for a token already in', () => {
    const a = actions()
    const list = items(mapOf(['k1']), ['k1'], ['k1'], a)
    expect(find(list, 'combat-add')).toBeUndefined()
    const found = find(list, 'combat-remove')
    expect(labelOf(found)).toBe('Usuń z walki')
    if (found && isAction(found)) found.onSelect()
    expect(a.removeFromEncounter).toHaveBeenCalledWith(['k1'])
  })

  it('counts only the tokens still outside for a multi-selection', () => {
    const a = actions()
    const map = mapOf(['k1'], ['k2'], ['k3'])
    const found = find(items(map, ['k1', 'k2', 'k3'], ['k1'], a), 'combat-add')
    expect(labelOf(found)).toBe('Dodaj do walki (2)')
    if (found && isAction(found)) found.onSelect()
    expect(a.addToEncounter).toHaveBeenCalledWith(['k2', 'k3'])
    expect(find(items(map, ['k1', 'k2', 'k3'], ['k1']), 'combat-damage')).toBeUndefined()
  })

  it('offers damage for a single token and initiative only when REF is set', () => {
    const a = actions()
    const list = items(mapOf(['k1', { reflexes: 7 }], ['k2']), ['k1'], [], a)
    const damage = find(list, 'combat-damage')
    if (damage && isAction(damage)) damage.onSelect()
    expect(a.openDamage).toHaveBeenCalledWith('k1')
    const roll = find(list, 'combat-roll')
    expect(labelOf(roll)).toBe('Rzuć inicjatywę')
    if (roll && isAction(roll)) roll.onSelect()
    expect(a.rollInitiative).toHaveBeenCalledWith(['k1'])
    expect(find(items(mapOf(['k2']), ['k2'], []), 'combat-roll')).toBeUndefined()
  })

  it('has no combat items for non-tokens', () => {
    const map = makeMap([rect('r1')])
    expect(find(items(map, ['r1'], []), 'combat-add')).toBeUndefined()
  })
})

describe('group items', () => {
  const grp = (id: string, children: MapElement[], extra: Partial<MapElement> = {}): MapElement =>
    ({
      id,
      type: 'group',
      x: 0,
      y: 0,
      rotation: 0,
      locked: false,
      hiddenFromPlayers: false,
      name: '',
      children,
      ...extra,
    }) as MapElement

  it('offers Grupuj (Ctrl+G) for two editable elements and runs it on the whole selection', () => {
    const a = actions()
    const map = makeMap([rect('a'), rect('b')])
    const items = buildMapMenu({ kind: 'elements', ids: ['a', 'b'] }, ctx(map, false, a))
    const item = find(items, 'group')
    expect(item && isAction(item) && item.shortcut).toBe('Ctrl+G')
    if (item && isAction(item)) item.onSelect()
    expect(a.group).toHaveBeenCalledWith(['a', 'b'])
    expect(find(items, 'ungroup')).toBeUndefined()
  })

  it('does not offer Grupuj for a single element', () => {
    const map = makeMap([rect('a'), rect('b')])
    expect(find(buildMapMenu({ kind: 'elements', ids: ['a'] }, ctx(map)), 'group')).toBeUndefined()
  })

  it('offers Rozgrupuj, edit contents and rename for one group', () => {
    const a = actions()
    const map = makeMap([grp('g', [rect('a'), rect('b')])])
    const items = buildMapMenu({ kind: 'elements', ids: ['g'] }, ctx(map, false, a))
    const ungroup = find(items, 'ungroup')
    expect(ungroup && isAction(ungroup) && ungroup.shortcut).toBe('Ctrl+Shift+G')
    expect(labels(items)).toEqual(expect.arrayContaining(['Rozgrupuj', 'Edytuj zawartość grupy', 'Zmień nazwę grupy']))
    const enter = find(items, 'group-enter')
    if (enter && isAction(enter)) enter.onSelect()
    expect(a.enterGroup).toHaveBeenCalledWith('g')
    const rename = find(items, 'group-rename')
    if (rename && isAction(rename)) rename.onSelect()
    expect(a.renameGroup).toHaveBeenCalledWith('g')
  })

  it('finds elements inside groups for the normal element items (lock / layer)', () => {
    const map = makeMap([grp('g', [rect('a', 0, 0, { locked: true }), rect('b')])])
    const items = buildMapMenu({ kind: 'elements', ids: ['a'] }, ctx(map))
    const lock = find(items, 'lock')
    expect(lock && isAction(lock) && lock.label).toBe('Odblokuj')
  })

  it('hit-tests locked elements only at the level being edited', () => {
    const map = makeMap([grp('g', [rect('a', 0, 0, { locked: true }), rect('b', 10, 10)], { locked: true })])
    expect(hitLockedElement(map, { x: 1, y: 1 }, 0)).toBe('g')
    expect(hitLockedElement(map, { x: 1, y: 1 }, 0, ['g'])).toBe('a')
  })
})

describe('line of sight items', () => {
  const tokens = (...ids: string[]) => makeMap(ids.map((id) => createToken('player', { id }) as MapElement))

  it('offers Blokuje widok and the height presets for shapes', () => {
    const a = actions()
    const map = makeMap([rect('r1'), rect('r2', 0, 0, { occluder: { heightM: 1 } })])
    const items = buildMapMenu({ kind: 'elements', ids: ['r1', 'r2'] }, ctx(map, false, a))
    const toggle = find(items, 'occluder')
    if (!toggle || !isAction(toggle)) throw new Error('no occluder item')
    expect(toggle.checked).toBe(false)
    toggle.onSelect()
    expect(a.setOccluder).toHaveBeenCalledWith(['r1', 'r2'], { heightM: 1 })
    const heights = find(items, 'occluder-height')
    if (!heights || !isSubmenu(heights)) throw new Error('no height submenu')
    expect(labels(heights.items)).toEqual(['Do sufitu', '2 m', 'Niska osłona 1 m', '0,5 m'])
    const full = heights.items[0]
    if (isAction(full)) full.onSelect()
    expect(a.setOccluder).toHaveBeenLastCalledWith(['r1', 'r2'], { heightM: null })
  })

  it('switches blocking off when every shape already blocks', () => {
    const a = actions()
    const map = makeMap([rect('r1', 0, 0, { occluder: { heightM: null } })])
    const toggle = find(buildMapMenu({ kind: 'elements', ids: ['r1'] }, ctx(map, false, a)), 'occluder')
    if (!toggle || !isAction(toggle)) throw new Error('no occluder item')
    expect(toggle.checked).toBe(true)
    toggle.onSelect()
    expect(a.setOccluder).toHaveBeenCalledWith(['r1'], null)
  })

  it('has no sight items for text elements', () => {
    const items = buildMapMenu({ kind: 'elements', ids: ['t'] }, ctx(makeMap([text('t')])))
    expect(find(items, 'occluder')).toBeUndefined()
  })

  it('offers Postawa on tokens and marks the current stance', () => {
    const a = actions()
    const map = makeMap([createToken('player', { id: 't1', stance: 'crouching' }) as MapElement])
    const stance = find(buildMapMenu({ kind: 'elements', ids: ['t1'] }, ctx(map, false, a)), 'token-stance')
    if (!stance || !isSubmenu(stance)) throw new Error('no stance submenu')
    expect(labels(stance.items)).toEqual(['Stoi (1,7 m)', 'Kuca (1 m)', 'Leży (0,3 m)', 'Własna wysokość…'])
    expect(stance.items.map((i) => isAction(i) && !!i.checked)).toEqual([false, true, false, false])
    const prone = stance.items[2]
    if (isAction(prone)) prone.onSelect()
    expect(a.setStance).toHaveBeenCalledWith(['t1'], 'prone')
  })

  it('offers Sprawdź linię wzroku only for exactly two tokens', () => {
    const a = actions()
    const map = tokens('a', 'b', 'c')
    const two = find(buildMapMenu({ kind: 'elements', ids: ['a', 'b'] }, ctx(map, false, a)), 'token-los')
    if (!two || !isAction(two)) throw new Error('no los item')
    two.onSelect()
    expect(a.checkLineOfSight).toHaveBeenCalledWith(['a', 'b'])
    expect(find(buildMapMenu({ kind: 'elements', ids: ['a', 'b', 'c'] }, ctx(map)), 'token-los')).toBeUndefined()
    expect(find(buildMapMenu({ kind: 'elements', ids: ['a'] }, ctx(map)), 'token-los')).toBeUndefined()
  })

  it('has a Widok graczy toggle on the canvas', () => {
    const a = actions()
    const on = find(buildMapMenu(canvas, { ...ctx(makeMap([]), false, a), playerView: true }), 'player-view')
    if (!on || !isAction(on)) throw new Error('no player-view item')
    expect(on.checked).toBe(true)
    on.onSelect()
    expect(a.setPlayerView).toHaveBeenCalledWith(false)
  })
})

describe('boolean shape entries', () => {
  it('offers the four operations for 2+ shapes', () => {
    const a = actions()
    const map = makeMap([rect('r1'), rect('r2', 5, 5)])
    const item = find(buildMapMenu({ kind: 'elements', ids: ['r1', 'r2'] }, ctx(map, false, a)), 'combine')
    if (!item || !isSubmenu(item)) throw new Error('no combine')
    expect(labels(item.items)).toEqual(['Połącz', 'Odejmij', 'Część wspólna', 'Wyklucz'])
    const sub = item.items[1]
    if (isAction(sub)) sub.onSelect()
    expect(a.combine).toHaveBeenCalledWith(['r1', 'r2'], 'subtract')
  })
  it('offers operation switch, edit, flatten and split for a compound', () => {
    const a = actions()
    const compound = {
      id: 'c1', type: 'compound', x: 0, y: 0, rotation: 0, locked: false, hiddenFromPlayers: false,
      name: '', op: 'union', fill: null, stroke: '#ffffff', strokeWidth: 0.1, children: [rect('r1')],
    } as MapElement
    const map = makeMap([compound])
    const items = buildMapMenu({ kind: 'elements', ids: ['c1'] }, ctx(map, false, a))
    const op = find(items, 'compound-op')
    if (!op || !isSubmenu(op)) throw new Error('no op')
    expect(op.items.filter((i) => isAction(i) && i.checked).map((i) => (isAction(i) ? i.label : ''))).toEqual(['Połącz'])
    expect(labels(items)).toEqual(expect.arrayContaining(['Zmień operację', 'Spłaszcz', 'Rozłącz', 'Edytuj kształty']))
  })
})

describe('device link entries', () => {
  const nodes = [
    { floorId: 'f1', contentId: 'n1', floorLabel: '3', dv: 8, name: '' },
    { floorId: 'f2', contentId: 'n2', floorLabel: '4B', dv: 10, name: 'Brama' },
  ]
  const device = (id: string, nodeRef: { floorId: string; contentId: string } | null = null): MapElement =>
    ({ id, type: 'device', x: 0, y: 0, rotation: 0, locked: false, hiddenFromPlayers: false, kind: 'camera', label: '', nodeRef }) as MapElement
  const withNodes = (map: TacticalMap, a = actions()): MapMenuContext => ({ ...ctx(map, false, a), nodes })

  it('lists the nodes with the current one checked, plus „Brak powiązania”', () => {
    const a = actions()
    const map = makeMap([device('d1', { floorId: 'f2', contentId: 'n2' }), device('d2', { floorId: 'f2', contentId: 'n2' })])
    const items = buildMapMenu({ kind: 'elements', ids: ['d1', 'd2'] }, withNodes(map, a))
    const link = find(items, 'device-link')
    if (!link || !isSubmenu(link)) throw new Error('no link submenu')
    expect(link.label).toBe('Powiąż z węzłem')
    expect(labels(link.items)).toEqual([
      'Brak powiązania',
      'Piętro 3 · Węzeł kontrolny PT 8',
      'Piętro 4B · Węzeł kontrolny PT 10 – Brama',
    ])
    expect(link.items.map((i) => isAction(i) && i.checked)).toEqual([false, false, true])
    const first = link.items[1]
    if (isAction(first)) first.onSelect()
    expect(a.linkDevices).toHaveBeenCalledWith(['d1', 'd2'], { floorId: 'f1', contentId: 'n1' })
    const none = link.items[0]
    if (isAction(none)) none.onSelect()
    expect(a.linkDevices).toHaveBeenCalledWith(['d1', 'd2'], null)
  })

  it('offers „Przejdź do węzła” only when every selected device shares one node', () => {
    const a = actions()
    const linked = makeMap([device('d1', { floorId: 'f1', contentId: 'n1' }), device('d2')])
    expect(find(buildMapMenu({ kind: 'elements', ids: ['d2'] }, withNodes(linked)), 'device-goto-node')).toBeUndefined()
    expect(find(buildMapMenu({ kind: 'elements', ids: ['d1', 'd2'] }, withNodes(linked)), 'device-goto-node')).toBeUndefined()
    const go = find(buildMapMenu({ kind: 'elements', ids: ['d1'] }, withNodes(linked, a)), 'device-goto-node')
    if (!go || !isAction(go)) throw new Error('no goto')
    go.onSelect()
    expect(a.showNode).toHaveBeenCalledWith({ floorId: 'f1', contentId: 'n1' })
  })

  it('is disabled without control nodes and absent for non-devices', () => {
    const map = makeMap([device('d1'), rect('r1')])
    const none = find(buildMapMenu({ kind: 'elements', ids: ['d1'] }, ctx(map)), 'device-link')
    expect(none && isAction(none) && none.disabled).toBe(true)
    expect(find(buildMapMenu({ kind: 'elements', ids: ['r1'] }, withNodes(map)), 'device-link')).toBeUndefined()
  })
})
