import type { Project } from '@/model'
import { parseMessage, type Message } from './messages'
import { buildPlayerState, playerStateKey, type PlayerState } from './playerState'
import type { Transport } from './transport'

export const PUBLISH_DEBOUNCE_MS = 100

export interface PublisherDeps {
  transport: Transport
  getProject: () => Project | null
  /** Scene the players are shown (the GM's choice or the active scene). */
  getSceneId: () => string | null
  isFrozen: () => boolean
  /** Is anybody connected? (No players = nothing is built.) */
  hasPlayers: () => boolean
  debounceMs?: number
}

/**
 * GM side of the presentation. Builds the filtered PlayerState (the only thing that ever leaves
 * the GM window), debounced, only when it really changed, never while frozen, and answers
 * hello / requestState at once.
 */
export class Publisher {
  private timer: ReturnType<typeof setTimeout> | null = null
  private lastKey: string | null = null
  private lastState: PlayerState | null = null
  private disposed = false
  private readonly debounceMs: number
  private readonly deps: PublisherDeps

  constructor(deps: PublisherDeps) {
    this.deps = deps
    this.debounceMs = deps.debounceMs ?? PUBLISH_DEBOUNCE_MS
  }

  private send(message: Message, to?: string): void {
    this.deps.transport.send(message, to)
  }

  private build(): PlayerState | null {
    const project = this.deps.getProject()
    const sceneId = this.deps.getSceneId()
    return project && sceneId ? buildPlayerState(project, sceneId) : null
  }

  /** Something may have changed: publish after the debounce. */
  notify(): void {
    if (this.disposed || this.deps.isFrozen() || !this.deps.hasPlayers()) return
    if (this.timer !== null) return
    this.timer = setTimeout(() => {
      this.timer = null
      this.flush()
    }, this.debounceMs)
  }

  private flush(): void {
    if (this.disposed || this.deps.isFrozen() || !this.deps.hasPlayers()) return
    const state = this.build()
    if (!state) return
    const key = playerStateKey(state)
    if (key === this.lastKey) return
    this.lastKey = key
    this.lastState = state
    this.send({ t: 'state', state })
  }

  /** Freeze / unfreeze: the players are told; on unfreeze the current picture goes out. */
  setFrozen(frozen: boolean): void {
    if (this.disposed) return
    this.send({ t: 'freeze', frozen })
    if (!frozen) this.flush()
  }

  /**
   * Handles a raw message from a player (`from` = its relay client id: the answer goes to that
   * player only). Returns true when it was answered with a state.
   */
  handle(raw: unknown, from?: string): boolean {
    if (this.disposed) return false
    const msg = parseMessage(raw)
    if (!msg || (msg.t !== 'hello' && msg.t !== 'requestState')) return false
    if (this.deps.isFrozen()) {
      // the frozen picture is the last one published
      this.send({ t: 'freeze', frozen: true }, from)
      if (this.lastState) this.send({ t: 'state', state: this.lastState }, from)
      return this.lastState !== null
    }
    const state = this.build()
    if (!state) return false
    this.lastKey = playerStateKey(state)
    this.lastState = state
    this.send({ t: 'freeze', frozen: false }, from)
    this.send({ t: 'state', state }, from)
    return true
  }

  dispose(): void {
    this.disposed = true
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
  }
}
