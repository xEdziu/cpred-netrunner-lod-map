import { defineConfig } from '@playwright/test'

const PORT = 4317

// Runs against the production build served by server/index.ts (static files + WebSocket relay).
// Uses the locally installed Microsoft Edge; no browser is ever downloaded.
export default defineConfig({
  testDir: './e2e',
  outputDir: './node_modules/.tmp/e2e-results',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [['list']],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    channel: 'msedge',
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run build && node server/index.ts',
    url: `http://127.0.0.1:${PORT}`,
    env: { PORT: String(PORT) },
    reuseExistingServer: false,
    timeout: 300_000,
  },
})
