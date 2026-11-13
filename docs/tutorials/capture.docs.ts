/**
 * Captures the tutorial screenshots (docs/tutorials/img/*.png) and writes img/shots.json with the
 * callout boxes (fractions of the image) that the HTML tutorials draw over the pictures.
 *
 * Everything is driven through the real UI of the production build, with the demo project
 * docs/tutorials/demo.cpred.json imported via „Projekt → Importuj z pliku…”.
 * Run: npm run docs:shots   (DOCS_ONLY=name1,name2 limits the shots; DOCS_REUSE_SERVER=1 reuses a running server)
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { test } from '@playwright/test'
import { GM_VIEW, IMG, SHOTS_JSON, meta, openGm } from './capture.lib.ts'
import { gmShots1 } from './capture.gm1.ts'
import { gmShots2 } from './capture.gm2.ts'
import { gmShots3 } from './capture.gm3.ts'
import { liveShots } from './capture.live.ts'

test('capture tutorial screenshots', async ({ browser, baseURL }) => {
  mkdirSync(IMG, { recursive: true })
  const gmCtx = await browser.newContext({ viewport: GM_VIEW, colorScheme: 'dark', reducedMotion: 'reduce', acceptDownloads: true })
  gmCtx.setDefaultTimeout(15_000)
  const gm = await gmCtx.newPage()
  try {
    await openGm(gm)
    await gmShots1(gm)
    await gmShots2(gm)
    await gmShots3(gm)
    await liveShots(gm, browser, baseURL!)
  } catch (error) {
    await gm.screenshot({ path: 'node_modules/.tmp/fail.png' }).catch(() => undefined)
    throw error
  }
  await gmCtx.close()
  const sorted = Object.fromEntries(Object.entries(meta).sort(([a], [b]) => a.localeCompare(b)))
  const json = `${JSON.stringify(sorted, null, 2)}\n`
  writeFileSync(SHOTS_JSON, json, 'utf8')
  // the same data for the tutorial HTML files (they open from disk, where fetch() is blocked)
  writeFileSync(SHOTS_JSON.replace(/\.json$/, '.js'), `window.SHOTS = ${json}`, 'utf8')
})
