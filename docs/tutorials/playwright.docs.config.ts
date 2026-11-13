import { defineConfig } from '@playwright/test'

const PORT = 4318

// Screenshots for the tutorials. NOT part of `npm run e2e`; run with `npm run docs:shots`.
// Runs against the production build served by server/index.ts and uses the locally installed
// Microsoft Edge (no browser is ever downloaded). Set DOCS_REUSE_SERVER=1 to reuse a server that
// is already running on the port (handy while iterating).
export default defineConfig({
  testDir: '.',
  testMatch: 'capture.docs.ts',
  outputDir: '../../node_modules/.tmp/docs-results',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  timeout: 900_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    channel: 'msedge',
    colorScheme: 'dark',
    reducedMotion: 'reduce',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
  webServer: {
    command: 'npm run build && node server/index.ts',
    cwd: '../..',
    url: `http://127.0.0.1:${PORT}`,
    env: { PORT: String(PORT) },
    reuseExistingServer: process.env.DOCS_REUSE_SERVER === '1',
    timeout: 300_000,
  },
})
