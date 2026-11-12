import { useEffect, useState } from 'react'

/** Decoded images per asset id (shared by all image elements of the session). */
const cache = new Map<string, { source: string; image: HTMLImageElement }>()

/** Loads an asset data URL into an HTMLImageElement, cached per asset id. */
export function useAssetImage(assetId: string, dataUrl: string | undefined): HTMLImageElement | null {
  const [, force] = useState(0)

  useEffect(() => {
    if (!dataUrl) return
    const cached = cache.get(assetId)
    if (cached && cached.source === dataUrl) return
    const image = new Image()
    const entry = { source: dataUrl, image }
    cache.set(assetId, entry)
    image.onload = () => force((n) => n + 1)
    image.src = dataUrl
  }, [assetId, dataUrl])

  const cached = cache.get(assetId)
  if (!dataUrl || !cached || cached.source !== dataUrl || !cached.image.complete) return null
  return cached.image.naturalWidth > 0 ? cached.image : null
}
