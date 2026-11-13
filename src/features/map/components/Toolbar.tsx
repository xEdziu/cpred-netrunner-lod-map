import { useState } from 'react'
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

/** Tool column (md+) / bottom bar (phone). „Obraz” is an action: it opens the file picker. */
export function Toolbar() {
  const tool = useEditorStore((s) => s.tool)
  const isMd = useMediaQuery('(min-width: 768px)')
  const [flyout, setFlyout] = useState<FlyoutTool | null>(null)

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

  return (
    <TooltipProvider delayDuration={300}>
      <div
        role="toolbar"
        aria-label="Narzędzia mapy"
        aria-orientation={isMd ? 'vertical' : 'horizontal'}
        data-testid="map-toolbar"
        className="order-last shrink-0 overflow-x-auto border-t bg-card p-1 md:order-first md:overflow-x-visible md:overflow-y-auto md:border-t-0 md:border-r"
      >
        <div className="mx-auto flex w-max gap-1 md:mx-0 md:min-h-full md:w-auto md:flex-col">
          {TOOLS.map(({ tool: id, label, shortcut, Icon }) => {
            const active = tool === id
            const fogGroupStart = id === 'reveal'
            const hasFlyout = isFlyoutTool(id)
            const button = (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant={active ? 'default' : 'ghost'}
                    className={cn(BUTTON)}
                    aria-label={label}
                    aria-pressed={id === 'image' ? undefined : active}
                    aria-haspopup={hasFlyout ? 'dialog' : undefined}
                    aria-expanded={hasFlyout ? flyout === id : undefined}
                    aria-keyshortcuts={shortcut}
                    data-flyout-trigger={hasFlyout ? '' : undefined}
                    onClick={() => press(id)}
                  >
                    <Icon />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side={isMd ? 'right' : 'top'}>
                  {shortcut ? `${label} (${shortcut})` : label}
                </TooltipContent>
              </Tooltip>
            )
            const divider = fogGroupStart ? (
              <div
                role="separator"
                aria-label="Mgła"
                title="Mgła: co widzą gracze"
                className="mx-1 w-px shrink-0 self-stretch bg-border md:mx-0 md:my-1 md:h-px md:w-auto md:self-auto"
              />
            ) : null
            if (!hasFlyout) return <span key={id} className="contents">{divider}{button}</span>
            const fid: FlyoutTool = id as FlyoutTool
            return (
              <div key={id} className="contents">
                {divider}
                {isMd ? (
                  <Popover open={flyout === fid} onOpenChange={(o) => !o && setFlyout((f) => (f === fid ? null : f))}>
                    <PopoverAnchor asChild>
                      <div className="shrink-0">{button}</div>
                    </PopoverAnchor>
                    <PopoverContent
                      side="right"
                      align="start"
                      aria-label={FLYOUT_TITLES[fid]}
                      onInteractOutside={(e) => {
                        // the button itself toggles; do not close-and-reopen
                        if ((e.target as Element).closest?.('[data-flyout-trigger]')) e.preventDefault()
                      }}
                    >
                      {body(fid)}
                    </PopoverContent>
                  </Popover>
                ) : (
                  button
                )}
              </div>
            )
          })}
          <PanelToggleButton className={cn(BUTTON, 'lg:hidden md:mt-auto')} />
        </div>
      </div>
      {!isMd && (
        <Sheet open={flyout !== null} onOpenChange={(o) => !o && setFlyout(null)}>
          <SheetContent side="bottom" className="max-h-[70dvh] gap-0 overflow-y-auto p-3 pb-6">
            <SheetHeader className="p-0 pb-2">
              <SheetTitle className="uppercase">{flyout ? FLYOUT_TITLES[flyout] : ''}</SheetTitle>
              <SheetDescription className="sr-only">Opcje narzędzia</SheetDescription>
            </SheetHeader>
            {flyout && body(flyout)}
          </SheetContent>
        </Sheet>
      )}
    </TooltipProvider>
  )
}
