import Konva from 'konva'
import { extractWorldElements } from '@/model'
import type { Asset, Scene } from '@/model'
import { encodeCanvas } from '@/lib/images'
import { elementBBox, unionBBox } from '@/features/map/geometry'

/** Longest side of a library thumbnail in pixels. */
export const THUMBNAIL_MAX_SIDE_PX = 256
const MIN_SIDE_M = 0.05

/**
 * Renders the picked elements of the scene off-screen: clones their live Konva nodes into a
 * temporary stage (transparent background) sized so the longest side is at most 256 px, and
 * encodes it as WebP (PNG when the browser cannot). Returns null when anything fails; a missing
 * thumbnail must never block saving.
 */
export function renderSelectionThumbnail(scene: Scene, ids: readonly string[]): Asset | null {
  let preview: Konva.Stage | null = null
  try {
    const world = extractWorldElements(scene, new Set(ids))
    const box = unionBBox(world.map((el) => elementBBox(el)))
    if (!box) return null
    const live = Konva.stages.find((s) => s.findOne((n: Konva.Node) => ids.includes(n.id())))
    if (!live) return null

    const w = Math.max(box.maxX - box.minX, MIN_SIDE_M)
    const h = Math.max(box.maxY - box.minY, MIN_SIDE_M)
    const k = THUMBNAIL_MAX_SIDE_PX / Math.max(w, h)
    preview = new Konva.Stage({
      container: document.createElement('div'),
      width: Math.max(1, Math.ceil(w * k)),
      height: Math.max(1, Math.ceil(h * k)),
    })
    const layer = new Konva.Layer({ x: -box.minX * k, y: -box.minY * k, scaleX: k, scaleY: k })
    preview.add(layer)

    const stageInverse = live.getAbsoluteTransform().copy().invert()
    let any = false
    for (const el of world) {
      const node = live.findOne((n: Konva.Node) => n.id() === el.id)
      if (!node) continue
      const clone = node.clone({ listening: false }) as Konva.Node
      // node -> world (metres): undo the stage pan / zoom and the transforms of the parent groups
      const t = stageInverse.copy().multiply(node.getAbsoluteTransform()).decompose()
      clone.setAttrs({
        x: t.x,
        y: t.y,
        rotation: t.rotation,
        scaleX: t.scaleX,
        scaleY: t.scaleY,
        skewX: t.skewX,
        skewY: t.skewY,
        visible: true,
      })
      layer.add(clone as Konva.Group | Konva.Shape)
      any = true
    }
    if (!any) return null
    layer.draw()
    return encodeCanvas(preview.toCanvas({ pixelRatio: 1 }) as HTMLCanvasElement, 'image/webp', 0.85)
  } catch (error) {
    console.warn('Nie udało się wygenerować miniatury obiektu', error)
    return null
  } finally {
    preview?.destroy()
  }
}
