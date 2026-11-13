/** Shared helpers of the screenshot scripts (capture.*.ts). */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

export const HERE = dirname(fileURLToPath(import.meta.url))
export const IMG = join(HERE, 'img')
export const DEMO = join(HERE, 'demo.cpred.json')
export const SHOTS_JSON = join(IMG, 'shots.json')

export const GM_VIEW = { width: 1440, height: 900 }
export const GM_TALL = { width: 1440, height: 1400 }
export const PHONE = { width: 390, height: 844 }

export interface Box {
  x: number
  y: number
  width: number
  height: number
}
export type Target = Locator | Box
export interface Mark {
  n: number
  target: Target
  pad?: number
}
export interface ShotMeta {
  file: string
  width: number
  height: number
  callouts: { n: number; x: number; y: number; w: number; h: number }[]
}

export const meta: Record<string, ShotMeta> = existsSync(SHOTS_JSON) ? JSON.parse(readFileSync(SHOTS_JSON, 'utf8')) : {}
const only = (process.env.DOCS_ONLY ?? '').split(',').map((s) => s.trim()).filter(Boolean)
export const wanted = (name: string): boolean => only.length === 0 || only.includes(name)

const isLocator = (t: Target): t is Locator => 'boundingBox' in t

export async function boxOf(target: Target): Promise<Box> {
  if (!isLocator(target)) return target
  const box = await target.first().boundingBox({ timeout: 8000 })
  if (!box) throw new Error(`no bounding box for ${String(target)}`)
  return box
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))

/** Screenshot of the viewport (or `clip`) + callout boxes relative to the image. */
export async function shot(page: Page, name: string, opts: { clip?: Target; marks?: Mark[]; settle?: number } = {}): Promise<void> {
  if (!wanted(name)) return
  console.log('shot', name)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(opts.settle ?? 350)
  const viewport = page.viewportSize() ?? GM_VIEW
  const clipBox = opts.clip ? await boxOf(opts.clip) : { x: 0, y: 0, ...viewport }
  const x = Math.max(0, Math.round(clipBox.x))
  const y = Math.max(0, Math.round(clipBox.y))
  const clip = {
    x,
    y,
    width: Math.round(Math.min(clipBox.width, viewport.width - x)),
    height: Math.round(Math.min(clipBox.height, viewport.height - y)),
  }
  const callouts: ShotMeta['callouts'] = []
  for (const mark of opts.marks ?? []) {
    const pad = mark.pad ?? 3
    const b = await boxOf(mark.target)
    const x0 = Math.max(clip.x, b.x - pad)
    const y0 = Math.max(clip.y, b.y - pad)
    const x1 = Math.min(clip.x + clip.width, b.x + b.width + pad)
    const y1 = Math.min(clip.y + clip.height, b.y + b.height + pad)
    callouts.push({
      n: mark.n,
      x: +clamp01((x0 - clip.x) / clip.width).toFixed(4),
      y: +clamp01((y0 - clip.y) / clip.height).toFixed(4),
      w: +clamp01((x1 - x0) / clip.width).toFixed(4),
      h: +clamp01((y1 - y0) / clip.height).toFixed(4),
    })
  }
  const file = `${name}.png`
  await page.screenshot({ path: join(IMG, file), clip, animations: 'disabled', caret: 'hide' })
  const scale = (await page.evaluate(() => window.devicePixelRatio)) || 1
  meta[name] = { file, width: Math.round(clip.width * scale), height: Math.round(clip.height * scale), callouts }
}

/** Fixed fit-view calibration of the demo scene at 1440×900: world metres → page pixels. */
export const PX_PER_M = 18.75
export const w2p = (x: number, y: number): { x: number; y: number } => ({ x: 97 + (x - 2) * PX_PER_M, y: 214 + (y - 2) * PX_PER_M })
/** Page-pixel box around a world rectangle. */
export const worldBox = (x: number, y: number, w: number, h: number): Box => {
  const p = w2p(x, y)
  return { x: p.x, y: p.y, width: w * PX_PER_M, height: h * PX_PER_M }
}

