import { Cpu, Eye, FileText, Ghost, KeyRound, Skull, StickyNote } from 'lucide'
import { FLOOR_CONTENT_LABELS, type Card, type Floor, type FloorContent, type FloorContentType, type NetArchitecture, type Scene } from '@/model'
import { contentSummary, isThreat } from '@/features/net/contentMeta'
import { buildTree, bottomFloorId, isLobbyFloor } from '@/features/net/netTree'
import { connectorPath, placeTree, type PlacedFloor, type PlacedTree } from '@/features/net/components/treeMetrics'
import type { IconNode } from '@/features/map/tokenIcons'
import { BASELINE_FROM_MIDDLE_EM, type FontData } from './constants'
import { glyphSvg } from './glyph'
import { netPalette, resolveBackground, type BackgroundSetting, type NetPalette } from './palette'
import { svgDocument } from './mapToSvg'
import { attrs, esc, strokeAttrs, truncate } from './xml'

/** Glyph per kind of floor content (the lucide icons of the FloorCard). */
const CONTENT_GLYPHS: Record<FloorContentType, IconNode> = {
  password: KeyRound as IconNode,
  file: FileText as IconNode,
  controlNode: Cpu as IconNode,
  blackIce: Skull as IconNode,
  demon: Ghost as IconNode,
  note: StickyNote as IconNode,
}

/** Content the players may see on a revealed floor (Black ICE, Demons and notes are GM-only). */
const PLAYER_CONTENT: readonly FloorContentType[] = ['password', 'file', 'controlNode']

export interface NetSvgOptions {
  /** Only revealed floors, without Black ICE / Demons / notes and without PT values. */
  playerSafe: boolean
  /** Floors the players have not seen: a „???” card (default) or nothing at all. */
  unrevealed?: 'placeholder' | 'omit'
  background: BackgroundSetting
  /** Output px per drawing px. */
  scale: number
  embedFont?: FontData | null
}

type NetScene = Pick<Scene, 'map' | 'net' | 'reveal'>

const FONT_PX = 14
const TAG_PX = 10
const PAD_X = 8
const ICON_PX = 16

/** Content line of a player-safe card: the item's own name, no PT. */
function playerLabel(content: FloorContent): string {
  switch (content.type) {
    case 'file':
    case 'controlNode':
      return content.name.trim() || FLOOR_CONTENT_LABELS[content.type]
    default:
      return FLOOR_CONTENT_LABELS[content.type]
  }
}

interface NetPlan {
  placed: PlacedTree
  /** Floors of the (masked) architecture, by id. */
  floors: Map<string, Floor>
  placeholders: ReadonlySet<string>
  revealed: ReadonlySet<string>
}

/** Layout of the drawn floors: in a player-safe export the hidden ones are masked or dropped before layout. */
export function planNet(scene: NetScene, options: Pick<NetSvgOptions, 'playerSafe' | 'unrevealed'>): NetPlan {
  const revealed = new Set(scene.reveal.floorIds)
  const placeholders = new Set<string>()
  let net: NetArchitecture = scene.net
  if (options.playerSafe) {
    const omit = options.unrevealed === 'omit'
    const floors: Floor[] = []
    for (const f of scene.net.floors) {
      if (revealed.has(f.id)) {
        floors.push({ ...f, contents: f.contents.filter((c) => PLAYER_CONTENT.includes(c.type)) })
      } else if (!omit) {
        placeholders.add(f.id)
        floors.push({ ...f, contents: [] })
      }
    }
    // a floor whose parent was dropped becomes a root of its own would break the layout: keep only reachable ones
    const kept = new Set(floors.map((f) => f.id))
    net = { ...scene.net, floors: floors.filter((f) => f.parentId === null || kept.has(f.parentId)) }
  }
  return { placed: placeTree(net), floors: new Map(net.floors.map((f) => [f.id, f])), placeholders, revealed }
}

/** Pixel size of the architecture drawing (before the output scale). */
export function netSize(scene: NetScene, options: Pick<NetSvgOptions, 'playerSafe' | 'unrevealed'>): { width: number; height: number } {
  const { placed } = planNet(scene, options)
  return { width: Math.max(placed.width, 1), height: Math.max(placed.height, 1) }
}

function rowText(x: number, cy: number, text: string, color: string, extra: Record<string, string | number | undefined> = {}): string {
  const top = cy - FONT_PX / 2
  const y = top + FONT_PX / 2 + BASELINE_FROM_MIDDLE_EM * FONT_PX
  return `<text${attrs({ x, y, 'font-size': FONT_PX, fill: color, ...extra })}>${esc(text)}</text>`
}

