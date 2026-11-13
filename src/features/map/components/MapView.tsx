import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { DamageDialog } from '../../encounter/DamageDialog'
import { AddToLibraryDialog } from '../../library/components/AddToLibraryDialog'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useProjectStore } from '@/store/projectStore'
import { useEditorStore } from '../editorStore'
import { PanelRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { MapSidePanel } from '../panels/MapSidePanel'
import { useMapShortcuts } from '../shortcuts'
import { useEditorSync } from '../useEditorSync'
import { ArchetypeManagerDialog } from './ArchetypeManagerDialog'
import { useArchetypeSource } from '../useArchetypes'
import { SaveArchetypeDialog, UpdateArchetypeDialog } from './TokenArchetypeDialogs'
import { FullPreview } from '../../presentation/FullPreview'
import { usePresentationStore } from '../../presentation/presentationStore'
import { MapCanvas } from './MapCanvas'
import { Toolbar } from './Toolbar'

export function MapView() {
  const project = useProjectStore((s) => s.project)
  const scene = project?.scenes.find((s) => s.id === project.activeSceneId)
  const isLg = useMediaQuery('(min-width: 1024px)')
  const isMd = useMediaQuery('(min-width: 768px)')
  const panelOpen = useEditorStore((s) => s.panelOpen)
  const setPanelOpen = useEditorStore((s) => s.setPanelOpen)
  const coarse = useMediaQuery('(pointer: coarse)')
  const hasSelection = useEditorStore((s) => s.selectedIds.length > 0)
  const setPanelTab = useEditorStore((s) => s.setPanelTab)
  const previewOn = useEditorStore((s) => s.playerView)
  const previewMode = usePresentationStore((s) => s.previewMode)
  const fullPreview = previewOn && previewMode === 'full'

  const archetypes = useArchetypeSource()
  useEditorSync(project)
  useMapShortcuts()

  if (!project || !scene) return null
  return (
    <div className="flex h-full min-h-0 flex-col md:flex-row">
      <Toolbar />
      <ArchetypeManagerDialog />
      <SaveArchetypeDialog />
      <UpdateArchetypeDialog />
      <DamageDialog />
      <AddToLibraryDialog />
      <div className="relative min-h-0 min-w-0 flex-1">
        {fullPreview ? (
          <FullPreview />
        ) : (
          <MapCanvas scene={scene} assets={project.assets} archetypes={archetypes} />
        )}
        {coarse && !isLg && !fullPreview && hasSelection && !panelOpen && (
          <Button
            variant="secondary"
            className="absolute right-3 bottom-[4.5rem] h-11 border border-border px-3"
            data-map-ui
            onClick={() => {
              setPanelTab('properties')
              setPanelOpen(true)
            }}
          >
            <PanelRight data-icon="inline-start" />
            Właściwości
          </Button>
        )}
      </div>
      {isLg ? (
        <aside aria-label="Panel mapy" className="w-80 shrink-0 border-l bg-card">
          <MapSidePanel />
        </aside>
      ) : (
        <Sheet open={panelOpen} onOpenChange={setPanelOpen}>
          <SheetContent
            side={isMd ? 'right' : 'bottom'}
            className="gap-0 p-0 data-[side=bottom]:h-[60dvh] data-[side=right]:w-80"
          >
            <SheetHeader className="sr-only">
              <SheetTitle>Panel mapy</SheetTitle>
              <SheetDescription>Właściwości zaznaczenia i warstwy mapy</SheetDescription>
            </SheetHeader>
            <MapSidePanel />
          </SheetContent>
        </Sheet>
      )}
    </div>
  )
}