export async function clickWorld(
  page: Page,
  x: number,
  y: number,
  options: { button?: 'left' | 'right'; modifiers?: ('Shift' | 'Control')[] } = {},
): Promise<void> {
  const p = w2p(x, y)
  for (const key of options.modifiers ?? []) await page.keyboard.down(key)
  await page.mouse.click(p.x, p.y, { button: options.button })
  for (const key of options.modifiers ?? []) await page.keyboard.up(key)
}

export async function dragWorld(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  const a = w2p(...from)
  const b = w2p(...to)
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 })
  await page.mouse.move(b.x, b.y, { steps: 4 })
  await page.mouse.up()
}

export const WORLD = {
  kasia: [6, 15],
  marek: [8.5, 18],
  zero: [6, 11],
  guard1: [27, 6],
  guard2: [33, 25],
  sniper: [52, 5],
  runner: [50, 28],
  drone: [29, 17],
  lowWall: [28, 13],
  tower: [7, 26],
  containers: [25.5, 21],
  camera2: [28, 3.5],
  terminal: [42, 24],
  doorServer: [36, 24],
} as const
export type Who = keyof typeof WORLD
export const clickWho = (page: Page, who: Who, options: Parameters<typeof clickWorld>[3] = {}): Promise<void> =>
  clickWorld(page, WORLD[who][0], WORLD[who][1], options)

export const toolbar = (page: Page): Locator => page.getByRole('toolbar', { name: 'Narzędzia mapy' })
export const sidePanel = (page: Page): Locator => page.getByRole('complementary', { name: 'Panel mapy' })

export async function settleUi(page: Page): Promise<void> {
  await page.addStyleTag({
    content:
      '[data-sonner-toaster]{display:none!important}*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition-duration:0s!important}',
  })
}

/** Back to a known state: map tab, properties tab, nothing selected, select tool, fitted view. */
export async function home(page: Page): Promise<void> {
  const view = page.viewportSize()
  if (!view || view.height !== GM_VIEW.height) await page.setViewportSize(GM_VIEW)
  for (let i = 0; i < 3; i++) await page.keyboard.press('Escape')
  await page.getByRole('tab', { name: 'Mapa', exact: true }).first().click()
  await sidePanel(page).getByRole('tab', { name: 'Właściwości' }).click()
  await page.keyboard.press('v')
  await page.getByRole('button', { name: 'Dopasuj widok do zawartości' }).click()
  await page.mouse.move(700, 880)
  await page.waitForTimeout(250)
}

export async function openGm(page: Page): Promise<void> {
  await page.goto('/')
  await expect(toolbar(page)).toBeVisible()
  await page.getByRole('button', { name: 'Projekt', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('menuitem', { name: /Importuj z pliku/ }).click()
  await (await chooser).setFiles(DEMO)
  await expect(page.getByRole('button', { name: /Nazwa projektu: Magazyn Hoshi/ })).toBeVisible()
  await settleUi(page)
  await page.waitForTimeout(800)
  await home(page)
}

/** Selects a token and checks that the panel shows its label (guards the world → pixel calibration). */
export async function selectWho(page: Page, who: Who, label?: string): Promise<void> {
  await clickWho(page, who)
  if (label) await expect(sidePanel(page).getByLabel('Etykieta').first()).toHaveValue(label)
}

/** Screenshot of the whole side panel at a tall viewport (so the properties fit without scrolling). */
export async function panelShot(page: Page, name: string, marks: Mark[], crop: { top?: number; bottom?: number } = {}): Promise<void> {
  if (!wanted(name)) return
  await page.setViewportSize(GM_TALL)
  await page.waitForTimeout(300)
  const box = await boxOf(sidePanel(page))
  const top = crop.top ?? 0
  const clip = { x: box.x, y: box.y + top, width: box.width, height: box.height - top - (crop.bottom ?? 0) }
  await shot(page, name, { clip, marks })
  await page.setViewportSize(GM_VIEW)
  await page.waitForTimeout(200)
}
