import { PanelRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { EncounterPanel } from '../../encounter/EncounterPanel'
import { useEditorStore, type PanelTab } from '../editorStore'
import { LayersPanel } from './LayersPanel'
import { PropertiesPanel } from './PropertiesPanel'

const TRIGGER =
  'rounded-none px-2.5 font-heading text-sm tracking-wide uppercase after:bg-primary group-data-horizontal/tabs:after:bottom-0 pointer-coarse:text-base'

/** „Właściwości” | „Warstwy” | „Walka”. Shown in the right column on lg+ and inside a Sheet below. */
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
        className="w-full shrink-0 justify-start gap-0 rounded-none border-b bg-card p-0 pr-10 group-data-horizontal/tabs:h-10 pointer-coarse:pr-12 pointer-coarse:group-data-horizontal/tabs:h-12"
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
      title="Właściwości, warstwy i walka"
      onClick={() => setOpen(!open)}
    >
      <PanelRight />
    </Button>
  )
}
