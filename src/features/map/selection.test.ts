import { describe, expect, it } from 'vitest'
import { createProject } from '@/model'
import type { MapElement, TacticalMap } from '@/model'
import {
  allElementIds,
  editableIds,
  elementsInBox,
  marqueeSelection,
  pickEditableLayerId,
  resolveActiveLayerId,
  selectableIds,
  selectedElements,
  toggleId,
} from './selection'

const rect = (id: string, x: number, y: number, extra: Partial<MapElement> = {}): MapElement =>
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

function makeMap(): TacticalMap {
  const map = createProject('T').scenes[0].map
  map.layers = [
    { id: 'L1', name: 'Dół', visible: true, locked: false, elements: [rect('a', 0, 0), rect('b', 10, 0, { locked: true })] },
    { id: 'L2', name: 'Ukryta', visible: false, locked: false, elements: [rect('h', 0, 0)] },
    { id: 'L3', name: 'Zablokowana', visible: true, locked: true, elements: [rect('k', 0, 0)] },
    { id: 'L4', name: 'Góra', visible: true, locked: false, elements: [rect('c', 20, 0)] },
  ]
  return map
}

describe('selectability', () => {
  const map = makeMap()
  it('excludes locked elements and hidden/locked layers', () => {
    expect([...selectableIds(map)].sort()).toEqual(['a', 'c'])
    expect(editableIds(map, ['c', 'b', 'a', 'h', 'k'])).toEqual(['a', 'c'])
  })
  it('lists all ids and selected elements in z-order', () => {
    expect(allElementIds(map).size).toBe(5)
    expect(selectedElements(map, ['c', 'a', 'gone']).map((e) => e.id)).toEqual(['a', 'c'])
  })
})

describe('layers', () => {
  it('picks the preferred layer when editable, else the topmost editable one', () => {
    const map = makeMap()
    expect(pickEditableLayerId(map, 'L1')).toBe('L1')
    expect(pickEditableLayerId(map, 'L3')).toBe('L4')
    expect(pickEditableLayerId(map, null)).toBe('L4')
    map.layers.forEach((l) => (l.locked = true))
    expect(pickEditableLayerId(map, 'L1')).toBeNull()
  })
  it('resolves the active layer', () => {
    const m = makeMap()
    expect(resolveActiveLayerId(m, 'L2')).toBe('L2')
    expect(resolveActiveLayerId(m, 'gone')).toBe('L4')
    expect(resolveActiveLayerId(m, null)).toBe('L4')
  })
})

describe('click and marquee selection', () => {
  const map = makeMap()
  it('toggles ids', () => {
    expect(toggleId(['a'], 'b')).toEqual(['a', 'b'])
    expect(toggleId(['a', 'b'], 'a')).toEqual(['b'])
  })
  it('selects selectable elements whose box intersects the marquee', () => {
    expect(elementsInBox(map, { minX: -1, minY: -1, maxX: 1, maxY: 1 })).toEqual(['a'])
    expect(elementsInBox(map, { minX: -1, minY: -1, maxX: 30, maxY: 3 })).toEqual(['a', 'c'])
    expect(elementsInBox(map, { minX: 9, minY: 0, maxX: 12, maxY: 1 })).toEqual([]) // locked b
    expect(elementsInBox(map, { minX: 5, minY: 5, maxX: 6, maxY: 6 })).toEqual([])
  })
  it('merges with the starting selection when additive', () => {
    const box = { minX: 19, minY: 0, maxX: 22, maxY: 1 }
    expect(marqueeSelection(map, box, ['a'], false)).toEqual(['c'])
    expect(marqueeSelection(map, box, ['a'], true)).toEqual(['a', 'c'])
    expect(marqueeSelection(map, box, ['c'], true)).toEqual(['c'])
  })
  it('ignores the access point range ring', () => {
    const m = makeMap()
    m.layers[0].elements.push({
      id: 'ap',
      type: 'accessPoint',
      x: 50,
      y: 50,
      rotation: 0,
      locked: false,
      hiddenFromPlayers: false,
      label: '',
      rangeM: 6,
    })
    expect(elementsInBox(m, { minX: 54, minY: 50, maxX: 55, maxY: 51 })).toEqual([])
    expect(elementsInBox(m, { minX: 49.8, minY: 49.8, maxX: 50.1, maxY: 50.1 })).toEqual(['ap'])
  })
})
