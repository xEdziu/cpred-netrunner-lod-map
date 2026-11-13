import { z } from 'zod'
import {
  IDENTITY_TRANSFORM,
  assetSchema,
  cardStatsSchema,
  hexColorSchema,
  idSchema,
  intSchema,
  mapElementSchema,
  toAbsolute,
  tokenArchetypeSchema,
  archetypeOverrideSchema,
  pointsSchema,
  walkElements,
} from '@/model'
import type {
  ArchetypeOverride,
  Card,
  CompoundElement,
  GroupElement,
  LeafElement,
  MapElement,
  Project,
  Scene,
  TokenArchetype,
  TokenElement,
  Transform,
} from '@/model'
import { elementBBox } from '../map/geometry'
import {
  NO_CONE_RANGE_M,
  cachedSightRegions,
  sceneSight,
  tokenObserver,
} from '../map/sight'
import { buildRows, netContentLabel } from '../encounter/encounter'
import { buildTree, floorLabels } from '../net/netTree'
import { boxVisible, makeRegion, pointsToRing, type VisibleRegion } from './fogGeometry'

/**
 * The heart of the presentation: the ONE pure function that turns the project into what the
 * players may see. Everything the GM keeps secret is removed here, before anything is sent, so the
 * player's device never holds it (devtools included). The GM preview calls the same function.
 */

export const PLAYER_STATE_VERSION = 1

/** Placeholder label of a floor the players do not know yet (it only keeps the tree readable). */
export const HIDDEN_FLOOR_LABEL = '???'

/** HP of a token whose HP the players must not see (also hides the max). */
const MASKED_HP = { current: 1, max: 1 } as const

// ------------------------------------------------------------------ schema

const ringSchema = pointsSchema(6)

export const playerFogSchema = z.strictObject({
  /** Visible areas (line of sight + revealed regions), flat rings in world metres. */
  adds: z.array(ringSchema),
  /** Areas hidden by the GM: dark again even inside `adds`. */
  hides: z.array(ringSchema),
})

export const playerMapSchema = z.strictObject({
  grid: z.strictObject({ metersPerCell: z.number().positive(), visible: z.boolean() }),
  background: hexColorSchema,
  /** Visible layers flattened bottom to top. */
  elements: z.array(mapElementSchema),
})

const contentBase = { id: idSchema }
export const playerContentSchema = z.discriminatedUnion('type', [
  z.strictObject({ ...contentBase, type: z.literal('password'), dv: intSchema }),
  z.strictObject({ ...contentBase, type: z.literal('file'), dv: intSchema, name: z.string() }),
  z.strictObject({ ...contentBase, type: z.literal('controlNode'), dv: intSchema, name: z.string() }),
  z.strictObject({
    ...contentBase,
    type: z.enum(['blackIce', 'demon']),
    name: z.string(),
    stats: cardStatsSchema,
  }),
])

export const playerFloorSchema = z.strictObject({
  id: idSchema,
  parentId: idSchema.nullable(),
  label: z.string(),
  /** Placeholder: not revealed, only an ancestor of a revealed floor. */
  hidden: z.boolean(),
  contents: z.array(playerContentSchema),
})

export const playerEntrySchema = z.strictObject({
  id: idSchema,
  kind: z.enum(['token', 'netContent']),
  label: z.string(),
  side: z.enum(['player', 'enemy', 'neutral', 'ice']),
  initiative: intSchema,
  tokenId: idSchema.optional(),
  /** Token HP (only when the players may see it) or the REZ of a revealed ICE. */
  hp: z.strictObject({ current: intSchema, max: intSchema }).optional(),
})

export const playerStateSchema = z.strictObject({
  v: z.literal(PLAYER_STATE_VERSION),
  sceneId: idSchema,
  sceneName: z.string(),
  map: playerMapSchema,
  assets: z.record(idSchema, assetSchema),
  customArchetypes: z.array(tokenArchetypeSchema),
  archetypeOverrides: z.record(idSchema, archetypeOverrideSchema),
  /** null = fog of war off. */
  fog: playerFogSchema.nullable(),
  net: z.strictObject({ floors: z.array(playerFloorSchema) }),
  encounter: z.strictObject({
    round: intSchema,
    activeEntryId: idSchema.nullable(),
    entries: z.array(playerEntrySchema),
  }),
})

export type PlayerFog = z.infer<typeof playerFogSchema>
export type PlayerContent = z.infer<typeof playerContentSchema>
export type PlayerFloor = z.infer<typeof playerFloorSchema>
export type PlayerEntry = z.infer<typeof playerEntrySchema>
export type PlayerState = z.infer<typeof playerStateSchema>

export interface PlayerStateOptions {
  /** Only this token's sight counts (the GM's per-player preview). */
  viewerTokenId?: string | null
}

// ------------------------------------------------------------------ visibility

