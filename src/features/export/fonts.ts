import boldUrl from '@/assets/fonts/Jost-700-Bold.ttf?url'
import regularUrl from '@/assets/fonts/Jost-400-Book.ttf?url'
import type { FontData } from './svg/constants'

/** Base64 of raw bytes (chunked so large fonts do not overflow the call stack). */
export function toBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  return btoa(binary)
}

async function fetchBase64(url: string): Promise<string> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Nie udało się wczytać czcionki (${response.status}).`)
  return toBase64(new Uint8Array(await response.arrayBuffer()))
}

let cache: Promise<FontData> | null = null

/**
 * The static Jost TTFs (regular + bold) as base64, loaded once. jsPDF supports TrueType only, so
 * the app's variable web font cannot be used for PDF; the same files are embedded into SVG / PNG.
 */
export function loadFonts(): Promise<FontData> {
  cache ??= Promise.all([fetchBase64(regularUrl), fetchBase64(boldUrl)])
    .then(([regular, bold]) => ({ regular, bold }))
    .catch((error: unknown) => {
      cache = null
      throw error
    })
  return cache
}
