import { ArrowDown, ArrowUp, Dices, Eye, EyeOff, GitBranch, Link2, MapPin, MoveRight, Pencil, Plus, Swords, Trash2, Unlink2 } from 'lucide-react'
import { buildMenu, SEPARATOR, type MenuItem } from '@/components/context-menu'
import { FLOOR_CONTENT_LABELS } from '@/model'
import type { FloorContentType, LibraryCard, Scene } from '@/model'
import { CONTENT_ICONS, PLAIN_CONTENT_TYPES } from './contentMeta'
import { DEVICE_ICONS } from '../links/deviceMeta'
import { devicesOfNode, deviceName, linkCandidates } from '../links/links'
import { branchBlockReason } from './netActions'
import { floorLabels } from './netTree'

export type NetMenuTarget =
  | { kind: 'floor'; floorId: string }
  | { kind: 'content'; floorId: string; contentId: string }

export type PlainContentType = (typeof PLAIN_CONTENT_TYPES)[number]

/** Everything a menu item can do; implemented over the stores in NetView. */
export interface NetMenuActions {
  addBelow: (floorId: string) => void
  addBranch: (floorId: string) => void
  addContent: (floorId: string, type: PlainContentType) => void
  placeCard: (floorId: string, card: LibraryCard) => void
  toggleRevealed: (floorId: string, revealed: boolean) => void
  addFloorIceToFight: (floorId: string) => void
  moveFloor: (floorId: string, direction: 'up' | 'down') => void
  askDelete: (floorId: string) => void
  rerollFloor: (floorId: string) => void
  generate: () => void
  editContent: (floorId: string, contentId: string) => void
  addContentToFight: (floorId: string, contentId: string) => void
  moveContentTo: (floorId: string, contentId: string, destFloorId: string) => void
  removeContent: (floorId: string, contentId: string) => void
  /** Links a device of the map to the control node (moves an existing link). */
  linkDevice: (deviceId: string, floorId: string, contentId: string) => void
  /** Unlinks every device from the control node. */
  unlinkAllDevices: (contentId: string) => void
  /** Switches to the map with the device selected and centred. */
  showDevice: (deviceId: string) => void
}

export interface NetMenuContext {
  scene: Scene
  /** Visible Black ICE / Demon cards of the Cyberdeck library. */
  libraryCards: readonly LibraryCard[]
  actions: NetMenuActions
}

const typeLabel = (type: FloorContentType): string => FLOOR_CONTENT_LABELS[type]

function cardSubmenu(floorId: string, type: 'blackIce' | 'demon', ctx: NetMenuContext): MenuItem {
  const cards = ctx.libraryCards.filter((c) => c.type === type)
  return {
    id: `add-${type}`,
    label: typeLabel(type),
    icon: CONTENT_ICONS[type],
    items:
      cards.length === 0
        ? [{ id: `no-${type}`, label: 'Brak kart w bibliotece', disabled: true, onSelect: () => {} }]
        : cards.map((card) => ({
            id: `add-${type}-${card.id}`,
            label: card.name,
            onSelect: () => ctx.actions.placeCard(floorId, card),
          })),
  }
}

function floorMenu(floorId: string, ctx: NetMenuContext): MenuItem[] {
  const { scene, actions } = ctx
  const floor = scene.net.floors.find((f) => f.id === floorId)
  if (!floor) return []
  const blocked = branchBlockReason(scene, floorId)
  const revealed = scene.reveal.floorIds.includes(floorId)
  const siblings = scene.net.floors.filter((f) => f.parentId === floor.parentId)
  const at = siblings.findIndex((f) => f.id === floorId)
  const hasIce = floor.contents.some((c) => c.type === 'blackIce' || c.type === 'demon')
  return buildMenu(floorId, [
    [
      () => [
        { id: 'add-below', label: 'Dodaj piętro poniżej', icon: Plus, onSelect: () => actions.addBelow(floorId) },
        {
          id: 'add-branch',
          label: blocked ? 'Dodaj odgałęzienie (niedostępne w Lobby)' : 'Dodaj odgałęzienie',
          icon: GitBranch,
          disabled: blocked !== null,
          onSelect: () => actions.addBranch(floorId),
        },
        {
          id: 'add-content',
          label: 'Dodaj zawartość',
          icon: Plus,
          items: [
            ...PLAIN_CONTENT_TYPES.map(
              (type): MenuItem => ({
                id: `add-${type}`,
                label: typeLabel(type),
                icon: CONTENT_ICONS[type],
                onSelect: () => actions.addContent(floorId, type),
              }),
            ),
            SEPARATOR,
            cardSubmenu(floorId, 'blackIce', ctx),
            cardSubmenu(floorId, 'demon', ctx),
          ],
        },
      ],
    ],
    [
      () => [
        {
          id: 'reveal',
          label: revealed ? 'Ukryj przed graczami' : 'Odsłoń graczom',
          icon: revealed ? EyeOff : Eye,
          onSelect: () => actions.toggleRevealed(floorId, !revealed),
        },
        {
          id: 'to-fight',
          label: 'Dodaj LOD-y z piętra do walki',
          icon: Swords,
          disabled: !hasIce,
          onSelect: () => actions.addFloorIceToFight(floorId),
        },
      ],
    ],
    [
      () => [
        {
          id: 'move-up',
          label: 'Przesuń w górę',
          icon: ArrowUp,
          disabled: at <= 0,
          onSelect: () => actions.moveFloor(floorId, 'up'),
        },
        {
          id: 'move-down',
          label: 'Przesuń w dół',
          icon: ArrowDown,
          disabled: at < 0 || at >= siblings.length - 1,
          onSelect: () => actions.moveFloor(floorId, 'down'),
        },
      ],
    ],
    [
      () => [
        {
          id: 'reroll-floor',
          label: 'Przelosuj zawartość piętra',
          icon: Dices,
          onSelect: () => actions.rerollFloor(floorId),
        },
        {
          id: 'generate',
          label: 'Wygeneruj architekturę…',
          icon: Dices,
          onSelect: () => actions.generate(),
        },
      ],
    ],
    [
      () => [
        {
          id: 'delete-floor',
          label: 'Usuń piętro…',
          icon: Trash2,
          destructive: true,
          onSelect: () => actions.askDelete(floorId),
        },
      ],
    ],
  ])
}

