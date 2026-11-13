// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from './app.ts'

let dir: string
let app: ReturnType<typeof createApp>
let base: string
const big = 'x'.repeat(5000)

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'cpred-dist-'))
  mkdirSync(join(dir, 'assets'))
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>app</title>')
  writeFileSync(join(dir, 'assets', 'app-abc.js'), `console.log("${big}")`)
  writeFileSync(join(dir, 'assets', 'app-abc.css'), 'a{}')
  mkdirSync(join(dir, 'poradniki'))
  writeFileSync(join(dir, 'poradniki', 'poradnik.pdf'), '%PDF-1.4')
  writeFileSync(join(dir, '..', 'cpred-secret.txt'), 'secret')
  app = createApp({ distDir: dir, version: '1.2.3' })
  await new Promise<void>((r) => app.server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`
})
afterAll(() => {
  app.close()
  rmSync(dir, { recursive: true, force: true })
  rmSync(join(dir, '..', 'cpred-secret.txt'), { force: true })
})

// fetch normalizes `..`, so raw requests are needed for traversal tests
const raw = (path: string) =>
  new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = request(base + path, { method: 'GET', path }, (res) => {
      let body = ''
      res.on('data', (c) => (body += c))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body }))
    })
    req.on('error', reject)
    req.end()
  })

describe('static server', () => {
  it('serves index.html with no-cache and security headers', async () => {
    const res = await fetch(`${base}/`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8')
    expect(res.headers.get('cache-control')).toBe('no-cache')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('referrer-policy')).toBe('no-referrer')
    expect(res.headers.get('x-frame-options')).toBe('DENY')
  })

  it('serves assets with MIME type and immutable cache', async () => {
    const js = await fetch(`${base}/assets/app-abc.js`, { headers: { 'accept-encoding': 'identity' } })
    expect(js.headers.get('content-type')).toBe('text/javascript; charset=utf-8')
    expect(js.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect((await js.text()).length).toBeGreaterThan(5000)
    const css = await fetch(`${base}/assets/app-abc.css`)
    expect(css.headers.get('content-type')).toBe('text/css; charset=utf-8')
  })

  it('serves PDF tutorials as application/pdf', async () => {
    const res = await fetch(`${base}/poradniki/poradnik.pdf`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/pdf')
  })

  it('compresses large text with gzip when accepted', async () => {
    const res = await fetch(`${base}/assets/app-abc.js`, { headers: { 'accept-encoding': 'gzip' } })
    expect(res.headers.get('content-encoding')).toBe('gzip')
    expect(await res.text()).toContain(big) // fetch decodes it transparently
  })

  it('falls back to index.html for client routes', async () => {
    const res = await fetch(`${base}/player`)
    expect(res.status).toBe(200)
    expect(await res.text()).toContain('<title>app</title>')
    expect(res.headers.get('cache-control')).toBe('no-cache')
  })

  it('returns 404 for missing assets and files with extensions', async () => {
    expect((await fetch(`${base}/assets/missing.js`)).status).toBe(404)
    expect((await fetch(`${base}/assets/whatever`)).status).toBe(404)
    expect((await fetch(`${base}/nope.png`)).status).toBe(404)
    expect((await fetch(`${base}/api/unknown`)).status).toBe(404)
  })

  it('blocks path traversal', async () => {
    for (const p of ['/../cpred-secret.txt', '/%2e%2e/cpred-secret.txt', '/..%2fcpred-secret.txt', '/assets/../../cpred-secret.txt', '/%00']) {
      const res = await raw(p)
      expect(res.body, p).not.toContain('secret')
    }
    expect((await raw('/%2e%2e/cpred-secret.txt')).status).toBe(404)
  })

  it('rejects non-GET methods', async () => {
    expect((await fetch(`${base}/`, { method: 'POST' })).status).toBe(405)
  })
})
