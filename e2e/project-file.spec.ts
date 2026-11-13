import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { dragOnCanvas, openEditor } from './helpers.ts'

test('exports the project to a file and imports it into a fresh browser context', async ({ page, browser, baseURL }) => {
  await openEditor(page)

  // give the project a recognisable name and one element
  await page.getByRole('button', { name: /^Nazwa projektu:/ }).click()
  const nameField = page.getByRole('textbox').first()
  await nameField.fill('Projekt E2E')
  await nameField.press('Enter')
  await expect(page.getByRole('button', { name: /^Nazwa projektu: Projekt E2E/ })).toBeVisible()
  await dragOnCanvas(page, 'r', [200, 200], [400, 300])
  await page.getByRole('tab', { name: 'Warstwy' }).click()
  await expect(page.getByRole('button', { name: 'Aktywna warstwa: Warstwa 1' })).toContainText('1 element')
  await expect(page.getByRole('status').first()).toHaveText('Zapisano')

  await page.getByRole('button', { name: 'Projekt', exact: true }).click()
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('menuitem', { name: 'Eksportuj do pliku' }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toBe('projekt-e2e.cpred.json')
  const path = await download.path()
  expect((await readFile(path, 'utf8')).length).toBeGreaterThan(200)

  // a different context = empty IndexedDB = nothing but the default project
  const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } })
  try {
    const fresh = await context.newPage()
    await openEditor(fresh)
    await expect(fresh.getByRole('button', { name: /^Nazwa projektu: Nowy projekt/ })).toBeVisible()

    await fresh.getByRole('button', { name: 'Projekt', exact: true }).click()
    const chooserPromise = fresh.waitForEvent('filechooser')
    await fresh.getByRole('menuitem', { name: 'Importuj z pliku…' }).click()
    await (await chooserPromise).setFiles(path)

    await expect(fresh.getByRole('button', { name: /^Nazwa projektu: Projekt E2E/ })).toBeVisible()
    await fresh.getByRole('tab', { name: 'Warstwy' }).click()
    await expect(fresh.getByRole('button', { name: 'Aktywna warstwa: Warstwa 1' })).toContainText('1 element')
  } finally {
    await context.close()
  }
})
