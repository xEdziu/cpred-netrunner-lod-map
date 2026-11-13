import { expect, test } from '@playwright/test'
import { openEditor } from './helpers.ts'

test('Cyberdeck lists the book cards and the search filters them', async ({ page }) => {
  await openEditor(page)
  await page.getByRole('tab', { name: 'Cyberdeck', exact: true }).click()

  const cards = page.getByRole('article')
  await expect(cards.first()).toBeVisible()
  const total = await cards.count()
  expect(total).toBeGreaterThan(5)
  await expect(page.getByRole('article', { name: 'Kraken' })).toBeVisible()

  const search = page.getByRole('searchbox', { name: 'Szukaj kart' })
  await search.fill('Kraken')
  await expect(cards).toHaveCount(1)
  await expect(page.getByRole('article', { name: 'Kraken' })).toBeVisible()

  await search.fill('')
  await expect(cards).toHaveCount(total)
})
