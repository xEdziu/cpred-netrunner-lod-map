import type { ArchetypeShape, CardType } from './schema/cards'
import type { AreaKind, AreaPattern, CompoundOp, DeviceKind, MapElementType, Stance, TokenSide } from './schema/elements'
import { STANCE_HEIGHT_M } from './stance'
import type { Difficulty, FloorContentType } from './schema/net'

export const MAP_ELEMENT_TYPE_LABELS: Record<MapElementType, string> = {
  rect: 'Prostokąt',
  ellipse: 'Elipsa',
  line: 'Linia',
  freehand: 'Odręczny rysunek',
  text: 'Tekst',
  image: 'Obraz',
  token: 'Żeton',
  area: 'Obszar',
  device: 'Urządzenie',
  accessPoint: 'Punkt dostępu',
  group: 'Grupa',
  compound: 'Kształt złożony',
}

export const COMPOUND_OP_LABELS: Record<CompoundOp, string> = {
  union: 'Połącz',
  subtract: 'Odejmij',
  intersect: 'Część wspólna',
  exclude: 'Wyklucz',
}

export const TOKEN_SIDE_LABELS: Record<TokenSide, string> = {
  player: 'Gracze',
  enemy: 'Wrogowie',
  neutral: 'Neutralni',
}

export const AREA_KIND_LABELS: Record<AreaKind, string> = {
  zone: 'Strefa',
  cover: 'Osłona',
  danger: 'Zagrożenie',
  range: 'Zasięg',
  custom: 'Własny',
}

export const AREA_PATTERN_LABELS: Record<AreaPattern, string> = {
  solid: 'Pełny',
  hatched: 'Kreskowany',
  outline: 'Kontur',
}

export const DEVICE_KIND_LABELS: Record<DeviceKind, string> = {
  camera: 'Kamera',
  turret: 'Wieżyczka',
  door: 'Drzwi',
  drone: 'Dron',
  alarm: 'Alarm',
  other: 'Inne',
}

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  basic: 'Podstawowy',
  standard: 'Standardowy',
  uncommon: 'Wysoki',
  advanced: 'Zaawansowany',
}

export const FLOOR_CONTENT_LABELS: Record<FloorContentType, string> = {
  password: 'Hasło',
  file: 'Plik',
  controlNode: 'Węzeł kontrolny',
  blackIce: 'Czarny LOD',
  demon: 'Demon',
  note: 'Notatka',
}

export const CARD_TYPE_LABELS: Record<CardType, string> = {
  program: 'Program',
  blackIce: 'Czarny LOD',
  demon: 'Demon',
  floor: 'Piętro',
  custom: 'Własna',
}

export const ARCHETYPE_SHAPE_LABELS: Record<ArchetypeShape, string> = {
  circle: 'Koło',
  square: 'Kwadrat',
  diamond: 'Romb',
  triangle: 'Trójkąt',
  hexagon: 'Sześciokąt',
  octagon: 'Ośmiokąt',
  ring: 'Pierścień',
}

/** Singular names of the sides (menus, selects). */
export const TOKEN_SIDE_NAMES: Record<TokenSide, string> = {
  player: 'Gracz',
  enemy: 'Wróg',
  neutral: 'Neutralny',
}

export const STANCE_LABELS: Record<Stance, string> = {
  standing: 'Stoi',
  crouching: 'Kuca',
  prone: 'Leży',
  custom: 'Własna wysokość',
}

/** Metres with a decimal comma: 1.7 -> „1,7 m”. */
export function formatMeters(value: number): string {
  return `${String(Math.round(value * 100) / 100).replace('.', ',')} m`
}

/** Stance with its height: „Stoi (1,7 m)”. */
export const STANCE_OPTION_LABELS: Record<Exclude<Stance, 'custom'>, string> = {
  standing: `Stoi (${formatMeters(STANCE_HEIGHT_M.standing)})`,
  crouching: `Kuca (${formatMeters(STANCE_HEIGHT_M.crouching)})`,
  prone: `Leży (${formatMeters(STANCE_HEIGHT_M.prone)})`,
}

/** Height presets of obstacles (null = to the ceiling). */
export const OCCLUDER_HEIGHT_PRESETS: readonly { heightM: number | null; label: string }[] = [
  { heightM: null, label: 'Do sufitu' },
  { heightM: 2, label: '2 m' },
  { heightM: 1, label: 'Niska osłona 1 m' },
  { heightM: 0.5, label: '0,5 m' },
]

export const OCCLUDER_FULL_LABEL = 'Do sufitu'

export const LOS_RESULT_LABELS = {
  clear: 'widzi',
  cover: 'osłona',
  blocked: 'nie widzi',
} as const
