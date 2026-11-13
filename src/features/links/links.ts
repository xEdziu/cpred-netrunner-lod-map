import {
  DEVICE_KIND_LABELS,
  FLOOR_CONTENT_LABELS,
  flattenElements,
  type AccessPointElement,
  type DeviceElement,
  type FlatElement,
  type NetArchitecture,
  type TokenElement,
} from '@/model'
import { layoutTree } from '../net/netTree'

/**
 * Pure rules of the map <-> NET link: a device points at a Węzeł kontrolny with `nodeRef`
 * (the single source of truth), an access point is a circle around which tokens can netrun.
 * Everything that must find devices / access points goes through the element tree walkers, so
 * grouped elements are handled with their absolute positions.
 */

type Source = Parameters<typeof flattenElements>[0]

export interface NodeRef {
  floorId: string
  contentId: string
}

export interface ControlNode extends NodeRef {
  /** Floor label as players count it: „4”, „5B”. */
  floorLabel: string
  /** DV (PT) of the node. */
  dv: number
  /** Own name of the node; empty when it has none. */
  name: string
}

/** A device with its absolute position and the layer it lives on. */
export type PlacedDevice = FlatElement & { el: DeviceElement }
export type PlacedAccessPoint = FlatElement & { el: AccessPointElement }

/** Every Węzeł kontrolny of the architecture in tree order (floors top to bottom, trunk first). */
export function controlNodes(net: NetArchitecture): ControlNode[] {
  const byId = new Map(net.floors.map((f) => [f.id, f]))
  const labels = new Map(layoutTree(net).nodes.map((n) => [n.id, n.label]))
  // floors the layout cannot reach (invalid data) still show up, after the tree
  const order = [...labels.keys(), ...net.floors.filter((f) => !labels.has(f.id)).map((f) => f.id)]
  const out: ControlNode[] = []
  for (const floorId of order) {
    const floor = byId.get(floorId)
    if (!floor) continue
    for (const content of floor.contents) {
      if (content.type !== 'controlNode') continue
      out.push({
        floorId,
        contentId: content.id,
        floorLabel: labels.get(floorId) ?? '?',
        dv: content.dv,
        name: content.name.trim(),
      })
    }
  }
  return out
}

/** „Piętro 4 · Węzeł kontrolny PT 8” (+ „ – name”). */
export function controlNodeLabel(node: ControlNode): string {
  const base = `Piętro ${node.floorLabel} · ${FLOOR_CONTENT_LABELS.controlNode} PT ${node.dv}`
  return node.name ? `${base} – ${node.name}` : base
}

/** Label of the node `ref` points at; null when it is null or dangling. */
export function nodeLabel(net: NetArchitecture, ref: NodeRef | null): string | null {
  if (!ref) return null
  const node = controlNodes(net).find((n) => n.contentId === ref.contentId && n.floorId === ref.floorId)
  return node ? controlNodeLabel(node) : null
}

/** Every device of the map (groups included) in z-order. */
export function allDevices(source: Source): PlacedDevice[] {
  return flattenElements(source).filter((x): x is PlacedDevice => x.el.type === 'device')
}

export function allAccessPoints(source: Source): PlacedAccessPoint[] {
  return flattenElements(source).filter((x): x is PlacedAccessPoint => x.el.type === 'accessPoint')
}

/** Devices linked to the control node (content id), with their absolute positions. */
export function devicesOfNode(source: Source, contentId: string): PlacedDevice[] {
  return allDevices(source).filter((d) => d.el.nodeRef?.contentId === contentId)
}

/** Number of linked devices per control node content id. */
export function linkCounts(source: Source): Map<string, number> {
  const counts = new Map<string, number>()
  for (const { el } of allDevices(source)) {
    if (el.nodeRef) counts.set(el.nodeRef.contentId, (counts.get(el.nodeRef.contentId) ?? 0) + 1)
  }
  return counts
}

/** Name of a device in lists: its label, else its kind („Kamera”). */
export function deviceName(el: DeviceElement): string {
  return el.label.trim() || DEVICE_KIND_LABELS[el.kind]
}

export interface TokenInRange {
  el: TokenElement
  distanceM: number
}

/**
 * Tokens (on visible layers) whose centre lies within the access point's range, nearest first.
 * The range is a plain circle: no line of sight. `source` may be the live map of a drag.
 */
export function tokensInRange(source: Source, accessPointId: string): TokenInRange[] {
  const flat = flattenElements(source)
  const ap = flat.find((x) => x.el.id === accessPointId)
  if (!ap || ap.el.type !== 'accessPoint') return []
  return tokensWithin(flat, ap.abs, ap.el.rangeM)
}

function tokensWithin(flat: readonly FlatElement[], centre: { x: number; y: number }, rangeM: number): TokenInRange[] {
  const out: TokenInRange[] = []
  for (const { el, layer, abs } of flat) {
    if (el.type !== 'token' || !layer.visible) continue
    const distanceM = Math.hypot(abs.x - centre.x, abs.y - centre.y)
    if (distanceM <= rangeM) out.push({ el, distanceM })
  }
  return out.sort((a, b) => a.distanceM - b.distanceM)
}

export interface OccupiedAccessPoint {
  ap: PlacedAccessPoint
  tokens: TokenInRange[]
}

/** Access points (visible layers) with at least one token in range, in one pass. */
export function occupiedAccessPoints(source: Source): OccupiedAccessPoint[] {
  const flat = flattenElements(source)
  const out: OccupiedAccessPoint[] = []
  for (const x of flat) {
    if (x.el.type !== 'accessPoint' || !x.layer.visible) continue
    const tokens = tokensWithin(flat, x.abs, x.el.rangeM)
    if (tokens.length > 0) out.push({ ap: x as PlacedAccessPoint, tokens })
  }
  return out
}

/** Label of a token in lists („Token” when it has none). */
export const tokenName = (el: TokenElement): string => el.label.trim() || 'Token'

export interface LinkCandidate {
  id: string
  kind: DeviceElement['kind']
  /** Label of the device in lists. */
  name: string
  /** Floor label („2”) of the node it is linked to right now (choosing it moves the link); null when unlinked. */
  linkedFloorLabel: string | null
}

/** Devices that can be linked to the node: the unlinked ones and those linked to another node. */
export function linkCandidates(source: Source, net: NetArchitecture, contentId: string): LinkCandidate[] {
  const labels = new Map(layoutTree(net).nodes.map((n) => [n.id, n.label]))
  return allDevices(source)
    .filter((d) => d.el.nodeRef?.contentId !== contentId)
    .map((d) => ({
      id: d.el.id,
      kind: d.el.kind,
      name: deviceName(d.el),
      linkedFloorLabel: d.el.nodeRef ? (labels.get(d.el.nodeRef.floorId) ?? '?') : null,
    }))
}