function contentMenu(floorId: string, contentId: string, ctx: NetMenuContext): MenuItem[] {
  const { scene, actions } = ctx
  const content = scene.net.floors.find((f) => f.id === floorId)?.contents.find((c) => c.id === contentId)
  if (!content) return []
  const labels = floorLabels(scene.net)
  const threat = content.type === 'blackIce' || content.type === 'demon'
  const inFight = scene.encounter.entries.some(
    (e) => e.ref.kind === 'netContent' && e.ref.floorId === floorId && e.ref.contentId === contentId,
  )
  const others = scene.net.floors.filter((f) => f.id !== floorId)
  return buildMenu(contentId, [
    [
      () => {
        const items: MenuItem[] = [
          { id: 'edit', label: 'Edytuj', icon: Pencil, onSelect: () => actions.editContent(floorId, contentId) },
        ]
        if (threat) {
          items.push({
            id: 'to-fight',
            label: inFight ? 'Już w walce' : 'Dodaj do walki',
            icon: Swords,
            disabled: inFight,
            onSelect: () => actions.addContentToFight(floorId, contentId),
          })
        }
        items.push({
          id: 'move-to',
          label: 'Przenieś na piętro',
          icon: MoveRight,
          disabled: others.length === 0,
          items: others.map((f) => ({
            id: `move-to-${f.id}`,
            label: `Piętro ${labels.get(f.id) ?? '?'}`,
            onSelect: () => actions.moveContentTo(floorId, contentId, f.id),
          })),
        })
        return items
      },
    ],
    [
      () => {
        if (content.type !== 'controlNode') return []
        const linked = devicesOfNode(scene.map, contentId)
        const candidates = linkCandidates(scene.map, scene.net, contentId)
        const items: MenuItem[] = [
          candidates.length === 0
            ? { id: 'link-device', label: 'Powiąż urządzenie', icon: Link2, disabled: true, onSelect: () => {} }
            : {
                id: 'link-device',
                label: 'Powiąż urządzenie',
                icon: Link2,
                items: candidates.map((c) => ({
                  id: `link-device-${c.id}`,
                  label: c.linkedFloorLabel ? `${c.name} (teraz: Piętro ${c.linkedFloorLabel})` : c.name,
                  icon: DEVICE_ICONS[c.kind],
                  onSelect: () => actions.linkDevice(c.id, floorId, contentId),
                })),
              },
        ]
        if (linked.length > 0) {
          items.push(
            {
              id: 'show-device',
              label: 'Pokaż na mapie',
              icon: MapPin,
              items: linked.map((d) => ({
                id: `show-device-${d.el.id}`,
                label: deviceName(d.el),
                icon: DEVICE_ICONS[d.el.kind],
                onSelect: () => actions.showDevice(d.el.id),
              })),
            },
            { id: 'unlink-all', label: 'Odłącz wszystkie urządzenia', icon: Unlink2, onSelect: () => actions.unlinkAllDevices(contentId) },
          )
        }
        return items
      },
    ],
    [
      () => [
        {
          id: 'remove',
          label: 'Usuń',
          icon: Trash2,
          destructive: true,
          onSelect: () => actions.removeContent(floorId, contentId),
        },
      ],
    ],
  ])
}

/** Context menu of a floor card or of one of its content rows. */
export function buildNetMenu(target: NetMenuTarget, ctx: NetMenuContext): MenuItem[] {
  return target.kind === 'floor'
    ? floorMenu(target.floorId, ctx)
    : contentMenu(target.floorId, target.contentId, ctx)
}
