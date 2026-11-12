import type { Asset } from '@/model'
import {
  detectImageMime,
  downscaleSize,
  validateImageFile,
  type AssetMime,
} from '@/features/map/imageMath'

/** Browser-side image helpers shared by the map image tool and the Cyberdeck card scans. */

export function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('read failed'))
    reader.readAsDataURL(blob)
  })
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('decode failed'))
    img.src = src
  })
}

/** Re-labels the data URL header so it always matches the stored MIME (schema requirement). */
export function withMime(dataUrl: string, mime: AssetMime): string {
  const comma = dataUrl.indexOf(',')
  return `data:${mime};base64,${comma >= 0 ? dataUrl.slice(comma + 1) : ''}`
}

/** Encodes a canvas; browsers without an encoder for `wanted` answer with PNG. */
export function encodeCanvas(canvas: HTMLCanvasElement, wanted: AssetMime, quality: number): Asset {
  const encoded = canvas.toDataURL(wanted, quality)
  const actual: AssetMime = encoded.startsWith(`data:${wanted};`) ? wanted : 'image/png'
  return { mime: actual, dataUrl: withMime(encoded, actual) }
}

/** First supported image among picked, dropped or pasted files, or null. */
export function firstImageFile(files: FileList | readonly File[] | null | undefined): File | null {
  return Array.from(files ?? []).find((f) => detectImageMime(f) !== null) ?? null
}

/* ---------------------------------------------------------------- library card scans */

export const LIBRARY_IMAGE_SIDE_PX = 1024
export const LIBRARY_IMAGE_QUALITY = 0.85

/** True when any pixel of RGBA `data` is not fully opaque. */
export function hasTransparentPixel(data: ArrayLike<number>): boolean {
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true
  return false
}

/** Scan encoding: lossless PNG only when the picture really has transparency, else JPEG. */
export function libraryOutputMime(hasAlpha: boolean): AssetMime {
  return hasAlpha ? 'image/png' : 'image/jpeg'
}

/**
 * Decodes a picked file for a library card: longest side at most 1024 px, JPEG quality 0.85
 * (PNG when transparent). Small JPEG/WebP files are kept as they are.
 */
export async function prepareLibraryImage(file: File): Promise<Asset> {
  const invalid = validateImageFile(file)
  if (invalid) throw new Error(invalid)
  const mime = detectImageMime(file)
  if (!mime) throw new Error('Nieobsługiwany format obrazu')
  const source = withMime(await readAsDataUrl(file), mime)
  const img = await loadImage(source)
  const { naturalWidth: w, naturalHeight: h } = img
  if (w < 1 || h < 1) throw new Error('decode failed')
  const target = downscaleSize(w, h, LIBRARY_IMAGE_SIDE_PX)
  if (!target.scaled && (mime === 'image/jpeg' || mime === 'image/webp')) return { mime, dataUrl: source }

  const canvas = document.createElement('canvas')
  canvas.width = target.width
  canvas.height = target.height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('no canvas')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, target.width, target.height)
  const alpha = mime !== 'image/jpeg' && hasTransparentPixel(ctx.getImageData(0, 0, target.width, target.height).data)
  return encodeCanvas(canvas, libraryOutputMime(alpha), LIBRARY_IMAGE_QUALITY)
}
