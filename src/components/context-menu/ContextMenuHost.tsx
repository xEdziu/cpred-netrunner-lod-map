import { useEffect, useRef } from 'react'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { isLabel, isSeparator, isSubmenu, type ActionItem, type MenuItem, type MenuPosition } from './types'

export interface ContextMenuHostProps {
  /** Viewport coordinates; null = closed. */
  position: MenuPosition | null
  items: MenuItem[]
  onClose: () => void
  /** Selections this soon after opening are ignored (a long-press release must not pick an item). */
  ignoreSelectMs?: number
  'aria-label'?: string
}

const ITEM_TOUCH = 'pointer-coarse:min-h-11'

function Row({ item, onPick }: { item: MenuItem; onPick: (item: ActionItem, e: Event) => void }) {
  if (isSeparator(item)) return <DropdownMenuSeparator />
  if (isLabel(item)) return <DropdownMenuLabel>{item.label}</DropdownMenuLabel>
  const Icon = item.icon
  if (isSubmenu(item)) {
    return (
      <DropdownMenuSub>
        <DropdownMenuSubTrigger disabled={item.disabled} className={ITEM_TOUCH}>
          {Icon && <Icon />}
          {item.label}
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent collisionPadding={8} className="max-h-(--radix-dropdown-menu-content-available-height) overflow-y-auto">
          {item.items.map((child, i) => (
            <Row key={'id' in child ? child.id : `${i}`} item={child} onPick={onPick} />
          ))}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    )
  }
  const shortcut = item.shortcut ? <DropdownMenuShortcut>{item.shortcut}</DropdownMenuShortcut> : null
  if (item.checked !== undefined) {
    return (
      <DropdownMenuCheckboxItem
        checked={item.checked}
        disabled={item.disabled}
        className={ITEM_TOUCH}
        onSelect={(e) => onPick(item, e)}
      >
        {Icon && <Icon />}
        {item.label}
        {shortcut}
      </DropdownMenuCheckboxItem>
    )
  }
  return (
    <DropdownMenuItem disabled={item.disabled} className={ITEM_TOUCH} onSelect={(e) => onPick(item, e)}>
      {Icon && <Icon />}
      {item.label}
      {shortcut}
    </DropdownMenuItem>
  )
}

/**
 * One controlled menu opened at arbitrary viewport coordinates (mouse or long-press), built on the
 * themed Radix dropdown with a zero-size anchor. Closes on Esc, outside press, scroll, resize and
 * tab change; collision-aware so it stays on screen.
 */
export function ContextMenuHost({ position, items, onClose, ignoreSelectMs = 0, ...rest }: ContextMenuHostProps) {
  const open = position !== null
  const openedAt = useRef(0)
  const pending = useRef<(() => void) | null>(null)
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })

  useEffect(() => {
    if (!open) return
    openedAt.current = Date.now()
    const close = () => closeRef.current()
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') close()
    }
    // scrolling a long menu (or submenu) itself must not close it; only page/panel scrolls do
    const onScroll = (e: Event) => {
      const target = e.target as Element | null
      if (target?.closest?.('[role="menu"]')) return
      close()
    }
    window.addEventListener('resize', close)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('blur', close)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('blur', close)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [open])

  const runPending = () => {
    const fn = pending.current
    pending.current = null
    fn?.()
  }

  const pick = (item: ActionItem, e: Event) => {
    if (ignoreSelectMs > 0 && Date.now() - openedAt.current < ignoreSelectMs) {
      e.preventDefault()
      return
    }
    // run after the menu released focus/pointer locks, so actions may focus inputs
    pending.current = item.onSelect
    window.setTimeout(runPending, 60)
  }

  return (
    <DropdownMenu open={open} onOpenChange={(o) => !o && onClose()}>
      <DropdownMenuTrigger asChild>
        <span
          aria-hidden="true"
          data-slot="context-menu-anchor"
          className="pointer-events-none fixed size-0"
          style={{ left: position?.x ?? 0, top: position?.y ?? 0 }}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        aria-label={rest['aria-label'] ?? 'Menu kontekstowe'}
        side="bottom"
        align="start"
        sideOffset={4}
        collisionPadding={8}
        className="w-auto max-w-[calc(100vw-1rem)] min-w-52"
        onCloseAutoFocus={(e) => {
          e.preventDefault()
          runPending()
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        {items.map((item, i) => (
          <Row key={'id' in item ? item.id : `${i}`} item={item} onPick={pick} />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
