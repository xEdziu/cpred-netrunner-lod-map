// @vitest-environment node
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import WebSocket from 'ws'
import { newRelaySecret } from '../../shared/relayProtocol'
import { createApp } from '../../../server/app.ts'
import { createRelayTransport, type RelayStatus, type RelayTransport, type SocketLike } from './relayTransport'

let app: ReturnType<typeof createApp> | null = null
let port = 0
const made: RelayTransport[] = []
const raw: WebSocket[] = []

async function start(listenPort = 0) {
  const a = createApp({ version: 't' })
  app = a
  await new Promise<void>((r) => a.server.listen(listenPort, '127.0.0.1', r))
  port = (a.server.address() as AddressInfo).port
}
const stopServer = () => {
  app?.close()
  app = null
}
afterEach(() => {
  made.forEach((t) => t.close())
  made.length = 0
  raw.forEach((w) => w.terminate())
  raw.length = 0
  stopServer()
})

const factory = (url: string) => {
  const ws = new WebSocket(url)
  raw.push(ws)
  return ws as unknown as SocketLike
}
function make(room: string, role: 'gm' | 'player', gmKey?: string) {
  const t = createRelayTransport({
    url: `ws://127.0.0.1:${port}/ws`,
    room,
    role,
    gmKey,
    socketFactory: factory,
    backoff: { minMs: 30, maxMs: 100 },
  })
  made.push(t)
  const statuses: RelayStatus[] = []
  t.onStatus((s) => statuses.push(s))
  const received: { raw: unknown; from?: string }[] = []
  t.subscribe((r, meta) => received.push({ raw: r, from: meta?.from }))
  return { t, statuses, received }
}
const until = async (cond: () => boolean, ms = 3000) => {
  const end = Date.now() + ms
  while (!cond()) {
    if (Date.now() > end) throw new Error('timeout')
    await new Promise((r) => setTimeout(r, 10))
  }
}
const open = (t: RelayTransport) => until(() => t.getStatus() === 'open')

describe('relay transport', () => {
  it('joins, relays GM to players and answers one player by client id', async () => {
    await start()
    const room = newRelaySecret()
    const gm = make(room, 'gm', newRelaySecret())
    await open(gm.t)
    const a = make(room, 'player')
    const b = make(room, 'player')
    await Promise.all([open(a.t), open(b.t)])

    gm.t.send({ t: 'freeze', frozen: true })
    await until(() => a.received.length === 1 && b.received.length === 1)
    expect(a.received[0]?.raw).toEqual({ t: 'freeze', frozen: true })

    a.t.send({ t: 'hello', n: 1 })
    await until(() => gm.received.length === 1)
    const from = gm.received[0]?.from
    expect(from).toBeTruthy()
    gm.t.send({ t: 'freeze', frozen: false }, from)
    await until(() => a.received.length === 2)
    await new Promise((r) => setTimeout(r, 80))
    // b saw a's hello (players hear each other) and the broadcast, but not the targeted answer
    expect(b.received.filter((m) => (m.raw as { t: string }).t === 'freeze')).toHaveLength(1)
  })

  it('tells the GM when a player leaves and the players when the GM leaves', async () => {
    await start()
    const room = newRelaySecret()
    const gm = make(room, 'gm', newRelaySecret())
    await open(gm.t)
    const left: string[] = []
    gm.t.onPeerLeft((c) => left.push(c))
    const p = make(room, 'player')
    await open(p.t)
    let gmLeft = 0
    p.t.onGmLeft(() => gmLeft++)
    p.t.send({ t: 'x' })
    await until(() => gm.received.length === 1)
    const id = gm.received[0]?.from
    gm.t.close()
    await until(() => gmLeft === 1)

    const gm2 = make(room, 'gm', newRelaySecret())
    await until(() => gm2.t.getError() === 'bad-key') // the room outlives its GM, the key does not change
    const q = make(room, 'player')
    q.t.onPeerLeft(() => undefined)
    await open(q.t)
    p.t.close()
    expect(id).toBeTruthy()
    expect(left).toEqual([]) // gm.t was closed, its listeners are gone
  })

  it('surfaces the peer-left of a player to the GM', async () => {
    await start()
    const room = newRelaySecret()
    const gm = make(room, 'gm', newRelaySecret())
    await open(gm.t)
    const left: string[] = []
    gm.t.onPeerLeft((c) => left.push(c))
    const p = make(room, 'player')
    await open(p.t)
    p.t.send({ t: 'x' })
    await until(() => gm.received.length === 1)
    p.t.close()
    await until(() => left.length === 1)
    expect(left[0]).toBe(gm.received[0]?.from)
  })

  it('maps server error codes and keeps retrying', async () => {
    await start()
    const p = make(newRelaySecret(), 'player')
    await until(() => p.t.getError() === 'room-not-found')
    await until(() => p.statuses.filter((s) => s === 'closed').length >= 2)
  })

  it('reconnects after the server restarts and rejoins', async () => {
    await start()
    const room = newRelaySecret()
    const gm = make(room, 'gm', newRelaySecret())
    await open(gm.t)
    const first = port
    stopServer()
    await until(() => gm.t.getStatus() !== 'open')
    gm.t.send({ t: 'dropped' }) // nothing is queued while down
    await start(first)
    await open(gm.t)
    expect(gm.statuses).toContain('closed')
    const p = make(room, 'player')
    await open(p.t)
    gm.t.send({ t: 'back' })
    await until(() => p.received.length === 1)
    expect(p.received[0]?.raw).toEqual({ t: 'back' })
  })

  it('ignores junk frames from the server', () => {
    const stub: SocketLike = { readyState: 1, onopen: null, onmessage: null, onclose: null, onerror: null, send() {}, close() {} }
    const t = createRelayTransport({ url: 'ws://x/ws', room: 'r', role: 'player', socketFactory: () => stub })
    made.push(t)
    const got: unknown[] = []
    t.subscribe((r) => got.push(r))
    stub.onopen?.({})
    for (const junk of ['not json', '{"t":"nope"}', '{"t":"msg"}', '{"t":"error","code":"zzz"}', '{"t":"msg","from":"a"}'])
      stub.onmessage?.({ data: junk })
    stub.onmessage?.({ data: new ArrayBuffer(2) })
    expect(got).toEqual([])
    expect(t.getStatus()).toBe('connecting')
    stub.onmessage?.({ data: JSON.stringify({ t: 'joined', clientId: 'c', role: 'player' }) })
    stub.onmessage?.({ data: JSON.stringify({ t: 'msg', from: 'g', payload: { ok: 1 } }) })
    expect(t.getStatus()).toBe('open')
    expect(got).toEqual([{ ok: 1 }])
  })

  it('is unavailable when no socket can be created', () => {
    const t = createRelayTransport({
      url: 'ws://x',
      room: 'r',
      role: 'player',
      socketFactory: () => {
        throw new Error('no')
      },
    })
    expect(t.getStatus()).toBe('unavailable')
    t.close()
  })
})
