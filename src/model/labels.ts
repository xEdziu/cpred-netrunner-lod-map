import type { ArchetypeShape, CardType } from './schema/cards'
import type { AreaKind, AreaPattern, DeviceKind, MapElementType, TokenSide } from './schema/elements'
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
