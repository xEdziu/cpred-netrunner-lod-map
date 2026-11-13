/** Largest canvas side (px) that browsers render reliably. */
export const MAX_CANVAS_SIDE_PX = 16384
/** Largest canvas area (px²): Safari's limit is 16 777 216. */
export const MAX_CANVAS_AREA_PX = 16_777_216

export interface PixelSize {
  /** Pixels per source unit actually used (never above the requested one). */
  scale: number
  width: number
  height: number
  /** The requested resolution was too large and has been lowered. */
  clamped: boolean
}

/**
 * Output size of an image of `widthUnits` × `heightUnits` at `scale` px per unit, lowered when it would exceed
 * the canvas limits (the aspect ratio is kept).
 */
export function clampPixelSize(widthUnits: number, heightUnits: number, scale: number): PixelSize {
  const w = Math.max(widthUnits, 1e-6)
  const h = Math.max(heightUnits, 1e-6)
  let s = Math.max(scale, 1e-6)
  s = Math.min(s, MAX_CANVAS_SIDE_PX / w, MAX_CANVAS_SIDE_PX / h, Math.sqrt(MAX_CANVAS_AREA_PX / (w * h)))
  const clamped = s < scale - 1e-9
  // floor(w·s) · floor(h·s) ≤ w·s · h·s ≤ the area limit, so no further adjustment is needed
  return { scale: s, width: Math.max(1, Math.floor(w * s)), height: Math.max(1, Math.floor(h * s)), clamped }
}

/** „Zmniejszono rozdzielczość do 4096 × 2048 px (limit przeglądarki).” */
export function clampMessage(size: PixelSize): string {
  return `Zmniejszono rozdzielczość do ${size.width} × ${size.height} px (limit przeglądarki).`
}
