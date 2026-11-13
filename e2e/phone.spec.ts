import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: false })

async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth)
}

test('GM app fits a phone viewport without horizontal scroll', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('toolbar', { name: 'Narzędzia mapy' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Mapa', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Menu projektu' })).toBeVisible()
  await expectNoHorizontalScroll(page)

  for (const tab of ['Sieć', 'Cyberdeck']) {
    await page.getByRole('tab', { name: tab, exact: true }).click()
    await expect(page.getByRole('tab', { name: tab, exact: true })).toHaveAttribute('aria-selected', 'true')
    await expectNoHorizontalScroll(page)
  }
})

test('player view shows the bottom tab bar on a phone', async ({ page }) => {
  await page.goto('/player')
  await expect(page.getByRole('heading', { name: 'Dołącz do sesji' })).toBeVisible()
  await expectNoHorizontalScroll(page)
  await page.getByRole('textbox', { name: 'Twoje imię' }).fill('Mobilny')
  await page.getByRole('button', { name: 'Dołącz' }).click()

  const bar = page.getByRole('tablist', { name: 'Widoki' })
  await expect(bar).toBeVisible()
  for (const name of ['Mapa', 'Sieć', 'Walka']) {
    await expect(bar.getByRole('tab', { name, exact: true })).toBeVisible()
  }
  const box = await bar.boundingBox()
  const viewport = page.viewportSize()!
  // the bar sits in the lower half of the screen, above the bottom edge
  expect(box!.y).toBeGreaterThan(viewport.height / 2)
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 1)
  await expectNoHorizontalScroll(page)
})
