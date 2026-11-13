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
    // `npm run relay` (port 8787) provides the WebSocket relay and /api/info in dev.
    proxy: {
      '/ws': { target: 'ws://localhost:8787', ws: true },
      '/api': 'http://localhost:8787',
    },
  },
  preview: { host: true },
  test: {
    environment: 'jsdom',
    // svg2pdf.js's default (CJS) entry is a UMD bundle that expects a global jsPDF; use its ES build under Node.
    alias: { 'svg2pdf.js': fileURLToPath(new URL('./node_modules/svg2pdf.js/dist/svg2pdf.es.min.js', import.meta.url)) },
    server: { deps: { inline: ['svg2pdf.js'] } },
    setupFiles: ['./src/test/setup.ts'],
  },
})
