import { DEFAULT_TOKEN_SIZE_M, newId, resolveArchetype } from '@/model'
import type { ArchetypeShape, ArchetypeSource, ResolvedArchetype, TokenElement, TokenSide } from '@/model'
import { snapToGrid, type Point } from './geometry'
import type { GridSnap } from './interaction'

/** Pure helpers of tokens (no stores, no DOM). */

export const MIN_TOKEN_SIZE_M = 0.3
export const MAX_TOKEN_SIZE_M = 20
export const DEFAULT_VISION = { angleDeg: 90, rangeM: 20 } as const

const r6 = (v: number): number => Math.round(v * 1e6) / 1e6

/**
 * Polygon of a silhouette as a flat [x, y, ...] list around the origin; null for the round
 * shapes (circle, ring). A vertex (or flat side for square/octagon) faces +x, the facing direction.
 */
export function tokenShapePoints(shape: ArchetypeShape, radius: number): number[] | null {
  const polygon = (sides: number, startDeg: number, r = radius): number[] => {
    const out: number[] = []
    for (let i = 0; i < sides; i++) {
      const a = ((startDeg + (360 / sides) * i) * Math.PI) / 180
      out.push(r6(Math.cos(a) * r), r6(Math.sin(a) * r))
    }
    return out
  }
  switch (shape) {
    case 'square':
      return polygon(4, 45, radius * Math.SQRT2 * 0.88)
    case 'diamond':
      return polygon(4, 0, radius * 1.08)
    case 'triangle':
      return polygon(3, 0, radius * 1.05)
    case 'hexagon':
      return polygon(6, 0)
    case 'octagon':
      return polygon(8, 22.5)
    default:
      return null
  }
}

/** 1-2 capital letters from a label (Adam Kowal -> AK, Gracz 2 -> G2, Zed -> Z). */
export function tokenInitials(label: string): string {
  const words = label.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return ''
  const first = Array.from(words[0])[0] ?? ''
  const second = words.length > 1 ? (Array.from(words[words.length - 1])[0] ?? '') : ''
  return (first + second).toUpperCase()
}

/** "<name> <n>" with the smallest number not yet used among `existing` labels. */
export function nextTokenLabel(name: string, existing: Iterable<string>): string {
  const used = new Set<number>()
  const prefix = `${name.trim().toLowerCase()} `
  for (const label of existing) {
    const l = label.trim().toLowerCase()
    if (!l.startsWith(prefix)) continue
    const rest = l.slice(prefix.length)
    if (/^\d+$/.test(rest)) used.add(Number(rest))
  }
  let n = 1
  while (used.has(n)) n++
  return `${name.trim()} ${n}`
}

/** Centre of the grid cell containing `at` (snapping on), otherwise `at` itself. */
export function placementPoint(at: Point, grid: GridSnap, bypass: boolean): Point {
  if (!grid.enabled || bypass || !(grid.cellM > 0)) return { x: r6(at.x), y: r6(at.y) }
  const cell = grid.cellM
  return {
    x: r6(snapToGrid(at.x - cell / 2, cell) + cell / 2),
    y: r6(snapToGrid(at.y - cell / 2, cell) + cell / 2),
  }
}

/** Side of a token placed from the archetype: its default, else player archetype -> player, else enemy. */
export function defaultSide(archetype: Pick<ResolvedArchetype, 'id' | 'defaults'>): TokenSide {
  return archetype.defaults.side ?? (archetype.id === 'player' ? 'player' : 'enemy')
}

/**
 * Label of a token placed from the archetype. Player archetypes with their own name ("Vex") label
 * the token with that name, numbered ("Vex 2") only when the name is already taken in the scene;
 * everything else is numbered "<name> <n>".
 */
export function archetypeTokenLabel(
  archetype: Pick<ResolvedArchetype, 'id' | 'name' | 'builtIn' | 'defaults'>,
  existing: Iterable<string>,
): string {
  const labels = Array.from(existing)
  if (defaultSide(archetype) === 'player' && !archetype.builtIn) {
    const name = archetype.name.trim()
    const taken = labels.some((l) => l.trim().toLowerCase() === name.toLowerCase())
    if (!taken) return name
    const used = new Set(labels.map((l) => l.trim().toLowerCase()))
    let n = 2
    while (used.has(`${name} ${n}`.toLowerCase())) n++
    return `${name} ${n}`.slice(0, 60)
  }
  return nextTokenLabel(archetype.name, labels)
}

