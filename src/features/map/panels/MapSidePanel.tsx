import { PanelRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { EncounterPanel } from '../../encounter/EncounterPanel'
import { ObjectLibraryPanel } from '../../library/components/ObjectLibraryPanel'
import { useEditorStore, type PanelTab } from '../editorStore'
import { LayersPanel } from './LayersPanel'
import { PropertiesPanel } from './PropertiesPanel'

const TRIGGER =
  'shrink-0 rounded-none px-2 font-heading text-[13px] pointer-coarse:text-base tracking-wide uppercase after:bg-primary group-data-horizontal/tabs:after:bottom-0'

/** „Właściwości” | „Warstwy” | „Walka” | „Biblioteka”. Shown in the right column on lg+ and inside a Sheet below. */
export function MapSidePanel() {
  const tab = useEditorStore((s) => s.panelTab)
  const setTab = useEditorStore((s) => s.setPanelTab)
  return (
    <Tabs
      value={tab}
      onValueChange={(v) => setTab(v as PanelTab)}
      className="h-full min-h-0 gap-0"
      data-testid="map-side-panel"
    >
      <TabsList
        variant="line"
        aria-label="Panel mapy"
        className="w-full shrink-0 justify-start gap-0 overflow-x-auto overflow-y-hidden rounded-none border-b bg-card p-0 pr-10 lg:pr-0 group-data-horizontal/tabs:h-10 pointer-coarse:pr-12 pointer-coarse:group-data-horizontal/tabs:h-12"
      >
        <TabsTrigger value="properties" className={TRIGGER}>
          Właściwości
        </TabsTrigger>
        <TabsTrigger value="layers" className={TRIGGER}>
          Warstwy
        </TabsTrigger>
        <TabsTrigger value="combat" className={TRIGGER}>
          Walka
        </TabsTrigger>
        <TabsTrigger value="library" className={TRIGGER}>
          Biblioteka
        </TabsTrigger>
      </TabsList>
      <TabsContent value="properties" className="min-h-0 overflow-y-auto">
        <PropertiesPanel />
      </TabsContent>
      <TabsContent value="layers" className="min-h-0 overflow-y-auto">
        <LayersPanel />
      </TabsContent>
      <TabsContent value="combat" className="min-h-0 overflow-hidden">
        <EncounterPanel />
      </TabsContent>
      <TabsContent value="library" className="min-h-0 overflow-hidden">
        <ObjectLibraryPanel />
      </TabsContent>
    </Tabs>
  )
}

/** Toolbar button that opens the side panel sheet (below lg). */
export function PanelToggleButton({ className }: { className?: string }) {
  const open = useEditorStore((s) => s.panelOpen)
  const setOpen = useEditorStore((s) => s.setPanelOpen)
  return (
    <Button
      variant={open ? 'default' : 'ghost'}
      className={className}
      aria-label="Właściwości i warstwy"
      aria-expanded={open}
      title="Właściwości, warstwy, walka i biblioteka"
      onClick={() => setOpen(!open)}
    >
      <PanelRight />
    </Button>
  )
}
