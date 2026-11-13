import type { BBox } from '../map/geometry'
import { LASER_BATCH_MAX, type Message, type Peer, type PresenceView } from './messages'
import { POINTER_THROTTLE_MS, throttle } from './throttle'
import type { Transport } from './transport'

/**
 * Outgoing side of the presence of one peer (player or GM): cursor, viewport and laser go out
 * throttled to ~20/s, the rest immediately. Ephemeral: nothing here is ever saved.
 */
export class PresenceSender {
  private laserBuffer: number[] = []
  private laserReset = true
  private readonly sendCursor: (at: { x: number; y: number } | null) => void
  private readonly sendViewport: (box: BBox) => void
  private readonly flushLaser: () => void

  private readonly transport: Transport
  readonly peer: Peer

  constructor(transport: Transport, peer: Peer, throttleMs: number = POINTER_THROTTLE_MS) {
    this.transport = transport
    this.peer = peer
    this.sendCursor = throttle((at) => this.post({ t: 'cursor', peerId: peer.id, at }), throttleMs)
    this.sendViewport = throttle((box) => this.post({ t: 'viewport', peerId: peer.id, box }), throttleMs)
    this.flushLaser = throttle(() => this.drainLaser(), throttleMs)
  }

  private post(message: Message): void {
    this.transport.send(message)
  }

  hello(view: PresenceView): void {
    this.post({ t: 'hello', peer: this.peer, view })
  }

  presence(view: PresenceView, sceneId: string | null): void {
    this.post({ t: 'presence', peer: this.peer, view, sceneId })
  }

  requestState(): void {
    this.post({ t: 'requestState', peerId: this.peer.id })
  }

  bye(): void {
    this.post({ t: 'bye', peerId: this.peer.id })
  }

  cursor(at: { x: number; y: number } | null): void {
    this.sendCursor(at)
  }

  viewport(box: BBox): void {
    this.sendViewport(box)
  }

  /** Adds a point to the current laser stroke (sent in batches). */
  laserPoint(x: number, y: number): void {
    this.laserBuffer.push(x, y)
    this.flushLaser()
  }

  /** Ends the stroke: the next point starts a new one. */
  laserEnd(): void {
    this.drainLaser()
    this.laserReset = true
  }

  private drainLaser(): void {
    while (this.laserBuffer.length > 0) {
      const points = this.laserBuffer.splice(0, LASER_BATCH_MAX)
      this.post({ t: 'laser', peerId: this.peer.id, points, reset: this.laserReset })
      this.laserReset = false
    }
  }
}
