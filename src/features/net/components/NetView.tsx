import { useEffect, useMemo } from 'react'
import { toast } from 'sonner'
import type { MenuItem } from '@/components/context-menu'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import type { LibraryCard } from '@/model'
import { useCyberdeckStore } from '@/store/cyberdeckStore'
import { useProjectStore } from '@/store/projectStore'
import { compareCards } from '../../cyberdeck/cardLogic'
import { addNetContentToEncounter } from '../../encounter/encounterActions'
import { linkDevice, unlinkAllFromNode } from '../../links/linkActions'
import { showDeviceOnMap } from '../../links/linkNav'
import { allDevices } from '../../links/links'
import {
  addBranch,
  addContent,
  addFloorBelow,
  addFloorIceToEncounter,
  addRootFloor,
  iceRez,
  moveContent,
  moveFloor,
  placeLibraryCard,
  removeContent,
  rerollFloor,
  toggleFloorRevealed,
} from '../netActions'
import { useNetEditorStore } from '../netEditorStore'
import { netHints } from '../netHints'
import { buildNetMenu, type NetMenuActions, type NetMenuTarget } from '../netMenu'
import { GenerateDialog } from './GenerateDialog'
import { CardLightbox, DeleteFloorDialog } from './NetDialogs'
import { NetCanvas } from './NetCanvas'
import { NetSidePanel } from './NetSidePanel'
import { NetToolbar } from './NetToolbar'

