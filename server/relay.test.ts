// @vitest-environment node
import { createServer, request, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import WebSocket from 'ws'
import { newRelaySecret, type ServerMessage } from '../src/shared/relayProtocol.ts'
import { createApp } from './app.ts'
import type { RelayOptions } from './relay.ts'

let app: ReturnType<typeof createApp>
let port: number
const open: WebSocket[] = []

async function start(relay: RelayOptions = {}, extra: { tunnelMetricsUrl?: string; maxSockets?: number } = {}) {
  app = createApp({ version: '9.9.9', relay, ...extra })
  await new Promise<void>((r) => app.server.listen(0, '127.0.0.1', r))
  port = (app.server.address() as AddressInfo).port
}
afterEach(() => {
  for (const ws of open) ws.terminate()
  open.length = 0
  app?.close()
})

type Conn = {
  ws: WebSocket
  msgs: ServerMessage[]
  closed: Promise<number>
  next: (pred?: (m: ServerMessage) => boolean) => Promise<ServerMessage>
  send: (m: unknown) => void
}
async function connect(first?: unknown): Promise<Conn> {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`)
  open.push(ws)
  const msgs: ServerMessage[] = []
  const waiters: (() => void)[] = []
  ws.on('message', (d) => {
    msgs.push(JSON.parse(d.toString()))
    waiters.splice(0).forEach((w) => w())
  })
  const closed = new Promise<number>((r) => ws.on('close', (code) => r(code)))
  await new Promise((r, j) => {
    ws.on('open', r)
    ws.on('error', j)
  })
  const c: Conn = {
    ws,
    msgs,
    closed,
    send: (m) => ws.send(typeof m === 'string' ? m : JSON.stringify(m)),
    next: async (pred = () => true) => {
      for (;;) {
        const i = msgs.findIndex(pred)
        if (i >= 0) return msgs.splice(i, 1)[0]!
        await Promise.race([
          new Promise<void>((r) => waiters.push(r)),
          new Promise<void>((_, j) => setTimeout(() => j(new Error('timeout waiting for message')), 3000)),
        ])
      }
    },
  }
  if (first) c.send(first)
  return c
}
const settle = () => new Promise((r) => setTimeout(r, 100))

const room = newRelaySecret()
const gmKey = newRelaySecret()
const joinGm = (r = room, k = gmKey) => connect({ t: 'join', room: r, role: 'gm', gmKey: k })
const joinPlayer = (r = room) => connect({ t: 'join', room: r, role: 'player' })
async function joined(c: Conn) {
  const m = await c.next()
  if (m.t !== 'joined') throw new Error(`expected joined, got ${m.t}`)
  return m.clientId
}

describe('relay', () => {
  beforeEach(() => start())

  it('creates a room on first GM join and joins players', async () => {
    const gm = await joinGm()
    expect(await gm.next()).toMatchObject({ t: 'joined', role: 'gm' })
    const p = await joinPlayer()
    expect(await p.next()).toMatchObject({ t: 'joined', role: 'player' })
  })

  it('GM broadcasts to players only, with from', async () => {
    const gm = await joinGm()
    const gmId = await joined(gm)
    const p1 = await joinPlayer()
    const p2 = await joinPlayer()
    await joined(p1)
    await joined(p2)
    gm.send({ t: 'msg', payload: { hello: 1 } })
    expect(await p1.next()).toEqual({ t: 'msg', from: gmId, payload: { hello: 1 } })
    expect(await p2.next()).toEqual({ t: 'msg', from: gmId, payload: { hello: 1 } })
    await settle()
    expect(gm.msgs).toHaveLength(0)
  })

  it('GM can target one client with to', async () => {
    const gm = await joinGm()
    await joined(gm)
    const p1 = await joinPlayer()
    const p2 = await joinPlayer()
    const id1 = await joined(p1)
    await joined(p2)
    gm.send({ t: 'msg', to: id1, payload: 'only-you' })
    expect(await p1.next()).toMatchObject({ t: 'msg', payload: 'only-you' })
    await settle()
    expect(p2.msgs).toHaveLength(0)
  })

  it('player messages go to GMs and other players, not back to sender', async () => {
    const gm = await joinGm()
    await joined(gm)
    const p1 = await joinPlayer()
    const p2 = await joinPlayer()
    const id1 = await joined(p1)
    await joined(p2)
    p1.send({ t: 'msg', payload: { cursor: [1, 2] } })
    const expected = { t: 'msg', from: id1, payload: { cursor: [1, 2] } }
    expect(await gm.next()).toEqual(expected)
    expect(await p2.next()).toEqual(expected)
    await settle()
    expect(p1.msgs).toHaveLength(0)
  })

  it('players cannot target a client with to', async () => {
    const gm = await joinGm()
    await joined(gm)
    const p = await joinPlayer()
    const pid = await joined(p)
    p.send({ t: 'msg', to: pid, payload: 1 })
    expect(await p.next()).toEqual({ t: 'error', code: 'bad-message' })
    await settle()
    expect(gm.msgs).toHaveLength(0)
  })

  it('rejects a second GM with the wrong key but accepts the right one', async () => {
    const gm = await joinGm()
    await joined(gm)
    const bad = await joinGm(room, newRelaySecret())
    expect(await bad.next()).toEqual({ t: 'error', code: 'bad-key' })
    expect(await bad.closed).toBe(1008)
    const again = await joinGm()
    expect(await again.next()).toMatchObject({ t: 'joined', role: 'gm' })
  })

  it('rejects a player for an unknown room', async () => {
    const p = await joinPlayer(newRelaySecret())
    expect(await p.next()).toEqual({ t: 'error', code: 'room-not-found' })
    expect(await p.closed).toBe(1008)
  })

  it('rejects junk first frames, oversized join and binary frames', async () => {
    const a = await connect('not json')
    expect(await a.next()).toEqual({ t: 'error', code: 'bad-message' })
    expect(await a.closed).toBe(1008)
    const b = await connect({ t: 'msg', payload: 1 }) // msg before join
    expect(await b.next()).toEqual({ t: 'error', code: 'bad-message' })
    const c = await connect('x'.repeat(2000))
    expect(await c.closed).toBe(1009)
    const d = await connect()
    d.ws.send(Buffer.from([1, 2, 3]))
    expect(await d.closed).toBe(1003)
  })

  it('rejects a second join and invalid frames after join', async () => {
    const gm = await joinGm()
    await joined(gm)
    gm.send({ t: 'join', room, role: 'gm', gmKey })
    expect(await gm.next()).toEqual({ t: 'error', code: 'bad-message' })
    gm.send({ t: 'msg' })
    expect(await gm.next()).toEqual({ t: 'error', code: 'bad-message' })
  })

  it('limits payload size per role', async () => {
    const gm = await joinGm()
    await joined(gm)
    const p = await joinPlayer()
    await joined(p)
    const big = 'x'.repeat(1_000_000)
    gm.send({ t: 'msg', payload: big }) // GM may send large frames
    expect(await p.next()).toMatchObject({ t: 'msg', payload: big })
    p.send({ t: 'msg', payload: 'y'.repeat(9000) }) // player limited to 8 KiB
    expect(await p.next()).toEqual({ t: 'error', code: 'too-large' })
    await settle()
    expect(gm.msgs).toHaveLength(0)
    p.send({ t: 'msg', payload: 'ok' })
    expect(await gm.next()).toMatchObject({ payload: 'ok' })
  })

  it('drops excess player messages and closes persistent abusers', async () => {
    const gm = await joinGm()
    await joined(gm)
    const p = await joinPlayer()
    await joined(p)
    for (let i = 0; i < 80; i++) p.send({ t: 'msg', payload: i })
    await settle()
    expect(gm.msgs.length).toBeGreaterThanOrEqual(40)
    expect(gm.msgs.length).toBeLessThan(60)
    for (let i = 0; i < 400; i++) p.send({ t: 'msg', payload: i })
    expect(await p.closed).toBe(1008)
  })

  it('emits peer-left and gm-left', async () => {
    const gm = await joinGm()
    await joined(gm)
    const gm2 = await joinGm()
    await joined(gm2)
    const p = await joinPlayer()
    const pid = await joined(p)
    p.ws.close()
    expect(await gm.next((m) => m.t === 'peer-left')).toEqual({ t: 'peer-left', clientId: pid })
    const p2 = await joinPlayer()
    await joined(p2)
    gm.ws.close()
    await p2.next((m) => m.t === 'peer-left')
    await settle()
    expect(p2.msgs.some((m) => m.t === 'gm-left')).toBe(false) // another GM is still there
    gm2.ws.close()
    expect(await p2.next((m) => m.t === 'gm-left')).toEqual({ t: 'gm-left' })
  })

  it('does not relay across rooms', async () => {
    const gm = await joinGm()
    await joined(gm)
    const otherRoom = newRelaySecret()
    const gmB = await joinGm(otherRoom, newRelaySecret())
    await joined(gmB)
    const pB = await joinPlayer(otherRoom)
    await joined(pB)
    gm.send({ t: 'msg', payload: 'secret' })
    await settle()
    expect(pB.msgs).toHaveLength(0)
  })
})

describe('relay limits', () => {
  it('caps clients per room and rooms', async () => {
    await start({ maxClientsPerRoom: 2, maxRooms: 1 })
    const gm = await joinGm()
    await joined(gm)
    const p = await joinPlayer()
    await joined(p)
    const extra = await joinPlayer()
    expect(await extra.next()).toEqual({ t: 'error', code: 'room-full' })
    const other = await joinGm(newRelaySecret(), newRelaySecret())
    expect(await other.next()).toEqual({ t: 'error', code: 'server-full' })
  })

  it('deletes empty rooms after the grace period', async () => {
    await start({ roomGraceMs: 150 })
    const gm = await joinGm()
    await joined(gm)
    gm.ws.close()
    await settle()
    const rejoin = await joinPlayer() // still within grace
    expect(await rejoin.next()).toMatchObject({ t: 'joined' })
    rejoin.ws.close()
    await new Promise((r) => setTimeout(r, 400))
    const late = await joinPlayer()
    expect(await late.next()).toEqual({ t: 'error', code: 'room-not-found' })
  })

  it('closes sockets that never join', async () => {
    await start({ joinTimeoutMs: 100 })
    const c = await connect()
    expect(await c.closed).toBe(1008)
  })

  it('keeps healthy sockets alive across heartbeat pings', async () => {
    await start({ pingIntervalMs: 50 })
    const gm = await joinGm()
    await joined(gm)
    await new Promise((r) => setTimeout(r, 300))
    expect(gm.ws.readyState).toBe(WebSocket.OPEN)
  })

  it('refuses upgrades beyond maxSockets and on other paths', async () => {
    await start({}, { maxSockets: 1 })
    await connect()
    await expect(connect()).rejects.toBeTruthy()
    const bad = new WebSocket(`ws://127.0.0.1:${port}/other`)
    open.push(bad)
    await expect(new Promise((r, j) => (bad.on('open', r), bad.on('error', j)))).rejects.toBeTruthy()
  })
})

