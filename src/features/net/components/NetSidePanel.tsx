import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { LibraryCard, Project, Scene } from '@/model'
import { EncounterPanel } from '../../encounter/EncounterPanel'
import type { NetHint } from '../netHints'
import { useNetEditorStore, type NetPanelTab } from '../netEditorStore'
import { CardsPanel } from './CardsPanel'
import { FloorPanel } from './FloorPanel'
import { HintsPanel } from './HintsPanel'

const TRIGGER =
  'shrink-0 rounded-none px-2 font-heading text-[13px] pointer-coarse:text-base tracking-wide uppercase after:bg-primary group-data-horizontal/tabs:after:bottom-0'

interface NetSidePanelProps {
  project: Project
  scene: Scene
  hints: readonly NetHint[]
  onPlaceCard: (card: LibraryCard) => void
}

/** „Piętro” | „Karty” | „Walka” | „Uwagi”: right column on lg+, a Sheet below. */
export function NetSidePanel({ project, scene, hints, onPlaceCard }: NetSidePanelProps) {
  const tab = useNetEditorStore((s) => s.panelTab)
  const setTab = useNetEditorStore((s) => s.setPanelTab)
  const selectedFloorId = useNetEditorStore((s) => s.selectedFloorId)
  return (
    <Tabs
      value={tab}
      onValueChange={(v) => setTab(v as NetPanelTab)}
      className="h-full min-h-0 gap-0"
      data-testid="net-side-panel"
    >
      <TabsList
        variant="line"
        aria-label="Panel Sieci"
        className="w-full shrink-0 justify-start gap-0 overflow-x-auto overflow-y-hidden rounded-none border-b bg-card p-0 pr-10 lg:pr-0 group-data-horizontal/tabs:h-10 pointer-coarse:pr-12 pointer-coarse:group-data-horizontal/tabs:h-12"
      >
        <TabsTrigger value="floor" className={TRIGGER}>
          Piętro
        </TabsTrigger>
        <TabsTrigger value="cards" className={TRIGGER}>
          Karty
        </TabsTrigger>
        <TabsTrigger value="combat" className={TRIGGER}>
          Walka
        </TabsTrigger>
        <TabsTrigger value="hints" className={TRIGGER}>
          Uwagi
          {hints.length > 0 && (
            <span
              className="ml-1 min-w-5 bg-muted px-1 text-center text-[11px] leading-5 text-foreground tabular-nums"
              aria-label={`${hints.length} uwag`}
              data-testid="hints-badge"
            >
              {hints.length}
            </span>
          )}
        </TabsTrigger>
      </TabsList>
      <TabsContent value="floor" className="min-h-0 overflow-y-auto">
        <FloorPanel project={project} scene={scene} />
      </TabsContent>
      <TabsContent value="cards" className="min-h-0 overflow-hidden">
        <CardsPanel canPlace={selectedFloorId !== null} onPlace={onPlaceCard} />
      </TabsContent>
      <TabsContent value="combat" className="min-h-0 overflow-hidden">
        <EncounterPanel />
      </TabsContent>
      <TabsContent value="hints" className="min-h-0 overflow-y-auto">
        <HintsPanel hints={hints} />
      </TabsContent>
    </Tabs>
  )
}
