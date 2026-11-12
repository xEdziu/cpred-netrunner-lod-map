import { AppHeader } from '@/components/app/AppHeader'
import { ViewPlaceholder } from '@/components/app/ViewPlaceholder'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { TooltipProvider } from '@/components/ui/tooltip'

const triggerClass =
  'h-full flex-none rounded-none px-5 font-heading text-base tracking-wide uppercase after:bg-primary group-data-horizontal/tabs:after:bottom-0'

export default function App() {
  return (
    <TooltipProvider>
      <div className="flex h-dvh flex-col overflow-hidden">
        <AppHeader />
        <Tabs defaultValue="mapa" className="min-h-0 flex-1 gap-0">
          <TabsList
            variant="line"
            className="w-full justify-start gap-0 rounded-none border-b bg-card p-0 group-data-horizontal/tabs:h-11"
          >
            <TabsTrigger value="mapa" className={triggerClass}>
              Mapa
            </TabsTrigger>
            <TabsTrigger value="siec" className={triggerClass}>
              Sieć
            </TabsTrigger>
            <TabsTrigger value="cyberdeck" className={triggerClass}>
              Cyberdeck
            </TabsTrigger>
          </TabsList>
          <TabsContent value="mapa" className="min-h-0">
            <ViewPlaceholder
              title="Mapa"
              description="Edytor mapy taktycznej pojawi się tutaj."
            />
          </TabsContent>
          <TabsContent value="siec" className="min-h-0">
            <ViewPlaceholder
              net
              title="Sieć"
              description="Edytor Architektury Sieciowej pojawi się tutaj."
            />
          </TabsContent>
          <TabsContent value="cyberdeck" className="min-h-0">
            <ViewPlaceholder
              title="Cyberdeck"
              description="Biblioteka kart pojawi się tutaj."
            />
          </TabsContent>
        </Tabs>
      </div>
    </TooltipProvider>
  )
}
