import { newId, type Asset } from '@/model'
import { toast } from 'sonner'
import { buildImage } from './drawing'
import { NO_LAYER_MESSAGE } from './imageMessages'
import { useEditorStore } from './editorStore'
import { fitView, screenToWorld, unionBBox, elementBBox, type Point, type View } from './geometry'
import { addImageElement } from './mapActions'
import { getActiveScene } from './mapCommands'
import { pickInsertTarget } from './selection'
import {
  detectImageMime,
  downscaleSize,
  outputMime,
  placeImageSize,
  validateImageFile,
  MAX_IMAGE_SIDE_PX,
  type AssetMime,
  type PixelSize,
} from './imageMath'

/** Browser side of the image tool: pick / drop / paste -> decode -> downscale -> asset + element. */

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('read failed'))
    reader.readAsDataURL(blob)
  })
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('decode failed'))
    img.src = src
  })
}

/** Re-labels the data URL header so it always matches the stored MIME (schema requirement). */
function withMime(dataUrl: string, mime: AssetMime): string {
  const comma = dataUrl.indexOf(',')
  return `data:${mime};base64,${comma >= 0 ? dataUrl.slice(comma + 1) : ''}`
}

export interface PreparedImage {
  asset: Asset
  pixels: PixelSize
}

/** Decodes a file and downscales it to at most 4096 px on the longest side (original format kept). */
export async function prepareImage(file: File): Promise<PreparedImage> {
  const mime = detectImageMime(file)
  if (!mime) throw new Error('Nieobsługiwany format obrazu')
  const source = withMime(await readAsDataUrl(file), mime)
  const img = await loadImage(source)
  const natural = { width: img.naturalWidth, height: img.naturalHeight }
  if (natural.width < 1 || natural.height < 1) throw new Error('decode failed')
  const target = downscaleSize(natural.width, natural.height, MAX_IMAGE_SIDE_PX)
  if (!target.scaled) return { asset: { mime, dataUrl: source }, pixels: natural }

  const canvas = document.createElement('canvas')
  canvas.width = target.width
  canvas.height = target.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('no canvas')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, target.width, target.height)
  const wanted = outputMime(mime, true)
  const encoded = canvas.toDataURL(wanted, 0.92)
  // browsers without an encoder for the wanted type answer with PNG
  const actual: AssetMime = encoded.startsWith(`data:${wanted};`) ? wanted : 'image/png'
  return { asset: { mime: actual, dataUrl: withMime(encoded, actual) }, pixels: { width: target.width, height: target.height } }
}

/** View of the active scene as the canvas shows it (falls back to the fit view before any pan/zoom). */
export function currentView(): View | null {
  const scene = getActiveScene()
  const size = useEditorStore.getState().canvasSize
  if (!scene || !size) return null
  const stored = useEditorStore.getState().getView(scene.id)
  if (stored) return stored
  // elementBBox of a group covers its descendants
  const boxes = scene.map.layers.filter((l) => l.visible).flatMap((l) => l.elements.map((e) => elementBBox(e)))
  return fitView(unionBBox(boxes), size)
}

/** World point in the middle of the canvas; the origin when the canvas is not measured yet. */
export function viewportCentre(): Point {
  const view = currentView()
  const size = useEditorStore.getState().canvasSize
  if (!view || !size) return { x: 0, y: 0 }
  return screenToWorld(view, { x: size.width / 2, y: size.height / 2 })
}

/**
 * Imports one image file as an asset + element centred on `at` (default: viewport centre).
 * Asset and element are added in a single project update. Returns the new element id or null.
 */
export async function importImageFile(file: File, at?: Point): Promise<string | null> {
  const invalid = validateImageFile(file)
  if (invalid) {
    toast.error(invalid)
    return null
  }
  const scene = getActiveScene()
  const editor = useEditorStore.getState()
  const first = scene ? pickInsertTarget(scene.map, editor.activeLayerId, editor.groupScope) : null
  if (!scene || !first) {
    toast.error(NO_LAYER_MESSAGE)
    return null
  }
  let prepared: PreparedImage
  try {
    prepared = await prepareImage(file)
  } catch {
    toast.error('Nie udało się wczytać obrazu')
    return null
  }
  // the project may have changed while the file was decoded
  const now = getActiveScene()
  const editorNow = useEditorStore.getState()
  const target = now ? pickInsertTarget(now.map, editorNow.activeLayerId, editorNow.groupScope) : null
  if (!now || !target) {
    toast.error(NO_LAYER_MESSAGE)
    return null
  }
  const element = buildImage(newId(), placeImageSize(prepared.pixels), at ?? viewportCentre())
  const id = addImageElement(now.id, target.layerId, prepared.asset, element, target.parentId)
  if (!id) return null
  const store = useEditorStore.getState()
  store.setSelectedIds([id])
  store.setTool('select')
  return id
}

/** Opens the native file picker (must be called from a user gesture). */
export function openImagePicker(): void {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/png,image/jpeg,image/webp,image/gif'
  input.multiple = false
  input.addEventListener('change', () => {
    const file = input.files?.[0]
    if (file) void importImageFile(file)
  })
  input.click()
}

export function imageFilesFrom(list: FileList | readonly File[] | null | undefined): File[] {
  return Array.from(list ?? []).filter((f) => detectImageMime(f) !== null)
}
