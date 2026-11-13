import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useMediaQuery } from '@/hooks/useMediaQuery'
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
import { isLabel, isSeparator, isSubmenu, type ActionItem, type MenuItem, type MenuPosition, type SubmenuItem } from './types'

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

interface RowProps {
  item: MenuItem
  onPick: (item: ActionItem, e: Event) => void
  /** Narrow screens: submenus replace the menu content instead of flying out beside it. */
  onDrill?: (id: string) => void
}

function Row({ item, onPick, onDrill }: RowProps) {
  if (isSeparator(item)) return <DropdownMenuSeparator />
  if (isLabel(item)) return <DropdownMenuLabel>{item.label}</DropdownMenuLabel>
  const Icon = item.icon
  if (isSubmenu(item) && onDrill) {
    return (
      <DropdownMenuItem
        disabled={item.disabled}
        className={ITEM_TOUCH}
        aria-haspopup="menu"
        onSelect={(e) => {
          e.preventDefault()
          onDrill(item.id)
        }}
      >
        {Icon && <Icon />}
        {item.label}
        <ChevronRight className="ml-auto" />
      </DropdownMenuItem>
    )
  }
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
  const narrow = useMediaQuery('(max-width: 639px)')
  /** Ids of the submenus drilled into (narrow screens only). */
  const [drill_, setDrill] = useState<{ at: MenuPosition | null; path: string[] }>({ at: position, path: [] })
  // a new opening (or closing) starts from the top level again
  if (drill_.at !== position) setDrill({ at: position, path: [] })
  const path = drill_.at === position ? drill_.path : []
  const setPath = (fn: (p: string[]) => string[]) => setDrill((d) => ({ at: position, path: fn(d.at === position ? d.path : []) }))
  const contentRef = useRef<HTMLDivElement>(null)
  const openedAt = useRef(0)
  const pending = useRef<(() => void) | null>(null)
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })

  // the focused row disappears on drill-down: put focus on the first row of the new level
  useEffect(() => {
    if (path.length === 0) return
    contentRef.current?.querySelector<HTMLElement>('[role^="menuitem"]:not([data-disabled])')?.focus()
  }, [path.length])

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

  let level = items
  let parent: SubmenuItem | null = null
  if (narrow) {
    for (const id of path) {
      const next: SubmenuItem | undefined = level.filter(isSubmenu).find((m) => m.id === id)
      if (!next) break
      parent = next
      level = next.items
    }
  }
  const back = () => setPath((p) => p.slice(0, -1))
  const drill = narrow ? (id: string) => setPath((p) => [...p, id]) : undefined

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
        ref={contentRef}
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
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' && parent) {
            e.preventDefault()
            back()
          }
        }}
      >
        {parent && (
          <>
            <DropdownMenuItem
              className={ITEM_TOUCH}
              onSelect={(e) => {
                e.preventDefault()
                back()
              }}
            >
              <ChevronLeft />
              Wstecz
            </DropdownMenuItem>
            <DropdownMenuLabel>{parent.label}</DropdownMenuLabel>
            <DropdownMenuSeparator />
          </>
        )}
        {level.map((item, i) => (
          <Row key={'id' in item ? item.id : `${i}`} item={item} onPick={pick} onDrill={drill} />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
