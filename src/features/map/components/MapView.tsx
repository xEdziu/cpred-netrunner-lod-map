import { useEffect } from 'react'
import { Hand, MousePointer2, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useProjectStore } from '@/store/projectStore'
import { useEditorStore, type Tool } from '../editorStore'
import { MapCanvas } from './MapCanvas'

const TOOLS: { tool: Tool; label: string; shortcut: string; Icon: LucideIcon }[] = [
  { tool: 'select', label: 'Zaznacz', shortcut: 'V', Icon: MousePointer2 },
  { tool: 'hand', label: 'Rączka', shortcut: 'H', Icon: Hand },
]

/** Placeholder toolbar (select/hand); the full toolbar replaces it in a later task. */
function ToolbarStub() {
  const tool = useEditorStore((s) => s.tool)
  const setTool = useEditorStore((s) => s.setTool)
  return (
    <div
      role="toolbar"
      aria-label="Narzędzia mapy"
      aria-orientation="vertical"
      className="order-last flex shrink-0 flex-row justify-center gap-1 overflow-x-auto border-t bg-card p-1 md:order-first md:flex-col md:justify-start md:overflow-x-visible md:border-t-0 md:border-r"
    >
      {TOOLS.map(({ tool: id, label, shortcut, Icon }) => (
        <Button
          key={id}
          variant={tool === id ? 'default' : 'ghost'}
          className={cn('size-10 shrink-0 pointer-coarse:size-11')}
          aria-label={label}
          aria-pressed={tool === id}
          title={`${label} (${shortcut})`}
          onClick={() => setTool(id)}
        >
          <Icon />
        </Button>
      ))}
    </div>
  )
}

export function MapView() {
  const project = useProjectStore((s) => s.project)
  const scene = project?.scenes.find((s) => s.id === project.activeSceneId)
  const sceneId = scene?.id

  // Selection belongs to a scene.
  useEffect(() => {
    useEditorStore.getState().setSelectedIds([])
  }, [sceneId])

  if (!project || !scene) return null
  return (
    <div className="flex h-full min-h-0 flex-col md:flex-row">
      <ToolbarStub />
      <div className="relative min-h-0 min-w-0 flex-1">
        <MapCanvas scene={scene} assets={project.assets} />
      </div>
    </div>
  )
}
