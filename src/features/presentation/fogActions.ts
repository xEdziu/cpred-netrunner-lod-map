import { newId } from '@/model'
import type { Project, Scene } from '@/model'
import { edit } from '../map/mapActions'

/**
 * Store edits of the players' fog on the active scene. Like mapActions: every function is ONE
 * `updateProject` (one undo step) and does nothing when it would change nothing.
 */

export type FogRegionKind = 'reveal' | 'hide'

const activeScene = (project: Project): Scene | undefined =>
  project.scenes.find((s) => s.id === project.activeSceneId)

const r6 = (v: number): number => Math.round(v * 1e6) / 1e6

/** Adds a revealed / hidden area (flat world polygon); returns its id, or null for a degenerate one. */
export function addFogRegion(kind: FogRegionKind, points: readonly number[]): string | null {
  if (points.length < 6 || points.length % 2 !== 0) return null
  const rounded = points.map(r6)
  return edit<string | null>((draft) => {
    const scene = activeScene(draft)
    if (!scene) return null
    const region = { id: newId(), points: [...rounded] }
    const fog = scene.reveal.fog
    if (kind === 'reveal') fog.reveals.push(region)
    else fog.hides.push(region)
    return region.id
  }, null).result
}

export function removeFogRegion(id: string): boolean {
  return edit<boolean>((draft) => {
    const scene = activeScene(draft)
    if (!scene) return false
    const fog = scene.reveal.fog
    const reveal = fog.reveals.findIndex((r) => r.id === id)
    if (reveal >= 0) {
      fog.reveals.splice(reveal, 1)
      return true
    }
    const hide = fog.hides.findIndex((r) => r.id === id)
    if (hide < 0) return false
    fog.hides.splice(hide, 1)
    return true
  }, false).result
}

/** Removes every hand-drawn revealed and hidden area. */
export function clearFogRegions(): boolean {
  return edit<boolean>((draft) => {
    const scene = activeScene(draft)
    if (!scene) return false
    const fog = scene.reveal.fog
    if (fog.reveals.length === 0 && fog.hides.length === 0) return false
    fog.reveals = []
    fog.hides = []
    return true
  }, false).result
}

export function setFogEnabled(enabled: boolean): boolean {
  return edit<boolean>((draft) => {
    const scene = activeScene(draft)
    if (!scene || scene.reveal.fog.enabled === enabled) return false
    scene.reveal.fog.enabled = enabled
    return true
  }, false).result
}

export function setLineOfSight(on: boolean): boolean {
  return edit<boolean>((draft) => {
    const scene = activeScene(draft)
    if (!scene || scene.reveal.fog.lineOfSight === on) return false
    scene.reveal.fog.lineOfSight = on
    return true
  }, false).result
}

/** Tokens that count for visibility; null (or an empty list) = every player token. */
export function setSightTokenIds(ids: readonly string[] | null): boolean {
  return edit<boolean>((draft) => {
    const scene = activeScene(draft)
    if (!scene) return false
    const fog = scene.reveal.fog
    const next = ids === null || ids.length === 0 ? null : [...new Set(ids)]
    const same =
      next === fog.sightTokenIds ||
      (next !== null && fog.sightTokenIds !== null && next.length === fog.sightTokenIds.length && next.every((id, i) => id === fog.sightTokenIds?.[i]))
    if (same) return false
    fog.sightTokenIds = next
    return true
  }, false).result
}
