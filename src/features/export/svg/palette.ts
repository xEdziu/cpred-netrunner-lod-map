import { canvasInk, gridColors, isLightColor } from '@/features/map/canvasColors'
import type { Scene } from '@/model'

/** Background of an export: the map colour, a custom `#RRGGBB` or none (PNG / SVG only). */
export type BackgroundSetting = 'map' | 'transparent' | `#${string}`

export interface ResolvedBackground {
  /** Fill of the page, or null for transparent. */
  fill: string | null
  /** Colour that decides light / dark ink (the map background when the page is transparent). */
  base: string
}

export function resolveBackground(setting: BackgroundSetting, scene: Pick<Scene, 'map'>): ResolvedBackground {
  const mapColor = scene.map.background
  if (setting === 'map') return { fill: mapColor, base: mapColor }
  if (setting === 'transparent') return { fill: null, base: mapColor }
  return { fill: setting, base: setting }
}

export interface MapPalette {
  /** Text / stroke colour that contrasts with the background. */
  ink: string
  background: string
  primary: string
  net: string
  gridMinor: { color: string; alpha: number }
  gridStrong: { color: string; alpha: number }
}

const PRIMARY = '#CD2417'

function parseRgba(value: string): { color: string; alpha: number } {
  const m = /rgba\((\d+), (\d+), (\d+), ([\d.]+)\)/.exec(value)
  if (!m) return { color: '#808080', alpha: 0.2 }
  const hex = (v: string) => Number(v).toString(16).padStart(2, '0')
  return { color: `#${hex(m[1])}${hex(m[2])}${hex(m[3])}`, alpha: Number(m[4]) }
}

/** Colours of the map drawing for a background (the same derivation as the canvas). */
export function mapPalette(base: string): MapPalette {
  const grid = gridColors(base)
  return {
    ink: canvasInk(base),
    background: base,
    primary: PRIMARY,
    net: isLightColor(base) ? '#2F6FA8' : '#7FB0DC',
    gridMinor: parseRgba(grid.minor),
    gridStrong: parseRgba(grid.strong),
  }
}

export interface NetPalette {
  background: string
  card: string
  foreground: string
  secondary: string
  border: string
  muted: string
  primary: string
  net: string
  ice: string
  iceForeground: string
}

/** The UI theme tokens of index.css as concrete colours (light and dark). */
const NET_LIGHT: NetPalette = {
  background: '#FFFFFF',
  card: '#FFFFFF',
  foreground: '#000000',
  secondary: '#F6F6F6',
  border: '#D9CFCC',
  muted: '#5E5E5E',
  primary: PRIMARY,
  net: '#2F6FA8',
  ice: '#D8F858',
  iceForeground: '#100810',
}

const NET_DARK: NetPalette = {
  background: '#121010',
  card: '#1C1818',
  foreground: '#F2ECE8',
  secondary: '#241E1D',
  border: '#3A2E2C',
  muted: '#A89C98',
  primary: PRIMARY,
  net: '#7FB0DC',
  ice: '#D8F858',
  iceForeground: '#100810',
}

/** Light cards on a light background, dark cards on a dark one. */
export function netPalette(base: string): NetPalette {
  return isLightColor(base) ? NET_LIGHT : NET_DARK
}
