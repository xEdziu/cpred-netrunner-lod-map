import { useEffect, useRef } from 'react'
import type Konva from 'konva'
import { Layer, Shape } from 'react-konva'
import { withAlpha } from '../map/canvasColors'
import { LASER_TTL_MS, cursorVisible, usePresenceStore, type LaserTrail, type PeerState } from './presenceStore'

const FONT = "600 11px 'Jost Variable', Jost, sans-serif"
const INK = '#14100f'

function drawCursor(c: CanvasRenderingContext2D, peer: PeerState, k: number): void {
  if (!peer.cursor) return
  c.save()
  c.translate(peer.cursor.x, peer.cursor.y)
  c.scale(k, k)
  c.beginPath()
  c.moveTo(0, 0)
  c.lineTo(0, 15)
  c.lineTo(4, 11.5)
  c.lineTo(7.5, 18)
  c.lineTo(10, 16.8)
  c.lineTo(6.6, 10.5)
  c.lineTo(11.5, 10.5)
  c.closePath()
  c.fillStyle = peer.color
  c.strokeStyle = INK
  c.lineWidth = 1.2
  c.lineJoin = 'round'
  c.fill()
  c.stroke()
  c.font = FONT
  const width = c.measureText(peer.name).width
  c.fillStyle = peer.color
  c.fillRect(12, 14, width + 8, 16)
  c.fillStyle = INK
  c.textBaseline = 'middle'
  c.fillText(peer.name, 16, 22.5)
  c.restore()
}

function drawViewport(c: CanvasRenderingContext2D, peer: PeerState, k: number): void {
  const box = peer.viewport
  if (!box) return
  c.save()
  c.strokeStyle = peer.color
  c.lineWidth = 1.5 * k
  c.setLineDash([6 * k, 4 * k])
  c.strokeRect(box.minX, box.minY, box.maxX - box.minX, box.maxY - box.minY)
  c.setLineDash([])
  c.translate(box.minX, box.minY)
  c.scale(k, k)
  c.font = FONT
  const width = c.measureText(peer.name).width
  c.fillStyle = peer.color
  c.fillRect(0, -16, width + 8, 16)
  c.fillStyle = INK
  c.textBaseline = 'middle'
  c.fillText(peer.name, 4, -7.5)
  c.restore()
}

function drawLaser(c: CanvasRenderingContext2D, trail: LaserTrail, color: string, k: number, now: number): void {
  c.save()
  c.lineCap = 'round'
  c.lineJoin = 'round'
  for (const stroke of trail.strokes) {
    for (let i = 1; i < stroke.length; i++) {
      const age = now - stroke[i].t
      if (age >= LASER_TTL_MS) continue
      const a = 1 - age / LASER_TTL_MS
      c.beginPath()
      c.moveTo(stroke[i - 1].x, stroke[i - 1].y)
      c.lineTo(stroke[i].x, stroke[i].y)
      c.strokeStyle = withAlpha(color, 0.25 * a)
      c.lineWidth = 9 * k
      c.stroke()
      c.strokeStyle = withAlpha(color, a)
      c.lineWidth = 3 * k
      c.stroke()
    }
    const head = stroke[stroke.length - 1]
    if (head && now - head.t < LASER_TTL_MS * 0.4) {
      c.beginPath()
      c.arc(head.x, head.y, 5 * k, 0, Math.PI * 2)
      c.fillStyle = withAlpha(color, 0.9)
      c.fill()
    }
  }
  c.restore()
}

interface PresenceLayerProps {
  /** Peer id of this window (its own cursor is not drawn; its own laser is). */
  selfId: string
  sceneId: string
  /** GM: dashed rectangles of the players' viewports. */
  showViewports?: boolean
}

/**
 * Other people's cursors (colour + name), viewport rectangles (GM) and laser trails, drawn in
 * world coordinates but constant on screen. Redraws on presence changes and every frame while a
 * laser is fading.
 */
export function PresenceLayer({ selfId, sceneId, showViewports = false }: PresenceLayerProps) {
  const layerRef = useRef<Konva.Layer>(null)

  useEffect(() => {
    let frame = 0
    const draw = () => layerRef.current?.batchDraw()
    const tick = () => {
      const { lasers } = usePresenceStore.getState()
      if (Object.keys(lasers).length > 0) draw()
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    const unsubscribe = usePresenceStore.subscribe(draw)
    return () => {
      cancelAnimationFrame(frame)
      unsubscribe()
    }
  }, [])

  return (
    <Layer ref={layerRef} listening={false}>
      <Shape
        listening={false}
        sceneFunc={(ctx, shape) => {
          const stage = shape.getStage()
          if (!stage) return
          const c = ctx._context
          const k = 1 / stage.scaleX()
          const now = Date.now()
          const { peers, lasers } = usePresenceStore.getState()
          if (showViewports) {
            for (const peer of Object.values(peers)) {
              if (peer.role === 'player' && peer.id !== selfId && peer.view === 'map' && peer.sceneId === sceneId) drawViewport(c, peer, k)
            }
          }
          for (const [id, trail] of Object.entries(lasers)) {
            const peer = peers[id]
            if (peer && (peer.id === selfId || (peer.view === 'map' && peer.sceneId === sceneId))) drawLaser(c, trail, peer.color, k, now)
          }
          for (const peer of Object.values(peers)) {
            if (cursorVisible(peer, selfId, sceneId, now)) drawCursor(c, peer, k)
          }
        }}
      />
    </Layer>
  )
}