describe('/api/info', () => {
  let fake: Server
  let fakePort: number
  let hits = 0
  let body = '{"hostname":"abc-def.trycloudflare.com"}'
  beforeEach(async () => {
    hits = 0
    body = '{"hostname":"abc-def.trycloudflare.com"}'
    fake = createServer((req, res) => {
      hits++
      if (req.url === '/quicktunnel') res.end(body)
      else res.writeHead(404).end()
    })
    await new Promise<void>((r) => fake.listen(0, '127.0.0.1', r))
    fakePort = (fake.address() as AddressInfo).port
  })
  afterEach(() => fake.close())

  it('returns version and null tunnel when not configured', async () => {
    await start()
    const res = await fetch(`http://127.0.0.1:${port}/api/info`)
    expect(await res.json()).toMatchObject({ version: '9.9.9', tunnelUrl: null })
    expect(res.headers.get('cache-control')).toBe('no-store')
  })

  it('reports LAN_URL addresses, using them verbatim', async () => {
    app = createApp({ version: '9.9.9', lanUrlEnv: 'http://192.168.1.20:8080/, http://10.0.0.5:8080, nonsense' })
    await new Promise<void>((r) => app.server.listen(0, '127.0.0.1', r))
    port = (app.server.address() as AddressInfo).port
    const info = (await (await fetch(`http://127.0.0.1:${port}/api/info`)).json()) as { lanUrls: string[] }
    expect(info.lanUrls).toEqual(['http://192.168.1.20:8080', 'http://10.0.0.5:8080'])
  })

  it('falls back to the machine interfaces and honours the Host header port (dev proxy)', async () => {
    await start()
    const body = await new Promise<string>((resolve, reject) => {
      request({ host: '127.0.0.1', port, path: '/api/info', headers: { Host: 'x:5173' } }, (res) => {
        let text = ''
        res.on('data', (c) => (text += c))
        res.on('end', () => resolve(text))
      })
        .on('error', reject)
        .end()
    })
    const info = JSON.parse(body) as { lanUrls: string[] }
    for (const u of info.lanUrls) expect(u).toMatch(/^http:\/\/\d+\.\d+\.\d+\.\d+:5173$/)
  })

  it('reads and caches the tunnel hostname', async () => {
    await start({}, { tunnelMetricsUrl: `http://127.0.0.1:${fakePort}` })
    const url = `http://127.0.0.1:${port}/api/info`
    expect(await (await fetch(url)).json()).toMatchObject({ version: '9.9.9', tunnelUrl: 'https://abc-def.trycloudflare.com' })
    await fetch(url)
    expect(hits).toBe(1)
  })

  it('returns null on bad metrics output or unreachable endpoint', async () => {
    body = '{"hostname":"evil.com/<script>"}'
    await start({}, { tunnelMetricsUrl: `http://127.0.0.1:${fakePort}` })
    expect(await (await fetch(`http://127.0.0.1:${port}/api/info`)).json()).toMatchObject({ version: '9.9.9', tunnelUrl: null })
    app.close()
    await start({}, { tunnelMetricsUrl: 'http://127.0.0.1:1' })
    expect(await (await fetch(`http://127.0.0.1:${port}/api/info`)).json()).toMatchObject({ version: '9.9.9', tunnelUrl: null })
  })
})
