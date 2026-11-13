import {
  flattenElements,
  mapElementsDeep,
  tokenHeight,
  type MapElement,
  type TacticalMap,
  type TokenElement,
  type TokenSide,
} from '@/model'
import type { Point } from '../geometry'
import type { ElementPatch } from '../interaction'
import { lineOfSight, type LosReport } from './lineOfSight'
import { occluderSegments, type Segment } from './segments'
import { sightRegions, type Observer, type SightRegions } from './visibility'

/** Range of a player-side token without a vision cone in the „Widok graczy” preview. */
export const NO_CONE_RANGE_M = 60

/** A token placed in the world (absolute pose) with what line of sight needs to know. */
export interface SightToken {
  id: string
  label: string
  side: TokenSide
  /** Own colour of the token (player tokens), null = the side's default. */
  color: string | null
  point: Point
  /** Facing direction, degrees clockwise (0 = +x). */
  rotationDeg: number
  /** Eye height = body height in metres. */
  heightM: number
  vision: TokenElement['vision']
}

/** Tokens on visible layers with their absolute pose. */
export function sightTokens(map: TacticalMap): SightToken[] {
  const out: SightToken[] = []
  for (const f of flattenElements(map)) {
    if (f.el.type !== 'token' || !f.layer.visible) continue
    out.push({
      id: f.el.id,
      label: f.el.label,
      side: f.el.side,
      color: f.el.color,
      point: { x: f.abs.x, y: f.abs.y },
      rotationDeg: f.abs.rotation,
      heightM: tokenHeight(f.el),
      vision: f.el.vision,
    })
  }
  return out
}

/**
 * The map with the in-progress gesture applied (positions / sizes of elements being dragged or
 * transformed), so sight can follow them before the project is written. Same map when empty.
 */
export function applyLivePatches(map: TacticalMap, patches: Readonly<Record<string, ElementPatch>> | null): TacticalMap {
  if (!patches) return map
  let changed = false
  const layers = map.layers.map((layer) => {
    const elements = mapElementsDeep(layer.elements, (el) => {
      const patch = patches[el.id]
      return patch ? ({ ...el, ...patch } as MapElement) : el
    })
    if (elements === layer.elements) return layer
    changed = true
    return { ...layer, elements }
  })
  return changed ? { ...map, layers } : map
}

const r = (v: number): string => (Math.round(v * 1e4) / 1e4).toString()

/** Structural key of a wall set: equal walls give an equal key whatever array they came in. */
export function segmentsKey(segments: readonly Segment[]): string {
  let h = 0x811c9dc5
  for (const s of segments) {
    const text = `${r(s.ax)},${r(s.ay)},${r(s.bx)},${r(s.by)},${s.heightM};`
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i)
      h = Math.imul(h, 0x01000193)
    }
  }
  return `${segments.length}:${(h >>> 0).toString(36)}`
}

const CACHE_LIMIT = 400
const cache = new Map<string, SightRegions>()

/** {@link sightRegions} memoised by wall set + observer pose (a drag recomputes one observer only). */
export function cachedSightRegions(observer: Observer, segments: readonly Segment[], key: string): SightRegions {
  const id = [
    key,
    r(observer.point.x),
    r(observer.point.y),
    r(observer.eyeM),
    r(observer.rangeM),
    r(observer.startAngleDeg ?? 0),
    r(observer.angleDeg ?? 360),
  ].join('|')
  const hit = cache.get(id)
  if (hit) return hit
  const value = sightRegions(observer, segments)
  if (cache.size >= CACHE_LIMIT) cache.clear()
  cache.set(id, value)
  return value
}

/** Observer of a token: its cone (or all around with `fallbackRangeM` when it has none). */
export function tokenObserver(token: SightToken, fallbackRangeM: number | null): Observer | null {
  const v = token.vision
  if (!v && fallbackRangeM === null) return null
  const range = v ? v.rangeM : (fallbackRangeM as number)
  const angle = v ? v.angleDeg : 360
  return {
    point: token.point,
    eyeM: token.heightM,
    rangeM: range,
    startAngleDeg: angle >= 360 ? 0 : token.rotationDeg - angle / 2,
    angleDeg: angle,
  }
}

/** Everything the canvas needs about sight in one scene state. */
export interface SceneSight {
  segments: Segment[]
  key: string
  tokens: SightToken[]
}

export function sceneSight(map: TacticalMap): SceneSight {
  const segments = occluderSegments(map)
  return { segments, key: segmentsKey(segments), tokens: sightTokens(map) }
}

/** Does `a` see `b`? (heights: a's eyes, b's body.) */
export function tokenSees(a: SightToken, b: SightToken, segments: readonly Segment[]): LosReport {
  return lineOfSight({ point: a.point, eyeM: a.heightM }, { point: b.point, heightM: b.heightM }, segments)
}
