import { useState, type ReactNode } from 'react'
import {
  BrickWall,
  Cctv,
  Circle,
  Eye,
  EyeOff,
  Hand,
  ImagePlus,
  MousePointer2,
  Pencil,
  RadioTower,
  Spline,
  Square,
  SquareDashed,
  Type,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { cn } from '@/lib/utils'
import { useEditorStore, type Tool } from '../editorStore'
import { PanelToggleButton } from '../panels/MapSidePanel'
import { chooseTool } from '../toolActions'
import { FogFlyoutBody } from '../../presentation/FogFlyout'
import { AccessPointFlyoutBody, AreaFlyoutBody, DeviceFlyoutBody, TokenFlyoutBody, WallFlyoutBody } from './ToolFlyouts'

interface ToolDef {
  tool: Tool
  label: string
  shortcut?: string
  Icon: LucideIcon
}

const TOOLS: readonly ToolDef[] = [
  { tool: 'select', label: 'Zaznacz', shortcut: 'V', Icon: MousePointer2 },
  { tool: 'hand', label: 'Rączka', shortcut: 'H', Icon: Hand },
  { tool: 'rect', label: 'Prostokąt', shortcut: 'R', Icon: Square },
  { tool: 'ellipse', label: 'Elipsa', shortcut: 'E', Icon: Circle },
  { tool: 'line', label: 'Linia / wielokąt', shortcut: 'L', Icon: Spline },
  { tool: 'pen', label: 'Pióro', shortcut: 'P', Icon: Pencil },
  { tool: 'text', label: 'Tekst', shortcut: 'T', Icon: Type },
  { tool: 'token', label: 'Token', shortcut: 'K', Icon: UserRound },
  { tool: 'area', label: 'Obszar', shortcut: 'A', Icon: SquareDashed },
  { tool: 'wall', label: 'Ściana', shortcut: 'W', Icon: BrickWall },
  { tool: 'device', label: 'Urządzenie', shortcut: 'D', Icon: Cctv },
  { tool: 'accessPoint', label: 'Punkt dostępu', shortcut: 'U', Icon: RadioTower },
  { tool: 'image', label: 'Obraz', shortcut: 'I', Icon: ImagePlus },
  { tool: 'reveal', label: 'Odsłoń obszar', Icon: Eye },
  { tool: 'hide', label: 'Zasłoń obszar', Icon: EyeOff },
]

/** Tools with a flyout (archetype / area options) next to the button. */
type FlyoutTool = 'token' | 'area' | 'wall' | 'device' | 'accessPoint' | 'reveal' | 'hide'
const FLYOUT_TITLES: Record<FlyoutTool, string> = {
  token: 'Token',
  area: 'Obszar',
  wall: 'Ściana',
  device: 'Urządzenie',
  accessPoint: 'Punkt dostępu',
  reveal: 'Odsłoń obszar',
  hide: 'Zasłoń obszar',
}
const isFlyoutTool = (tool: Tool): tool is FlyoutTool =>
  tool === 'token' || tool === 'area' || tool === 'wall' || tool === 'device' || tool === 'accessPoint' || tool === 'reveal' || tool === 'hide'

const BUTTON = 'size-10 shrink-0 pointer-coarse:size-11'

/** Related tools share one button on desktop; its flyout lists them, the button shows the active one. */
type GroupId = 'shapes' | 'net' | 'fog'
interface GroupDef {
  id: GroupId
  label: string
  tools: readonly Tool[]
}
const GROUPS: readonly GroupDef[] = [
  { id: 'shapes', label: 'Kształty', tools: ['rect', 'ellipse', 'line', 'pen'] },
  { id: 'net', label: 'NET', tools: ['device', 'accessPoint'] },
  { id: 'fog', label: 'Mgła: odsłoń / zasłoń', tools: ['reveal', 'hide'] },
]
const GROUP_BY_ID = Object.fromEntries(GROUPS.map((g) => [g.id, g])) as Record<GroupId, GroupDef>
const TOOL_BY_ID = Object.fromEntries(TOOLS.map((t) => [t.tool, t])) as Record<Tool, ToolDef>

type DesktopItem = { kind: 'tool'; tool: Tool } | { kind: 'group'; group: GroupId } | { kind: 'divider' }
const DESKTOP_ITEMS: readonly DesktopItem[] = [
  { kind: 'tool', tool: 'select' },
  { kind: 'tool', tool: 'hand' },
  { kind: 'group', group: 'shapes' },
  { kind: 'tool', tool: 'text' },
  { kind: 'tool', tool: 'token' },
  { kind: 'tool', tool: 'area' },
  { kind: 'tool', tool: 'wall' },
  { kind: 'group', group: 'net' },
  { kind: 'tool', tool: 'image' },
  { kind: 'divider' },
  { kind: 'group', group: 'fog' },
]

const GROUP_ROW =
  'flex min-h-9 w-full items-center gap-2 border border-transparent px-2 text-left text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11'

/** Tool column (md+) / bottom bar (phone). "Obraz" is an action: it opens the file picker. */
export function Toolbar() {
  const tool = useEditorStore((s) => s.tool)
  const isMd = useMediaQuery('(min-width: 768px)')
  /** Open flyout: a tool id (token, area…) or a group id (desktop). */
  const [flyout, setFlyout] = useState<string | null>(null)
  const [lastInGroup, setLastInGroup] = useState<Partial<Record<GroupId, Tool>>>({})

  const phoneFlyout = flyout !== null && isFlyoutTool(flyout as Tool) ? (flyout as FlyoutTool) : null

  const press = (id: Tool) => {
    if (isFlyoutTool(id)) {
      // first press picks the tool and offers its options, the next one toggles them
      if (tool !== id) {
        chooseTool(id)
        setFlyout(id)
      } else setFlyout((f) => (f === id ? null : id))
      return
    }
    setFlyout(null)
    chooseTool(id)
  }

  const pressGroup = (g: GroupDef) => {
    const inGroup = g.tools.includes(tool)
    if (!inGroup) {
      chooseTool(lastInGroup[g.id] ?? g.tools[0])
      setFlyout(g.id)
    } else setFlyout((f) => (f === g.id ? null : g.id))
  }

  const pickInGroup = (g: GroupDef, id: Tool) => {
    chooseTool(id)
    setLastInGroup((l) => ({ ...l, [g.id]: id }))
    // net and fog keep the flyout open: the options of the picked tool follow
    if (g.id === 'shapes') setFlyout(null)
  }

  const body = (id: FlyoutTool) =>
    id === 'token' ? (
      <TokenFlyoutBody onDone={() => setFlyout(null)} />
    ) : id === 'wall' ? (
      <WallFlyoutBody onDone={() => setFlyout(null)} />
    ) : id === 'device' ? (
      <DeviceFlyoutBody onDone={() => setFlyout(null)} />
    ) : id === 'accessPoint' ? (
      <AccessPointFlyoutBody onDone={() => setFlyout(null)} />
    ) : id === 'reveal' || id === 'hide' ? (
      <FogFlyoutBody onDone={() => setFlyout(null)} />
    ) : (
      <AreaFlyoutBody onDone={() => setFlyout(null)} />
    )

  const groupBody = (g: GroupDef) => (
    <div className="flex flex-col gap-2" data-testid={`group-flyout-${g.id}`}>
      <p className="px-1 font-heading text-sm tracking-wide text-muted-foreground uppercase">{g.label}</p>
      <div role="group" aria-label={g.label} className="flex flex-col">
        {g.tools.map((id) => {
          const { label, shortcut, Icon } = TOOL_BY_ID[id]
          return (
            <button
              key={id}
              type="button"
              aria-pressed={tool === id}
              aria-keyshortcuts={shortcut}
              onClick={() => pickInGroup(g, id)}
              className={cn(GROUP_ROW, tool === id && 'border-primary bg-accent text-accent-foreground')}
            >
              <Icon className="size-4 shrink-0" />
              <span className="flex-1">{label}</span>
              {shortcut && <kbd className="font-mono text-xs text-muted-foreground">{shortcut}</kbd>}
            </button>
          )
        })}
      </div>
      {g.tools.includes(tool) && isFlyoutTool(tool) && g.id !== 'shapes' && body(tool)}
    </div>
  )

  const toolButton = (def: ToolDef, opts: { flyoutId?: string; group?: GroupDef; onPress: () => void }): ReactNode => {
    const { tool: id, label, shortcut, Icon } = def
    const active = opts.group ? opts.group.tools.includes(tool) : tool === id
    const hasFlyout = opts.flyoutId !== undefined
    const groupLabel = opts.group ? `${opts.group.label}: ${label}` : label
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant={active ? 'default' : 'ghost'}
            className={cn(BUTTON, 'relative')}
            aria-label={opts.group ? groupLabel : label}
            aria-pressed={id === 'image' ? undefined : active}
            aria-haspopup={hasFlyout ? 'dialog' : undefined}
            aria-expanded={hasFlyout ? flyout === opts.flyoutId : undefined}
            aria-keyshortcuts={shortcut}
            data-flyout-trigger={hasFlyout ? '' : undefined}
            data-group={opts.group?.id}
            onClick={opts.onPress}
          >
            <Icon />
            {opts.group && (
              <span
                aria-hidden="true"
                className="absolute right-0.5 bottom-0.5 size-0 border-b-[5px] border-l-[5px] border-b-current border-l-transparent opacity-70"
              />
            )}
          </Button>
        </TooltipTrigger>
        <TooltipContent side={isMd ? 'right' : 'top'}>
          {shortcut ? `${groupLabel} (${shortcut})` : groupLabel}
        </TooltipContent>
      </Tooltip>
    )
  }

  const withPopover = (id: string, button: ReactNode, content: ReactNode, label: string) => (
    <Popover open={flyout === id} onOpenChange={(o) => !o && setFlyout((f) => (f === id ? null : f))}>
      <PopoverAnchor asChild>
        <div className="shrink-0">{button}</div>
      </PopoverAnchor>
      <PopoverContent
        side="right"
        align="start"
        aria-label={label}
        onInteractOutside={(e) => {
          // the button itself toggles; do not close-and-reopen
          if ((e.target as Element).closest?.('[data-flyout-trigger]')) e.preventDefault()
        }}
      >
        {content}
      </PopoverContent>
    </Popover>
  )

  const divider = (key: string, label: string, title: string) => (
    <div
      key={key}
      role="separator"
      aria-label={label}
      title={title}
      className="mx-1 w-px shrink-0 self-stretch bg-border md:mx-0 md:my-1 md:h-px md:w-auto md:self-auto"
    />
  )

  const desktopItems = DESKTOP_ITEMS.map((item, n) => {
    if (item.kind === 'divider') return divider(`d${n}`, 'Mgła', 'Mgła: co widzą gracze')
    if (item.kind === 'group') {
      const g = GROUP_BY_ID[item.group]
      const shown = g.tools.includes(tool) ? tool : (lastInGroup[g.id] ?? g.tools[0])
      return (
        <div key={g.id} className="contents">
          {withPopover(g.id, toolButton(TOOL_BY_ID[shown], { flyoutId: g.id, group: g, onPress: () => pressGroup(g) }), groupBody(g), g.label)}
        </div>
      )
    }
    const def = TOOL_BY_ID[item.tool]
    if (isFlyoutTool(item.tool)) {
      return (
        <div key={item.tool} className="contents">
          {withPopover(item.tool, toolButton(def, { flyoutId: item.tool, onPress: () => press(item.tool) }), body(item.tool), FLYOUT_TITLES[item.tool])}
        </div>
      )
    }
    return (
      <span key={item.tool} className="contents">
        {toolButton(def, { onPress: () => press(item.tool) })}
      </span>
    )
  })

  const phoneItems = TOOLS.map((def) => {
    const id = def.tool
    const hasFlyout = isFlyoutTool(id)
    return (
      <span key={id} className="contents">
        {id === 'reveal' && divider('fog', 'Mgła', 'Mgła: co widzą gracze')}
        {toolButton(def, { flyoutId: hasFlyout ? id : undefined, onPress: () => press(id) })}
      </span>
    )
  })

  return (
    <TooltipProvider delayDuration={300}>
      <div
        role="toolbar"
        aria-label="Narzędzia mapy"
        aria-orientation={isMd ? 'vertical' : 'horizontal'}
        data-testid="map-toolbar"
        className="order-last flex shrink-0 border-t bg-card p-1 md:order-first md:min-h-0 md:flex-col md:border-t-0 md:border-r"
      >
        <div className="min-w-0 flex-1 overflow-x-auto md:overflow-x-visible md:overflow-y-auto">
          <div className="mx-auto flex w-max gap-1 md:mx-0 md:min-h-full md:w-auto md:flex-col">
            {isMd ? desktopItems : phoneItems}
          </div>
        </div>
        {/* outside the scrolling strip so it is always reachable on phones */}
        <div className="flex shrink-0 gap-1 md:mt-1 lg:hidden">
          <div role="separator" aria-hidden="true" className="mx-1 w-px self-stretch bg-border md:hidden" />
          <PanelToggleButton className={BUTTON} />
        </div>
      </div>
      {!isMd && (
        <Sheet open={phoneFlyout !== null} onOpenChange={(o) => !o && setFlyout(null)}>
          <SheetContent side="bottom" className="max-h-[70dvh] gap-0 overflow-y-auto p-3 pb-6">
            <SheetHeader className="p-0 pb-2">
              <SheetTitle className="uppercase">{phoneFlyout ? FLYOUT_TITLES[phoneFlyout] : ''}</SheetTitle>
              <SheetDescription className="sr-only">Opcje narzędzia</SheetDescription>
            </SheetHeader>
            {phoneFlyout && body(phoneFlyout)}
          </SheetContent>
        </Sheet>
      )}
    </TooltipProvider>
  )
}

