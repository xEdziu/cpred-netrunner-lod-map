/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: true,
    // `npm run relay` (port 8797; 8787 is often taken by local proxies) provides the WebSocket relay and /api/info in dev.
    proxy: {
      '/ws': { target: 'ws://127.0.0.1:8797', ws: true },
      // keep the browser's Host so /api/info builds player links with the dev port, not the relay's
      '/api': { target: 'http://127.0.0.1:8797', changeOrigin: false },
    },
  },
  preview: { host: true },
  test: {
    environment: 'jsdom',
    // Playwright specs live in e2e/ and run via `npm run e2e`.
    exclude: ['**/node_modules/**', '**/dist/**', 'e2e/**', '.claude/**'],
    // svg2pdf.js's default (CJS) entry is a UMD bundle that expects a global jsPDF; use its ES build under Node.
    alias: { 'svg2pdf.js': fileURLToPath(new URL('./node_modules/svg2pdf.js/dist/svg2pdf.es.min.js', import.meta.url)) },
    server: { deps: { inline: ['svg2pdf.js'] } },
    setupFiles: ['./src/test/setup.ts'],
  },
})
