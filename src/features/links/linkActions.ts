import { walkElements } from '@/model'
import type { Project, Scene } from '@/model'
import { edit } from '../map/mapActions'
import type { NodeRef } from './links'

/**
 * Store edits of the device <-> control node links of the active scene. Like mapActions: every
 * function is ONE `updateProject` (one undo step), does nothing when nothing would change, and
 * keeps the project valid (a link always points at an existing Węzeł kontrolny).
 */

function activeScene(project: Project): Scene | undefined {
  return project.scenes.find((s) => s.id === project.activeSceneId)
}

/** The reference only when the floor holds a control node with that content id. */
function validRef(scene: Scene, ref: NodeRef): NodeRef | null {
  const content = scene.net.floors.find((f) => f.id === ref.floorId)?.contents.find((c) => c.id === ref.contentId)
  return content?.type === 'controlNode' ? { floorId: ref.floorId, contentId: ref.contentId } : null
}

/**
 * Links the devices to the node (`null` = unlink). Elements that are not devices, devices that
 * already have exactly this link and refs to something that is not a control node are skipped.
 * Returns whether anything changed.
 */
export function linkDevices(deviceIds: readonly string[], ref: NodeRef | null): boolean {
  const wanted = new Set(deviceIds)
  if (wanted.size === 0) return false
  return edit((draft) => {
    const scene = activeScene(draft)
    if (!scene) return
    const next = ref ? validRef(scene, ref) : null
    if (ref && !next) return
    for (const layer of scene.map.layers) {
      walkElements(layer.elements, (el) => {
        if (el.type !== 'device' || !wanted.has(el.id)) return
        const cur = el.nodeRef
        if (!next) {
          if (cur) el.nodeRef = null
        } else if (!cur || cur.floorId !== next.floorId || cur.contentId !== next.contentId) {
          el.nodeRef = { ...next }
        }
      })
    }
  }, undefined).changed
}

/** One device: link it to the node or (with `null`) unlink it. */
export function linkDevice(deviceId: string, ref: NodeRef | null): boolean {
  return linkDevices([deviceId], ref)
}

/** Unlinks every device of the scene from the control node (content id). */
export function unlinkAllFromNode(contentId: string): boolean {
  return edit((draft) => {
    const scene = activeScene(draft)
    if (!scene) return
    for (const layer of scene.map.layers) {
      walkElements(layer.elements, (el) => {
        if (el.type === 'device' && el.nodeRef?.contentId === contentId) el.nodeRef = null
      })
    }
  }, undefined).changed
}