/** Rings the players see: line of sight of the counted tokens plus the revealed areas. */
function sightRings(scene: Scene, viewerTokenId: string | null): number[][] {
  const fog = scene.reveal.fog
  const adds: number[][] = fog.reveals.map((r) => [...r.points])
  if (!fog.lineOfSight) return adds
  const sight = sceneSight(scene.map)
  for (const token of sight.tokens) {
    if (viewerTokenId !== null) {
      if (token.id !== viewerTokenId) continue
    } else {
      if (token.side !== 'player') continue
      if (fog.sightTokenIds !== null && !fog.sightTokenIds.includes(token.id)) continue
    }
    const observer = tokenObserver(token, NO_CONE_RANGE_M)
    if (!observer) continue
    const { outer } = cachedSightRegions(observer, sight.segments, sight.key)
    if (outer.length >= 3) adds.push(pointsToRing(outer))
  }
  return adds
}

/** The fog of a scene as the players get it; null when fog of war is off. */
export function buildPlayerFog(scene: Scene, viewerTokenId: string | null = null): PlayerFog | null {
  if (!scene.reveal.fog.enabled) return null
  return { adds: sightRings(scene, viewerTokenId), hides: scene.reveal.fog.hides.map((h) => [...h.points]) }
}

// ------------------------------------------------------------------ map

interface MapContext {
  region: VisibleRegion | null
  tokens: Map<string, TokenElement>
}

function sanitizeToken(token: TokenElement): TokenElement {
  const showHp = token.side === 'player' || token.showHpToPlayers
  return {
    ...token,
    notes: '',
    reflexes: null,
    showHpToPlayers: false,
    stance: 'standing',
    eyeHeightM: null,
    // only the players' own cones are theirs to see
    vision: token.side === 'player' ? token.vision : null,
    hp: showHp ? { current: token.hp.current, max: token.hp.max } : { ...MASKED_HP },
  }
}

function sanitizeLeaf(el: LeafElement): LeafElement {
  switch (el.type) {
    case 'token':
      return sanitizeToken(el)
    case 'device':
      return { ...el, nodeRef: null }
    case 'rect':
    case 'ellipse':
    case 'line':
    case 'area':
      return { ...el, occluder: null }
    default:
      return el
  }
}

function filterElements(
  elements: readonly MapElement[],
  parent: Transform,
  ctx: MapContext,
  out: MapElement[],
): void {
  for (const el of elements) {
    if (el.hiddenFromPlayers) continue
    if (el.type === 'group' || el.type === 'compound') {
      const children: MapElement[] = []
      filterElements(el.children, toAbsolute(parent, el), ctx, children)
      if (children.length === 0) continue
      const container: GroupElement | CompoundElement =
        el.type === 'group' ? { ...el, children } : { ...el, children, occluder: null }
      if (el.type === 'compound' && ctx.region && !boxVisible(ctx.region, elementBBox(el, parent))) continue
      out.push(container)
      continue
    }
    if (ctx.region && !boxVisible(ctx.region, elementBBox(el, parent))) continue
    const clean = sanitizeLeaf(el)
    if (clean.type === 'token') ctx.tokens.set(clean.id, clean)
    out.push(clean)
  }
}

function usedAssets(elements: readonly MapElement[]): Set<string> {
  const ids = new Set<string>()
  walkElements(elements, (el) => {
    if (el.type === 'image') ids.add(el.assetId)
  })
  return ids
}

function usedArchetypes(elements: readonly MapElement[]): Set<string> {
  const ids = new Set<string>()
  walkElements(elements, (el) => {
    if (el.type === 'token') ids.add(el.archetypeId)
  })
  return ids
}

// ------------------------------------------------------------------ net

function buildNet(scene: Scene, cards: readonly Card[]): { floors: PlayerFloor[]; revealed: Set<string> } {
  const revealed = new Set(scene.reveal.floorIds)
  const tree = buildTree(scene.net)
  const shown = new Set<string>()
  for (const id of revealed) {
    let current: string | null = id
    while (current !== null && !shown.has(current) && tree.byId.has(current)) {
      shown.add(current)
      current = tree.byId.get(current)?.parentId ?? null
    }
  }
  const labels = floorLabels(scene.net)
  const floors: PlayerFloor[] = []
  for (const floor of scene.net.floors) {
    if (!shown.has(floor.id)) continue
    const isRevealed = revealed.has(floor.id)
    const contents: PlayerContent[] = []
    if (isRevealed) {
      for (const c of floor.contents) {
        if (c.type === 'password') contents.push({ id: c.id, type: 'password', dv: c.dv })
        else if (c.type === 'file') contents.push({ id: c.id, type: 'file', dv: c.dv, name: c.name })
        else if (c.type === 'controlNode') contents.push({ id: c.id, type: 'controlNode', dv: c.dv, name: c.name })
        else if (c.type === 'blackIce' || c.type === 'demon') {
          const card = cards.find((k) => k.id === c.cardId)
          contents.push({
            id: c.id,
            type: c.type,
            name: card?.name ?? (c.type === 'demon' ? 'Demon' : 'Czarny LOD'),
            stats: card ? { ...card.stats } : cardStatsSchema.parse({}),
          })
        }
        // notes are the GM's: never sent
      }
    }
    floors.push({
      id: floor.id,
      parentId: floor.parentId,
      label: isRevealed ? (labels.get(floor.id) ?? HIDDEN_FLOOR_LABEL) : HIDDEN_FLOOR_LABEL,
      hidden: !isRevealed,
      contents,
    })
  }
  return { floors, revealed }
}