export interface TokenPlacement {
  at: Point
  grid: GridSnap
  bypass?: boolean
  /** Labels of the tokens already in the scene (for numbering). */
  existingLabels: Iterable<string>
}

/** A new token with the archetype's defaults applied (side, colour, size, vision, HP, REF, notes, label). */
export function createTokenFromArchetype(archetype: ResolvedArchetype, input: TokenPlacement): TokenElement {
  const d = archetype.defaults
  const side = defaultSide(archetype)
  const at = placementPoint(input.at, input.grid, input.bypass ?? false)
  const hpMax = d.hpMax ?? 10
  return {
    id: newId(),
    type: 'token',
    x: at.x,
    y: at.y,
    rotation: 0,
    locked: false,
    hiddenFromPlayers: false,
    size: d.size ?? DEFAULT_TOKEN_SIZE_M,
    vision: d.vision ? { ...d.vision } : null,
    stance: d.stance ?? 'standing',
    eyeHeightM: d.eyeHeightM ?? null,
    archetypeId: archetype.id,
    label: archetypeTokenLabel(archetype, input.existingLabels),
    side,
    notes: d.notes ?? '',
    hp: { current: hpMax, max: hpMax },
    reflexes: d.reflexes ?? null,
    showHpToPlayers: side === 'player',
    color: d.color ?? null,
  }
}

/** Fill colour of a token body by side (player: own colour or a light ink). */
export function tokenFill(side: TokenSide, color: string | null, theme: { primary: string }): string {
  if (side === 'enemy') return theme.primary
  if (side === 'neutral') return '#8A8580'
  return color ?? '#E8E2DC'
}

/** Ring width as a fraction of the token diameter: 0.12 m for the default 1.6 m token. */
export const TOKEN_RING_FRACTION = 0.075
const MIN_RING_WIDTH_M = 0.05

/** Width (metres) of the archetype ring around a token of `size` metres (scales with the size). */
export function tokenRingWidth(size: number): number {
  return Math.max(MIN_RING_WIDTH_M, r6(size * TOKEN_RING_FRACTION))
}

/**
 * Colour of the archetype ring: the resolved archetype colour, so a project override of a
 * built-in or a custom archetype changes it (the body keeps the colour of the side).
 */
export function tokenRingColor(source: ArchetypeSource, archetypeId: string): string {
  return resolveArchetype(source, archetypeId).color
}

/** Centreline of the ring: a circle, or the silhouette polygon grown outwards. */
export type TokenRingShape = { kind: 'circle'; radius: number } | { kind: 'polygon'; points: number[] }

/** Distance from the origin to the nearest edge of a convex polygon around it. */
function apothem(points: readonly number[]): number {
  let min = Infinity
  for (let i = 0; i < points.length; i += 2) {
    const j = (i + 2) % points.length
    const [x1, y1, x2, y2] = [points[i], points[i + 1], points[j], points[j + 1]]
    const len = Math.hypot(x2 - x1, y2 - y1)
    if (len > 0) min = Math.min(min, Math.abs(x1 * y2 - x2 * y1) / len)
  }
  return min
}

/**
 * Where to stroke the ring (stroke width `ringW`) so it sits right outside a token body of
 * radius `r`: its inner edge touches the body, its outer edge is `ringW` further out.
 */
export function tokenRingShape(shape: ArchetypeShape, r: number, ringW: number): TokenRingShape {
  const body = tokenShapePoints(shape, r)
  if (!body) return { kind: 'circle', radius: r6(r + ringW / 2) }
  const k = (apothem(body) + ringW / 2) / apothem(body)
  return { kind: 'polygon', points: body.map((v) => r6(v * k)) }
}

/** Rotation of a Konva Wedge so the cone is centred on the facing direction (+x). */
export function visionWedgeRotation(angleDeg: number): number {
  return -angleDeg / 2
}

/** Cone for a token whose vision is switched on (the archetype's default, else a generic one). */
export function visionFor(source: ArchetypeSource, archetypeId: string): { angleDeg: number; rangeM: number } {
  return { ...(resolveArchetype(source, archetypeId).defaults.vision ?? DEFAULT_VISION) }
}
