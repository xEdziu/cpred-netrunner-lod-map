import { findElementPath } from '@/model'
import type { Project } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { useViewStore } from '@/store/viewStore'
import { useEditorStore } from '../map/editorStore'
import { useNetEditorStore } from '../net/netEditorStore'

/** Jumps between the Mapa and Sieć tabs (selection + focus travel with the GM). Ephemeral state only. */

const activeScene = (project: Project | null) => project?.scenes.find((s) => s.id === project.activeSceneId)

/** Sieć tab with the floor and the control node selected (panel open below lg). */
export function showNodeInNet(floorId: string, contentId: string): void {
  const project = useProjectStore.getState().project
  const scene = activeScene(project)
  if (!project || !scene) return
  const net = useNetEditorStore.getState()
  // the net view binds the scene on mount and would drop a selection made before: bind first
  net.bindScene(`${project.id}/${scene.id}`)
  net.selectFloor(floorId, contentId)
  net.setPanelTab('floor')
  if (typeof window !== 'undefined' && !window.matchMedia?.('(min-width: 1024px)').matches) net.setPanelOpen(true)
  useViewStore.getState().setView('siec')
}

/**
 * Mapa tab with the device selected (inside its group), the view centred on it and the devices of
 * its control node highlighted. Returns false when the device does not exist.
 */
export function showDeviceOnMap(deviceId: string): boolean {
  const project = useProjectStore.getState().project
  const scene = activeScene(project)
  const found = scene ? findElementPath(scene.map, deviceId) : undefined
  if (!found || found.el.type !== 'device') return false
  const editor = useEditorStore.getState()
  // order matters: entering a scope clears the selection, a selection clears the focus
  editor.setGroupScope(found.path)
  editor.setSelectedIds([deviceId])
  editor.setFocusedNodeId(found.el.nodeRef?.contentId ?? null)
  editor.requestFocus({ x: found.abs.x, y: found.abs.y })
  useViewStore.getState().setView('mapa')
  return true
}

/**
 * Selecting a control node in the Sieć tab: when the GM comes to the map, its devices are
 * highlighted. Called when the map canvas mounts; touches neither the selection nor the view.
 */
export function focusNetSelectionOnMap(): void {
  const project = useProjectStore.getState().project
  const scene = activeScene(project)
  const net = useNetEditorStore.getState()
  if (!project || !scene || net.sceneKey !== `${project.id}/${scene.id}`) return
  const { selectedFloorId, selectedContentId } = net
  const content = scene.net.floors.find((f) => f.id === selectedFloorId)?.contents.find((c) => c.id === selectedContentId)
  const editor = useEditorStore.getState()
  if (content?.type === 'controlNode' && editor.focusedNodeId === null) editor.setFocusedNodeId(content.id)
}
