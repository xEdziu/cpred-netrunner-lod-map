import type { BBox, Point } from '../geometry'
import { hatchLines } from '../areas'

/** Colour of cover zones (partially visible): the cover yellow already used for areas. */
export const COVER_YELLOW = '#C9A227'

/** Adds the closed polygon to the current path of a canvas context. */
export function tracePolygon(c: CanvasRenderingContext2D, pts: readonly Point[]): void {
  if (pts.length === 0) return
  c.moveTo(pts[0].x, pts[0].y)
  for (let i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y)
  c.closePath()
}

export function polygonBox(pts: readonly Point[]): BBox {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of pts) {
    if (p.x < minX) minX = p.x
    if (p.x > maxX) maxX = p.x
    if (p.y < minY) minY = p.y
    if (p.y > maxY) maxY = p.y
  }
  return { minX, minY, maxX, maxY }
}

/** Strokes diagonal hatching over `box` into the current clip. */
export function strokeHatch(c: CanvasRenderingContext2D, box: BBox, color: string, widthM = 0.05): void {
  c.beginPath()
  for (const l of hatchLines(box)) {
    c.moveTo(l.x1, l.y1)
    c.lineTo(l.x2, l.y2)
  }
  c.strokeStyle = color
  c.lineWidth = widthM
  c.stroke()
}
