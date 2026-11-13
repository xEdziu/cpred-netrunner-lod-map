// Minimal static file server for the Vite build (dist/) with SPA fallback.
import { createReadStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { brotliCompress, constants, gzip } from 'node:zlib'
import { promisify } from 'node:util'

const brotli = promisify(brotliCompress)
const gz = promisify(gzip)

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.map': 'application/json; charset=utf-8',
}
const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.json', '.webmanifest', '.txt', '.svg', '.map'])
const MIN_COMPRESS_BYTES = 1024

export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
} as const

export function createStaticHandler(root: string) {
  const base = normalize(root.endsWith(sep) ? root : root + sep)
  const compressed = new Map<string, Buffer>()

  async function findFile(pathname: string): Promise<{ file: string; size: number; mtimeMs: number } | null> {
    let decoded: string
    try {
      decoded = decodeURIComponent(pathname)
    } catch {
      return null
    }
    if (decoded.includes('\0')) return null
    const file = normalize(join(base, decoded))
    if (!file.startsWith(base)) return null // path traversal
    try {
      const s = await stat(file)
      return s.isFile() ? { file, size: s.size, mtimeMs: s.mtimeMs } : null
    } catch {
      return null
    }
  }

  return async function serve(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<void> {
    const head = req.method === 'HEAD'
    if (req.method !== 'GET' && !head) {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end()
      return
    }
    let found = await findFile(pathname)
    let spa = false
    if (!found) {
      // Unknown paths without a file extension are client-side routes (e.g. /player).
      if (pathname.startsWith('/assets/') || extname(pathname) !== '') {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found')
        return
      }
      found = await findFile('/index.html')
      spa = true
      if (!found) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found')
        return
      }
    }
    const ext = extname(found.file).toLowerCase()
    const headers: Record<string, string | number> = {
      'Content-Type': MIME[ext] ?? 'application/octet-stream',
      'Cache-Control':
        !spa && pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    }
    const accept = String(req.headers['accept-encoding'] ?? '')
    const encoding =
      COMPRESSIBLE.has(ext) && found.size >= MIN_COMPRESS_BYTES
        ? /\bbr\b/.test(accept)
          ? 'br'
          : /\bgzip\b/.test(accept)
            ? 'gzip'
            : null
        : null
    if (COMPRESSIBLE.has(ext)) headers['Vary'] = 'Accept-Encoding'

    if (encoding) {
      const key = `${encoding}:${found.file}:${found.mtimeMs}`
      let body = compressed.get(key)
      if (!body) {
        const raw = await readFile(found.file)
        body =
          encoding === 'br'
            ? await brotli(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } })
            : await gz(raw)
        compressed.set(key, body)
      }
      headers['Content-Encoding'] = encoding
      headers['Content-Length'] = body.length
      res.writeHead(200, headers)
      res.end(head ? undefined : body)
      return
    }
    headers['Content-Length'] = found.size
    res.writeHead(200, headers)
    if (head) return void res.end()
    const stream = createReadStream(found.file)
    stream.on('error', () => res.destroy())
    stream.pipe(res)
  }
}
