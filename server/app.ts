// HTTP server: static dist/ + GET /api/info + WebSocket relay on /ws.
import { createServer, type Server } from 'node:http'
import { WebSocketServer } from 'ws'
import { z } from 'zod'
import { RELAY_LIMITS, type RelayInfo } from '../src/shared/relayProtocol.ts'
import { lanUrls } from './lan.ts'
import { createRelay, type RelayOptions } from './relay.ts'
import { SECURITY_HEADERS, createStaticHandler } from './static.ts'

export type AppOptions = {
  /** Directory with the Vite build; omit for relay-only mode (no static files). */
  distDir?: string
  version: string
  /** cloudflared metrics base URL, e.g. http://tunnel:2000 */
  tunnelMetricsUrl?: string
  relay?: RelayOptions
  /** Overrides `process.env.LAN_URL` (comma-separated player base URLs). */
  lanUrlEnv?: string
  /** Cap on simultaneous sockets (incl. ones that never join). */
  maxSockets?: number
}

const TUNNEL_CACHE_MS = 10_000
const quickTunnel = z.object({ hostname: z.string().regex(/^[a-z0-9.-]{1,253}$/i) })
/** Hard stop for sockets that never joined (relay also enforces the join timeout). */
const DEFAULT_MAX_SOCKETS = 512

export function createApp(opts: AppOptions): { server: Server; close: () => void } {
  const relay = createRelay(opts.relay)
  const serveStatic = opts.distDir ? createStaticHandler(opts.distDir) : null
  const maxSockets = opts.maxSockets ?? DEFAULT_MAX_SOCKETS
  const wss = new WebSocketServer({ noServer: true, maxPayload: opts.relay?.gmMaxBytes ?? RELAY_LIMITS.gmMaxBytes })
  wss.on('connection', (ws) => relay.handleConnection(ws))

  let tunnelCache: { at: number; url: string | null } | null = null
  async function tunnelUrl(): Promise<string | null> {
    if (!opts.tunnelMetricsUrl) return null
    if (tunnelCache && Date.now() - tunnelCache.at < TUNNEL_CACHE_MS) return tunnelCache.url
    let url: string | null = null
    try {
      const res = await fetch(new URL('/quicktunnel', opts.tunnelMetricsUrl), { signal: AbortSignal.timeout(2000) })
      if (res.ok) {
        const parsed = quickTunnel.safeParse(await res.json())
        if (parsed.success) url = `https://${parsed.data.hostname}`
      }
    } catch {
      // tunnel not up yet / unreachable
    }
    tunnelCache = { at: Date.now(), url }
    return url
  }

  const server = createServer((req, res) => {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v)
    const pathname = (req.url ?? '/').split('?')[0] ?? '/'
    const notFound = () => res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found')
    if (pathname === '/api/info') {
      if (req.method !== 'GET') return void res.writeHead(405, { Allow: 'GET' }).end()
      void tunnelUrl().then((url) => {
        // behind the Vite dev proxy the Host header still carries the port players must use
        const hostPort = Number(/:(\d+)$/.exec(req.headers.host ?? '')?.[1])
        const port = hostPort > 0 ? hostPort : (req.socket.localPort ?? 0)
        const body: RelayInfo = {
          version: opts.version,
          tunnelUrl: url,
          lanUrls: lanUrls(port, opts.lanUrlEnv ?? process.env.LAN_URL),
        }
        res
          .writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
          .end(JSON.stringify(body))
      })
      return
    }
    if (pathname === '/ws' || pathname.startsWith('/api/') || !serveStatic) return notFound()
    serveStatic(req, res, pathname).catch(() => {
      if (!res.headersSent) res.writeHead(500)
      res.end()
    })
  })

  server.on('upgrade', (req, socket, head) => {
    const pathname = (req.url ?? '').split('?')[0]
    if (pathname !== '/ws') {
      socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n')
      return
    }
    if (relay.socketCount >= maxSockets) {
      socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n')
      return
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req))
  })

  return {
    server,
    close() {
      relay.close()
      wss.close()
      server.close()
      server.closeAllConnections()
    },
  }
}
