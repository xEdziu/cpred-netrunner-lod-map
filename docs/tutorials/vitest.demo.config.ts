import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// Used only by `npm run docs:demo`: runs the demo project builder (not part of `npm test`).
const root = fileURLToPath(new URL('../..', import.meta.url))

export default defineConfig({
  root,
  resolve: { alias: { '@': fileURLToPath(new URL('../../src', import.meta.url)) } },
  test: {
    environment: 'jsdom',
    include: ['docs/tutorials/*.demo.ts'],
    setupFiles: ['./src/test/setup.ts'],
  },
})
