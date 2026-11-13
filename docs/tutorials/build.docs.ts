/**
 * Renders the two tutorials (poradnik-mg.html, poradnik-gracza.html) to PDF in public/poradniki/.
 * Uses the locally installed Microsoft Edge through Playwright (nothing is ever downloaded).
 * The shortcut tables come straight from src/features/map/shortcutDefs.ts, the call-outs from
 * img/shots.js (written by the screenshot script). Fails when a page overflows or a legend does not
 * match its call-outs.
 * Run: npm run docs:pdf   (screenshots: npm run docs:shots; both: npm run docs:tutorials)
 */
import { mkdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'
import { GESTURE_DEFS, SHORTCUT_DEFS, SHORTCUT_GROUPS } from '../../src/features/map/shortcutDefs.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = join(HERE, '..', '..', 'public', 'poradniki')

const ALL_DOCS = [
  { html: 'poradnik-mg.html', pdf: 'poradnik-mg.pdf' },
  { html: 'poradnik-gracza.html', pdf: 'poradnik-gracza.pdf' },
]

const only = process.env.DOCS_PDF_ONLY
const DOCS = only ? ALL_DOCS.filter((d) => d.html.includes(only)) : ALL_DOCS
mkdirSync(OUT, { recursive: true })
const shortcuts = {
  groups: [...SHORTCUT_GROUPS],
  defs: SHORTCUT_DEFS.map((d) => ({ id: d.id, group: d.group, scope: d.scope, combos: [...d.combos], description: d.description })),
  gestures: GESTURE_DEFS.map((g) => ({ id: g.id, trigger: g.trigger, description: g.description })),
}

const browser = await chromium.launch({ channel: 'msedge' })
let failed = false
try {
  for (const doc of DOCS) {
    const page = await browser.newPage({ viewport: { width: 794, height: 1123 } })
    page.on('pageerror', (e) => console.error(`[${doc.html}] ${e.message}`))
    await page.addInitScript((data) => {
      ;(window as unknown as { SHORTCUTS: unknown }).SHORTCUTS = data
    }, shortcuts)
    await page.goto(pathToFileURL(join(HERE, doc.html)).toString())
    await page.waitForFunction(() => (window as unknown as { __TUTORIAL__?: { ready: boolean } }).__TUTORIAL__?.ready === true, undefined, { timeout: 60_000 })
    const result = await page.evaluate(() => (window as unknown as { __TUTORIAL__: { errors: string[]; pages: number } }).__TUTORIAL__)
    if (result.errors.length > 0) {
      failed = true
      console.error(`${doc.html}: ${result.errors.length} problem(s)`)
      for (const e of result.errors) console.error(`  - ${e}`)
    }
    await page.emulateMedia({ media: 'print' })
    const path = join(OUT, doc.pdf)
    await page.pdf({ path, preferCSSPageSize: true, printBackground: true, outline: true, tagged: true })
    const kb = Math.round(statSync(path).size / 1024)
    console.log(`${doc.pdf}: ${result.pages} pages, ${kb} KB`)
    await page.close()
  }
} finally {
  await browser.close()
}
if (failed) process.exitCode = 1
