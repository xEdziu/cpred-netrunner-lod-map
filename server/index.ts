// Entry point: `node server/index.ts` (serves dist/ + relay) or `--relay-only` (dev, no static files).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createApp } from './app.ts'

const root = join(import.meta.dirname, '..')
const relayOnly = process.argv.includes('--relay-only')
const port = Number(process.env.PORT ?? (relayOnly ? 8787 : 8080))
const version = (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string }).version

const app = createApp({
  distDir: relayOnly ? undefined : join(root, 'dist'),
  version,
  tunnelMetricsUrl: process.env.TUNNEL_METRICS_URL || undefined,
})

app.server.listen(port, '0.0.0.0', () => {
  console.log(`cpred server listening on :${port}${relayOnly ? ' (relay only)' : ''}`)
})

// Docker sends SIGTERM; PID 1 ignores it without a handler.
for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.on(sig, () => {
    app.close()
    process.exit(0)
  })
}
