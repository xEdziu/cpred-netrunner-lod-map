import type { ComponentType } from 'react'

export type MenuIcon = ComponentType<{ className?: string }>

export interface ActionItem {
  id: string
  label: string
  icon?: MenuIcon
  /** Hint only (e.g. "Ctrl+D"); the shortcut itself is handled elsewhere. */
  shortcut?: string
  disabled?: boolean
  /** Dangerous action; builders put it after a separator. Rendered in the normal text colour. */
  destructive?: boolean
  /** When defined the item is a toggle and shows a check icon while true. */
  checked?: boolean
  onSelect: () => void
}

export interface SubmenuItem {
  id: string
  label: string
  icon?: MenuIcon
  disabled?: boolean
  items: MenuItem[]
}

export interface SeparatorItem {
  type: 'separator'
}

export interface LabelItem {
  type: 'label'
  label: string
}

export type MenuItem = ActionItem | SubmenuItem | SeparatorItem | LabelItem

export const isSeparator = (item: MenuItem): item is SeparatorItem => 'type' in item && item.type === 'separator'
export const isLabel = (item: MenuItem): item is LabelItem => 'type' in item && item.type === 'label'
export const isSubmenu = (item: MenuItem): item is SubmenuItem => 'items' in item
export const isAction = (item: MenuItem): item is ActionItem => 'onSelect' in item

/** Screen (viewport) coordinates the menu opens at. */
export interface MenuPosition {
  x: number
  y: number
}