function floorCard(
  p: PlacedFloor,
  floor: Floor,
  plan: NetPlan,
  cards: readonly Card[],
  pal: NetPalette,
  options: NetSvgOptions,
  flags: { lobby: boolean; bottom: boolean },
): string {
  const placeholder = plan.placeholders.has(floor.id)
  let s = `<rect${attrs({ x: p.x + 0.5, y: p.y + 0.5, width: p.width - 1, height: p.height - 1, fill: pal.card })}${strokeAttrs(pal.border, 1, { round: false })}/>`
  s += `<rect${attrs({ x: p.x + 1, y: p.y + 1, width: p.width - 2, height: p.header - 1, fill: pal.secondary })} stroke="none"/>`
  const title = `PIĘTRO ${placeholder ? '???' : p.label}`
  const hy = p.y + p.header / 2
  s += rowText(p.x + PAD_X, hy, title, pal.foreground, { 'font-weight': 700 })
  let tx = p.x + PAD_X + title.length * FONT_PX * 0.62 + 8
  const tag = (text: string, filled: boolean): string => {
    const w = text.length * TAG_PX * 0.62 + 8
    const box = `<rect${attrs({ x: tx, y: hy - 8, width: w, height: 16, fill: filled ? pal.foreground : 'none' })}${filled ? ' stroke="none"' : strokeAttrs(pal.foreground, 1, { round: false })}/>`
    const label = `<text${attrs({ x: tx + w / 2, y: hy + TAG_PX / 2 - 1, 'font-size': TAG_PX, 'font-weight': 700, 'text-anchor': 'middle', fill: filled ? pal.background : pal.foreground })}>${esc(text)}</text>`
    tx += w + 4
    return box + label
  }
  if (!placeholder && flags.lobby) s += tag('LOBBY', false)
  if (!placeholder && flags.bottom) s += tag('DNO', true)
  if (!placeholder && plan.revealed.has(floor.id) && !options.playerSafe) {
    s += glyphSvg(Eye as IconNode, p.x + p.width - PAD_X - ICON_PX, hy - ICON_PX / 2, ICON_PX, pal.foreground)
  }

  const maxChars = Math.floor((p.width - PAD_X * 3 - ICON_PX) / (FONT_PX * 0.5))
  let y = p.y + p.header
  if (placeholder) {
    s += rowText(p.x + PAD_X, y + p.row / 2, '???', pal.muted)
    return s
  }
  if (floor.contents.length === 0) {
    s += rowText(p.x + PAD_X, y + p.row / 2, 'Puste piętro', pal.muted, { 'font-style': 'italic' })
  }
  for (const content of floor.contents) {
    const threat = isThreat(content.type)
    if (threat) {
      s += `<rect${attrs({ x: p.x + 1, y, width: p.width - 2, height: p.row, fill: pal.ice })} stroke="none"/>`
    }
    const color = threat ? pal.iceForeground : pal.foreground
    const text = options.playerSafe ? playerLabel(content) : contentSummary(content, cards)
    s += glyphSvg(CONTENT_GLYPHS[content.type], p.x + PAD_X, y + (p.row - ICON_PX) / 2, ICON_PX, color)
    s += rowText(p.x + PAD_X * 2 + ICON_PX, y + p.row / 2, truncate(text, maxChars), color)
    y += p.row
  }
  return s
}

/** The NET architecture tree (floor cards + connectors, as in the NET view) as a standalone SVG string. */
export function netToSvg(scene: NetScene, cards: readonly Card[], options: NetSvgOptions): string {
  const plan = planNet(scene, options)
  const bg = resolveBackground(options.background, scene)
  const pal = netPalette(bg.base)
  const { placed } = plan
  const tree = buildTree(scene.net)
  const bottomId = bottomFloorId(tree)
  const byId = new Map(placed.floors.map((f) => [f.id, f]))
  const size = netSize(scene, options)

  let inner = ''
  for (const child of placed.floors) {
    const parent = child.parentId ? byId.get(child.parentId) : undefined
    if (parent) inner += `<path d="${connectorPath(parent, child)}" fill="none"${strokeAttrs(pal.net, 2, { round: false })}/>`
  }
  for (const p of placed.floors) {
    const floor = plan.floors.get(p.id)
    if (!floor) continue
    inner += floorCard(p, floor, plan, cards, pal, options, {
      lobby: isLobbyFloor(tree, p.id),
      bottom: p.id === bottomId,
    })
  }
  return svgDocument({ minX: 0, minY: 0, maxX: size.width, maxY: size.height }, options.scale, inner, {
    embedFont: options.embedFont,
    background: bg.fill,
  })
}