// ------------------------------------------------------------------ encounter

function buildEncounter(
  project: Project,
  scene: Scene,
  tokens: ReadonlyMap<string, TokenElement>,
  revealedFloors: ReadonlySet<string>,
): PlayerState['encounter'] {
  const entries: PlayerEntry[] = []
  for (const row of buildRows(project, scene)) {
    if (row.kind === 'token') {
      const token = row.token
      if (!token) continue
      // only combatants that made it onto the players' map are listed (hidden / out of sight = absent)
      const onMap = tokens.get(token.id)
      if (!onMap) continue
      const item: PlayerEntry = {
        id: row.entry.id,
        kind: 'token',
        label: onMap.label || 'Token',
        side: onMap.side,
        initiative: row.entry.initiative,
        tokenId: onMap.id,
      }
      if (token.side === 'player' || token.showHpToPlayers) item.hp = { current: token.hp.current, max: token.hp.max }
      entries.push(item)
    } else if (row.entry.ref.kind === 'netContent') {
      const ref = row.entry.ref
      if (!revealedFloors.has(ref.floorId)) continue
      const item: PlayerEntry = {
        id: row.entry.id,
        kind: 'netContent',
        label: netContentLabel(project, scene, row.entry),
        side: 'ice',
        initiative: row.entry.initiative,
      }
      if (row.entry.rez) item.hp = { current: row.entry.rez.current, max: row.entry.rez.max }
      entries.push(item)
    }
  }
  const active = entries.some((e) => e.id === scene.encounter.activeEntryId) ? scene.encounter.activeEntryId : null
  return { round: scene.encounter.round, activeEntryId: active, entries }
}

// ------------------------------------------------------------------ the function

/** What the players see of `sceneId`, or null when the scene does not exist. Pure. */
export function buildPlayerState(
  project: Project,
  sceneId: string,
  opts: PlayerStateOptions = {},
): PlayerState | null {
  const scene = project.scenes.find((s) => s.id === sceneId)
  if (!scene) return null

  const fog = buildPlayerFog(scene, opts.viewerTokenId ?? null)
  const ctx: MapContext = { region: fog ? makeRegion(fog.adds, fog.hides) : null, tokens: new Map() }
  const elements: MapElement[] = []
  for (const layer of scene.map.layers) {
    if (!layer.visible) continue
    filterElements(layer.elements, IDENTITY_TRANSFORM, ctx, elements)
  }

  const assetIds = usedAssets(elements)
  const assets: PlayerState['assets'] = {}
  for (const id of assetIds) {
    const asset = project.assets[id]
    if (asset) assets[id] = { mime: asset.mime, dataUrl: asset.dataUrl }
  }

  const archetypeIds = usedArchetypes(elements)
  const customArchetypes: TokenArchetype[] = project.customArchetypes
    .filter((a) => archetypeIds.has(a.id))
    .map((a) => ({ id: a.id, name: a.name, shape: a.shape, icon: a.icon, color: a.color }))
  const archetypeOverrides: Record<string, ArchetypeOverride> = {}
  for (const [id, o] of Object.entries(project.archetypeOverrides)) {
    if (!archetypeIds.has(id)) continue
    archetypeOverrides[id] = { name: o.name, shape: o.shape, icon: o.icon, color: o.color }
    for (const key of Object.keys(archetypeOverrides[id]) as (keyof ArchetypeOverride)[]) {
      if (archetypeOverrides[id][key] === undefined) delete archetypeOverrides[id][key]
    }
  }

  const net = buildNet(scene, project.cards)
  return {
    v: PLAYER_STATE_VERSION,
    sceneId: scene.id,
    sceneName: scene.name,
    map: {
      grid: { metersPerCell: scene.map.grid.metersPerCell, visible: scene.map.grid.visible },
      background: scene.map.background,
      elements,
    },
    assets,
    customArchetypes,
    archetypeOverrides,
    fog,
    net: { floors: net.floors },
    encounter: buildEncounter(project, scene, ctx.tokens, net.revealed),
  }
}

// ------------------------------------------------------------------ change detection

function fnv(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}

/**
 * Structural key of a state: equal states give an equal key. Image payloads are keyed by id and
 * length (asset ids are unique per upload) so a big picture is not hashed on every edit.
 */
export function playerStateKey(state: PlayerState): string {
  const assets = Object.entries(state.assets).map(([id, a]) => [id, a.mime, a.dataUrl.length])
  const text = JSON.stringify({ ...state, assets })
  return `${text.length}:${fnv(text)}`
}
