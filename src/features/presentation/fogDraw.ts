import type Konva from 'konva'
import { PX_PER_METER, visibleWorldBox } from '../map/geometry'
import { polygonBox, strokeHatch, tracePolygon } from '../map/sight/draw'
import { ringToPoints } from './fogGeometry'
import type { PlayerFog } from './playerState'

/** Darkness the players see outside the visible region (nearly opaque: nothing there is theirs). */
const PLAYER_FOG = 'rgba(8, 6, 6, 0.96)'
/** Darkness of the GM's overlay preview (the map stays readable underneath). */
const PREVIEW_FOG = 'rgba(8, 6, 6, 0.72)'
const HATCH = 'rgba(201, 162, 39, 0.45)'

export type FogTone = 'player' | 'preview'

/**
 * Fog of war on its own layer canvas: a dark sheet over the visible world, the visible rings cut
 * out of it (destination-out), the GM-hidden rings darkened again. In the preview the dark area is
 * hatched so it reads as "the players do not see this".
 */
export function drawPlayerFog(
  ctx: Konva.Context,
  stage: Konva.Stage,
  fog: PlayerFog,
  tone: FogTone,
): void {
  const c = ctx._context
  const scale = stage.scaleX()
  const box = visibleWorldBox(
    { x: stage.x(), y: stage.y(), zoom: scale / PX_PER_METER },
    { width: stage.width(), height: stage.height() },
  )
  const pad = 2
  const x = box.minX - pad
  const y = box.minY - pad
  const w = box.maxX - box.minX + pad * 2
  const h = box.maxY - box.minY + pad * 2
  const color = tone === 'player' ? PLAYER_FOG : PREVIEW_FOG
  const hatch = tone === 'preview'
  const world = { minX: x, minY: y, maxX: x + w, maxY: y + h }

  c.save()
  c.fillStyle = color
  c.fillRect(x, y, w, h)
  if (hatch) strokeHatch(c, world, HATCH, 0.06)
  c.globalCompositeOperation = 'destination-out'
  c.fillStyle = '#000'
  for (const ring of fog.adds) {
    c.beginPath()
    tracePolygon(c, ringToPoints(ring))
    c.fill()
  }
  c.globalCompositeOperation = 'source-over'
  for (const ring of fog.hides) {
    const points = ringToPoints(ring)
    c.save()
    c.beginPath()
    tracePolygon(c, points)
    c.clip()
    c.fillStyle = color
    c.fillRect(x, y, w, h)
    if (hatch) strokeHatch(c, polygonBox(points), HATCH, 0.06)
    c.restore()
  }
  c.restore()
}

