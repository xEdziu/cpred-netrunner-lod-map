import { describe, expect, it } from 'vitest'
import { buildMenu, createMenuRegistry, normalizeMenu, SEPARATOR } from './buildMenu'
import type { ActionItem, MenuItem } from './types'

const item = (id: string): ActionItem => ({ id, label: id, onSelect: () => {} })
const ids = (items: MenuItem[]) => items.map((i) => ('id' in i ? i.id : 'type' in i ? i.type : '?'))

describe('buildMenu', () => {
  it('separates non-empty sections and skips empty ones', () => {
    const menu = buildMenu('t', [[() => [item('a')], () => [item('b')]], [() => []], [() => [item('c')]]])
    expect(ids(menu)).toEqual(['a', 'b', 'separator', 'c'])
  })

  it('treats a flat contributor list as one section', () => {
    expect(ids(buildMenu('t', [() => [item('a')], () => [item('b')]]))).toEqual(['a', 'b'])
  })

  it('passes the target to contributors', () => {
    const menu = buildMenu(3, [[(n) => [item(`n${n}`)]]])
    expect(ids(menu)).toEqual(['n3'])
  })
})

describe('normalizeMenu', () => {
  it('removes edge/double separators and empty submenus', () => {
    const out = normalizeMenu([
      SEPARATOR,
      item('a'),
      SEPARATOR,
      SEPARATOR,
      { id: 'sub', label: 'sub', items: [SEPARATOR] },
      SEPARATOR,
      item('b'),
      SEPARATOR,
    ])
    expect(ids(out)).toEqual(['a', 'separator', 'b'])
  })
})

describe('createMenuRegistry', () => {
  it('orders sections by order then registration and supports unregistering', () => {
    const reg = createMenuRegistry<string>()
    reg.register(() => [item('late')], { order: 2 })
    const off = reg.register(() => [item('x')], { order: 1 })
    reg.register(() => [item('y')], { order: 1 })
    expect(ids(reg.build('t'))).toEqual(['x', 'y', 'separator', 'late'])
    off()
    expect(ids(reg.build('t'))).toEqual(['y', 'separator', 'late'])
  })
})