/** „Sieć” tab: the NET architecture tree with its toolbar and side panel. */
export function NetView() {
  const project = useProjectStore((s) => s.project)
  const scene = project?.scenes.find((s) => s.id === project.activeSceneId)
  const isLg = useMediaQuery('(min-width: 1024px)')
  const isMd = useMediaQuery('(min-width: 768px)')
  const library = useCyberdeckStore((s) => s.cards)
  const panelOpen = useNetEditorStore((s) => s.panelOpen)
  const setPanelOpen = useNetEditorStore((s) => s.setPanelOpen)
  const selectedFloorId = useNetEditorStore((s) => s.selectedFloorId)
  const selectedContentId = useNetEditorStore((s) => s.selectedContentId)

  useEffect(() => {
    void useCyberdeckStore.getState().load()
  }, [])

  // a different project or scene: start with a clean selection
  const sceneKey = project && scene ? `${project.id}/${scene.id}` : null
  useEffect(() => {
    if (sceneKey) useNetEditorStore.getState().bindScene(sceneKey)
  }, [sceneKey])

  // selection that vanished (undo, delete) is dropped
  const floors = scene?.net.floors
  useEffect(() => {
    if (!floors) return
    const store = useNetEditorStore.getState()
    const floor = store.selectedFloorId ? floors.find((f) => f.id === store.selectedFloorId) : undefined
    if (store.selectedFloorId && !floor) store.selectFloor(null)
    else if (floor && store.selectedContentId && !floor.contents.some((c) => c.id === store.selectedContentId)) {
      store.selectFloor(floor.id, null)
    }
  }, [floors])

  const hints = useMemo(() => {
    if (!scene || !project) return []
    // the „bez urządzeń” hint only makes sense once the GM uses devices on the map at all
    const devices = allDevices(scene.map)
    const linked = devices.length > 0 ? new Set(devices.flatMap((d) => (d.el.nodeRef ? [d.el.nodeRef.contentId] : []))) : undefined
    return netHints(scene.net, project.cards, linked)
  }, [scene, project])
  const libraryCards = useMemo(
    () => library.filter((c) => !c.hidden && (c.type === 'blackIce' || c.type === 'demon')).sort(compareCards),
    [library],
  )

  if (!project || !scene) return null

  const focusPanel = () => {
    const store = useNetEditorStore.getState()
    store.setPanelTab('floor')
    if (!isLg) store.setPanelOpen(true)
    window.setTimeout(() => {
      document
        .querySelector<HTMLElement>('[data-net-panel] input, [data-net-panel] textarea, [data-net-panel] select, [data-net-panel] button')
        ?.focus()
    }, 80)
  }

  const place = (floorId: string, card: LibraryCard) => {
    const result = placeLibraryCard(floorId, card)
    if (result.ok) {
      useNetEditorStore.getState().selectFloor(floorId, result.contentId)
      toast.success(`Dodano na piętro: ${card.name}`)
    } else {
      toast.error(result.reason)
    }
  }

  const actions: NetMenuActions = {
    addBelow: (floorId) => {
      const id = addFloorBelow(floorId)
      if (id) useNetEditorStore.getState().selectFloor(id)
    },
    addBranch: (floorId) => {
      const id = addBranch(floorId)
      if (id) useNetEditorStore.getState().selectFloor(id)
    },
    addContent: (floorId, type) => {
      const id = addContent(floorId, type)
      if (id) useNetEditorStore.getState().selectFloor(floorId, id)
    },
    placeCard: place,
    toggleRevealed: (floorId, revealed) => void toggleFloorRevealed(floorId, revealed),
    addFloorIceToFight: (floorId) => {
      const added = addFloorIceToEncounter(floorId)
      if (added > 0) toast.success(`Dodano do walki: ${added}`)
      else toast.info('Wszystkie LOD-y z tego piętra już są w walce.')
    },
    moveFloor: (floorId, direction) => void moveFloor(floorId, direction),
    askDelete: (floorId) => useNetEditorStore.getState().setDeleteFloorId(floorId),
    rerollFloor: (floorId) => {
      const rolled = rerollFloor(floorId)
      if (rolled) toast.success(`Przelosowano piętro ${rolled.label}`, { description: rolled.log })
    },
    generate: () => useNetEditorStore.getState().setGenerateOpen(true),
    editContent: (floorId, contentId) => {
      const store = useNetEditorStore.getState()
      store.selectFloor(floorId, contentId)
      store.setPanelTab('floor')
      if (!isLg) store.setPanelOpen(true)
    },
    addContentToFight: (floorId, contentId) => {
      const content = scene.net.floors.find((f) => f.id === floorId)?.contents.find((c) => c.id === contentId)
      if (!content || (content.type !== 'blackIce' && content.type !== 'demon')) return
      const card = project.cards.find((c) => c.id === content.cardId)
      if (addNetContentToEncounter(floorId, contentId, iceRez(card))) toast.success('Dodano do walki')
    },
    moveContentTo: (floorId, contentId, destFloorId) => void moveContent(floorId, contentId, { floorId: destFloorId }),
    removeContent: (floorId, contentId) => void removeContent(floorId, contentId),
    linkDevice: (deviceId, floorId, contentId) => void linkDevice(deviceId, { floorId, contentId }),
    unlinkAllDevices: (contentId) => void unlinkAllFromNode(contentId),
    showDevice: (deviceId) => void showDeviceOnMap(deviceId),
  }

  const buildMenu = (target: NetMenuTarget): MenuItem[] => buildNetMenu(target, { scene, libraryCards, actions })

  const onSelect = (floorId: string | null, contentId: string | null = null) =>
    useNetEditorStore.getState().selectFloor(floorId, contentId)

  const onPlaceCard = (card: LibraryCard) => {
    if (selectedFloorId) place(selectedFloorId, card)
  }

  const onDropCard = (floorId: string, libraryCardId: string) => {
    const card = useCyberdeckStore.getState().cards.find((c) => c.id === libraryCardId)
    if (card) place(floorId, card)
  }

  const panel = <NetSidePanel project={project} scene={scene} hints={hints} onPlaceCard={onPlaceCard} />

  return (
    <div className="flex h-full min-h-0 flex-col md:flex-row" data-testid="net-view">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <NetToolbar net={scene.net} cards={project.cards} showPanelToggle={!isLg} />
        <NetCanvas
          scene={scene}
          cards={project.cards}
          hints={hints}
          selectedFloorId={selectedFloorId}
          selectedContentId={selectedContentId}
          onSelect={onSelect}
          onAddRoot={() => {
            const id = addRootFloor()
            if (id) onSelect(id)
          }}
          onDropCard={onDropCard}
          onDeleteRequest={(floorId) => useNetEditorStore.getState().setDeleteFloorId(floorId)}
          onGenerate={() => useNetEditorStore.getState().setGenerateOpen(true)}
          onFocusPanel={focusPanel}
          buildMenu={buildMenu}
        />
      </div>
      {isLg ? (
        <aside aria-label="Panel Sieci" className="w-80 shrink-0 border-l bg-card">
          {panel}
        </aside>
      ) : (
        <Sheet open={panelOpen} onOpenChange={setPanelOpen}>
          <SheetContent
            side={isMd ? 'right' : 'bottom'}
            className="gap-0 p-0 data-[side=bottom]:h-[60dvh] data-[side=right]:w-80"
          >
            <SheetHeader className="sr-only">
              <SheetTitle>Panel Sieci</SheetTitle>
              <SheetDescription>Piętro, karty, walka i uwagi do architektury</SheetDescription>
            </SheetHeader>
            {panel}
          </SheetContent>
        </Sheet>
      )}
      <DeleteFloorDialog scene={scene} />
      <GenerateDialog scene={scene} />
      <CardLightbox />
    </div>
  )
}
