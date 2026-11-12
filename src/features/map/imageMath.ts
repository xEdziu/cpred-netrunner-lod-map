import { ASSET_MIMES } from '@/model'

/** Pure rules of the image tool. */

export const MAX_IMAGE_BYTES = 15 * 1024 * 1024
export const MAX_IMAGE_SIDE_PX = 4096
/** Default scale: one source pixel is one centimetre. */
export const METERS_PER_PIXEL = 0.01
export const MAX_IMAGE_SIDE_M = 20

export type AssetMime = (typeof ASSET_MIMES)[number]

const EXTENSIONS: Record<string, AssetMime> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
}

/** MIME of a picked file (falls back to the extension when the browser gives none); null when unsupported. */
export function detectImageMime(file: { type: string; name: string }): AssetMime | null {
  const type = file.type.toLowerCase()
  if (type === 'image/jpg') return 'image/jpeg'
  if ((ASSET_MIMES as readonly string[]).includes(type)) return type as AssetMime
  if (type !== '') return null
  const ext = file.name.toLowerCase().split('.').pop() ?? ''
  return EXTENSIONS[ext] ?? null
}

/** Polish error for a file that must not be imported, or null when it is fine. */
export function validateImageFile(file: { type: string; name: string; size: number }): string | null {
  if (detectImageMime(file) === null) return 'Nieobsługiwany format obrazu (PNG, JPEG, WEBP lub GIF)'
  if (file.size > MAX_IMAGE_BYTES) return 'Obraz jest za duży (maksymalnie 15 MB)'
  return null
}

export interface PixelSize {
  width: number
  height: number
}

/** Size after downscaling so that the longest side is at most `max` px; never upscales. */
export function downscaleSize(width: number, height: number, max = MAX_IMAGE_SIDE_PX): PixelSize & { scaled: boolean } {
  const longest = Math.max(width, height)
  if (longest <= max) return { width, height, scaled: false }
  const k = max / longest
  return {
    width: Math.max(1, Math.round(width * k)),
    height: Math.max(1, Math.round(height * k)),
    scaled: true,
  }
}

/**
 * Mime the downscaled bitmap is encoded to: the original format, except an animated-capable GIF
 * that had to be resized (a canvas cannot write GIF) becomes PNG.
 */
export function outputMime(mime: AssetMime, scaled: boolean): AssetMime {
  return mime === 'image/gif' && scaled ? 'image/png' : mime
}

/** Size in metres for an image of `px` pixels: 1 px = 1 cm, the longer side capped at `maxSideM`. */
export function placeImageSize(
  px: PixelSize,
  metersPerPixel = METERS_PER_PIXEL,
  maxSideM = MAX_IMAGE_SIDE_M,
): PixelSize {
  let w = px.width * metersPerPixel
  let h = px.height * metersPerPixel
  const longest = Math.max(w, h)
  if (longest > maxSideM) {
    const k = maxSideM / longest
    w *= k
    h *= k
  }
  const round = (v: number) => Math.round(v * 1e6) / 1e6
  return { width: round(w), height: round(h) }
}
