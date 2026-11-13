import { lazy, Suspense } from 'react'
import { AppBanners } from '@/components/app/AppBanners'
import { AppHeader } from '@/components/app/AppHeader'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useUndoRedoShortcuts } from '@/hooks/useUndoRedoShortcuts'
import { HelpDialog } from '@/features/help/HelpDialog'
import { useGmHost } from '@/features/presentation/useGmHost'
import { useProjectStore } from '@/store/projectStore'
import { useViewStore, type AppView } from '@/store/viewStore'

// Konva is heavy: keep the map editor in its own chunk.
const MapView = lazy(() =>
  import('@/features/map/components/MapView').then((m) => ({ default: m.MapView })),
)

const NetView = lazy(() =>
  import('@/features/net/components/NetView').then((m) => ({ default: m.NetView })),
)

const CyberdeckView = lazy(() =>
  import('@/features/cyberdeck/components/CyberdeckView').then((m) => ({ default: m.CyberdeckView })),
)

const triggerClass =
  'h-full flex-none rounded-none px-5 font-heading text-base tracking-wide uppercase after:bg-primary group-data-horizontal/tabs:after:bottom-0'

export default function App() {
  useUndoRedoShortcuts()
  useGmHost()
  const loading = useProjectStore((s) => s.status === 'loading')
  const view = useViewStore((s) => s.view)
  const setView = useViewStore((s) => s.setView)
  return (
    <TooltipProvider>
      <div className="flex h-dvh flex-col overflow-hidden">
        <AppHeader />
        <AppBanners />
        {loading ? (
          <div className="flex min-h-0 flex-1 items-center justify-center p-6 text-center font-heading text-xl tracking-wide uppercase" role="status">
            Wczytywanie projektu…
          </div>
        ) : (
        <Tabs value={view} onValueChange={(v) => setView(v as AppView)} className="min-h-0 flex-1 gap-0">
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
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center p-6 text-center font-heading text-xl tracking-wide uppercase" role="status">
                  Wczytywanie mapy…
                </div>
              }
            >
              <MapView />
            </Suspense>
          </TabsContent>
          <TabsContent value="siec" className="min-h-0">
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center p-6 text-center font-heading text-xl tracking-wide uppercase" role="status">
                  Wczytywanie sieci…
                </div>
              }
            >
              <NetView />
            </Suspense>
          </TabsContent>
          <TabsContent value="cyberdeck" className="min-h-0">
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center p-6 text-center font-heading text-xl tracking-wide uppercase" role="status">
                  Wczytywanie kart…
                </div>
              }
            >
              <CyberdeckView />
            </Suspense>
          </TabsContent>
        </Tabs>
        )}
      </div>
      <HelpDialog />
      <Toaster position="bottom-center" />
    </TooltipProvider>
  )
}
