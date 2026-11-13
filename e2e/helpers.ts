import { expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

/** Opens the GM editor and waits until the map toolbar is ready. */
export async function openEditor(page: Page): Promise<void> {
  await page.goto('/')
  await expect(page.getByRole('toolbar', { name: 'Narzędzia mapy' })).toBeVisible()
  await expect(page.locator('.konvajs-content').first()).toBeVisible()
}

export function mapPanel(page: Page): Locator {
  return page.getByRole('complementary', { name: 'Panel mapy' })
}

async function canvasBox(page: Page) {
  const box = await page.locator('.konvajs-content').first().boundingBox()
  if (!box) throw new Error('map canvas has no box')
  return box
}

/** Drags (optionally after pressing a tool key) from (x1,y1) to (x2,y2), relative to the map canvas box. */
export async function dragOnCanvas(
  page: Page,
  toolKey: string | null,
  from: [number, number],
  to: [number, number],
): Promise<void> {
  const box = await canvasBox(page)
  if (toolKey) await page.keyboard.press(toolKey)
  await page.mouse.move(box.x + from[0], box.y + from[1])
  await page.mouse.down()
  await page.mouse.move(box.x + (from[0] + to[0]) / 2, box.y + (from[1] + to[1]) / 2, { steps: 4 })
  await page.mouse.move(box.x + to[0], box.y + to[1], { steps: 4 })
  await page.mouse.up()
}

/** Clicks the map canvas at (x,y) relative to its box. */
export async function clickCanvas(
  page: Page,
  at: [number, number],
  options?: { button?: 'left' | 'right' },
): Promise<void> {
  const box = await canvasBox(page)
  await page.mouse.click(box.x + at[0], box.y + at[1], options)
}

/** Right-click on the canvas, „Dodaj token tutaj”, then the built-in archetype. */
export async function addTokenViaMenu(page: Page, at: [number, number], archetype: string): Promise<void> {
  await clickCanvas(page, at, { button: 'right' })
  await page.getByRole('menuitem', { name: /Dodaj token tutaj/ }).click()
  await page.getByRole('menuitem', { name: archetype, exact: true }).click()
}

/** Swaps the host of a link shown by the app (LAN address) for the test server's origin. */
export function toLocalUrl(link: string, baseURL: string): string {
  const url = new URL(link)
  return new URL(url.pathname + url.search + url.hash, baseURL).toString()
}
