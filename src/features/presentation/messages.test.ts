import { describe, expect, it } from 'vitest'
import { createProject } from '@/model'
import { LASER_BATCH_MAX, PLAYER_COLORS, cleanName, parseMessage } from './messages'
import { buildPlayerState } from './playerState'

const peer = { id: 'p1', name: 'Kasia', color: '#E4572E', role: 'player' as const }

describe('message schemas', () => {
  it('accepts every well-formed message', () => {
    const project = createProject('X')
    const state = buildPlayerState(project, project.activeSceneId)
    const good: unknown[] = [
      { t: 'hello', peer, view: 'map' },
      { t: 'presence', peer, view: 'net', sceneId: null },
      { t: 'presence', peer, view: 'combat', sceneId: 's1' },
      { t: 'requestState', peerId: 'p1' },
      { t: 'bye', peerId: 'p1' },
      { t: 'state', state },
      { t: 'freeze', frozen: true },
      { t: 'cursor', peerId: 'p1', at: { x: 1.5, y: -2 } },
      { t: 'cursor', peerId: 'p1', at: null },
      { t: 'viewport', peerId: 'p1', box: { minX: 0, minY: 0, maxX: 10, maxY: 8 } },
      { t: 'laser', peerId: 'p1', points: [0, 0, 1, 1], reset: true },
    ]
    for (const message of good) expect(parseMessage(message), JSON.stringify(message).slice(0, 60)).not.toBeNull()
  })

  it('rejects junk', () => {
    const bad: unknown[] = [
      null,
      undefined,
      42,
      'hello',
      [],
      {},
      { t: 'nope' },
      { t: 'hello', peer, view: 'map', extra: 1 },
      { t: 'hello', peer: { ...peer, color: 'red' }, view: 'map' },
      { t: 'hello', peer: { ...peer, name: '' }, view: 'map' },
      { t: 'hello', peer: { ...peer, name: 'x'.repeat(25) }, view: 'map' },
      { t: 'hello', peer: { ...peer, role: 'admin' }, view: 'map' },
      { t: 'hello', peer, view: 'cyberdeck' },
      { t: 'state', state: { v: 1 } },
      { t: 'state', state: null },
      { t: 'freeze', frozen: 'yes' },
      { t: 'cursor', peerId: 'p1', at: { x: Number.NaN, y: 0 } },
      { t: 'cursor', peerId: 'p1', at: { x: 'a', y: 0 } },
      { t: 'viewport', peerId: 'p1', box: { minX: 0 } },
      { t: 'laser', peerId: 'p1', points: [1, 2, 3], reset: false },
      { t: 'laser', peerId: 'p1', points: new Array(LASER_BATCH_MAX + 2).fill(0), reset: false },
      { t: 'laser', peerId: 'p1', points: [0, 0], reset: 'no' },
    ]
    for (const message of bad) expect(parseMessage(message), JSON.stringify(message)).toBeNull()
  })

  it('trims and limits names', () => {
    expect(cleanName('  Kasia  ')).toBe('Kasia')
    expect(cleanName('x'.repeat(40))).toHaveLength(24)
  })

  it('offers 8 distinct player colours that avoid the NET blue and the ICE yellow', () => {
    expect(new Set(PLAYER_COLORS).size).toBe(8)
    expect(PLAYER_COLORS).not.toContain('#7FB0DC')
    expect(PLAYER_COLORS).not.toContain('#2F6FA8')
    expect(PLAYER_COLORS).not.toContain('#D8F858')
  })
})
