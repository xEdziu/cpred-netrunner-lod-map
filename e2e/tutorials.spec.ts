import { expect, test } from '@playwright/test'
import { openEditor } from './helpers.ts'

const PDFS = ['/poradniki/poradnik-mg.pdf', '/poradniki/poradnik-gracza.pdf']

test('the help dialog links both PDF tutorials and the server serves them as PDF', async ({ page, request }) => {
  await openEditor(page)
  await page.keyboard.press('?')
  const dialog = page.getByRole('dialog', { name: 'Skróty i pomoc' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('link', { name: 'Poradnik MG (PDF)' })).toHaveAttribute('href', PDFS[0])
  await expect(dialog.getByRole('link', { name: 'Poradnik gracza (PDF)' })).toHaveAttribute('href', PDFS[1])

  for (const path of PDFS) {
    const response = await request.get(path)
    expect(response.status(), path).toBe(200)
    expect(response.headers()['content-type'], path).toBe('application/pdf')
    expect((await response.body()).subarray(0, 5).toString(), path).toBe('%PDF-')
  }
})

test('the player join screen and session header link the player tutorial', async ({ page }) => {
  await page.goto('/player')
  const joinLink = page.getByRole('link', { name: 'Poradnik gracza (PDF)' })
  await expect(joinLink).toHaveAttribute('href', PDFS[1])
  await expect(joinLink).toHaveAttribute('target', '_blank')

  await page.getByRole('textbox', { name: 'Twoje imię' }).fill('Kasia')
  await page.getByRole('button', { name: 'Dołącz' }).click()
  await expect(page.getByRole('tablist', { name: 'Widoki' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Pomoc' })).toHaveAttribute('href', PDFS[1])
})
