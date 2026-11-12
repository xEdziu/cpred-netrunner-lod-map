/** Relative luminance (0..1) of a #RRGGBB colour. */
export function luminance(hex: string): number {
  const n = parseInt(hex.slice(1, 7), 16)
  const lin = (c: number) => {
    const v = c / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255)
}

export function isLightColor(hex: string): boolean {
  return luminance(hex) > 0.4
}

/** Text/stroke colour that contrasts with the map background. */
export function canvasInk(background: string): string {
  return isLightColor(background) ? '#14100f' : '#f2ece8'
}

/** Grid line colours derived from the map background (not the UI theme). */
export function gridColors(background: string): { minor: string; strong: string } {
  const base = isLightColor(background) ? '0, 0, 0' : '255, 255, 255'
  return { minor: `rgba(${base}, 0.12)`, strong: `rgba(${base}, 0.25)` }
}

/** `#RRGGBB` as an rgba() string; other formats are returned unchanged. */
export function withAlpha(color: string, alpha: number): string {
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) return color
  const n = parseInt(color.slice(1), 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}
