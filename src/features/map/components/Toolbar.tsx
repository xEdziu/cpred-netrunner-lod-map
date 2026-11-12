import {
  Circle,
  Hand,
  ImagePlus,
  MousePointer2,
  Pencil,
  Spline,
  Square,
  Type,
  type LucideIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { cn } from '@/lib/utils'
import { useEditorStore, type Tool } from '../editorStore'
import { PanelToggleButton } from '../panels/MapSidePanel'
import { chooseTool } from '../toolActions'

interface ToolDef {
  tool: Tool
  label: string
  shortcut: string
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
  { tool: 'image', label: 'Obraz', shortcut: 'I', Icon: ImagePlus },
]

const BUTTON = 'size-10 shrink-0 pointer-coarse:size-11'

/** Tool column (md+) / bottom bar (phone). „Obraz” is an action: it opens the file picker. */
export function Toolbar() {
  const tool = useEditorStore((s) => s.tool)
  const isMd = useMediaQuery('(min-width: 768px)')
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
            return (
              <Tooltip key={id}>
                <TooltipTrigger asChild>
                  <Button
                    variant={active ? 'default' : 'ghost'}
                    className={cn(BUTTON)}
                    aria-label={label}
                    aria-pressed={id === 'image' ? undefined : active}
                    aria-keyshortcuts={shortcut}
                    onClick={() => chooseTool(id)}
                  >
                    <Icon />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side={isMd ? 'right' : 'top'}>
                  {label} ({shortcut})
                </TooltipContent>
              </Tooltip>
            )
          })}
          <PanelToggleButton className={cn(BUTTON, 'lg:hidden md:mt-auto')} />
        </div>
      </div>
    </TooltipProvider>
  )
}
