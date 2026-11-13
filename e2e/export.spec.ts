import { readFile, stat } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { Download, Page } from '@playwright/test'
import { dragOnCanvas, openEditor } from './helpers.ts'

async function openExportDialog(page: Page) {
  await page.getByRole('button', { name: 'Projekt', exact: true }).click()
  await page.getByRole('menuitem', { name: /Eksport graficzny/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Eksport graficzny' })
  await expect(dialog).toBeVisible()
  // the preview is rendered asynchronously; exporting is possible once it shows up
  await expect(dialog.getByRole('img', { name: 'Podgląd eksportowanego obrazu' })).toBeVisible()
  return dialog
}

async function exportAs(page: Page, format: 'PNG' | 'SVG' | 'PDF'): Promise<Download> {
  const dialog = await openExportDialog(page)
  await dialog.getByRole('group', { name: 'Format pliku' }).getByRole('button', { name: format, exact: true }).click()
  const downloadPromise = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Eksportuj', exact: true }).click()
  return downloadPromise
}

async function expectNonEmpty(download: Download): Promise<Buffer> {
  const path = await download.path()
  expect((await stat(path)).size).toBeGreaterThan(200)
  return readFile(path)
}

test.describe('graphic export', () => {
  test.beforeEach(async ({ page }) => {
    await openEditor(page)
    await dragOnCanvas(page, 'r', [200, 200], [400, 300])
    await expect(page.getByRole('button', { name: 'Cofnij' })).toBeEnabled()
  })

  test('exports the map as SVG', async ({ page }) => {
    const download = await exportAs(page, 'SVG')
    expect(download.suggestedFilename()).toMatch(/^nowy-projekt-scena-1-mapa.*\.svg$/)
    const body = await expectNonEmpty(download)
    expect(body.toString('utf8')).toContain('<svg')
  })

  test('exports the map as PNG', async ({ page }) => {
    const download = await exportAs(page, 'PNG')
    expect(download.suggestedFilename()).toMatch(/^nowy-projekt-scena-1-mapa.*\.png$/)
    const body = await expectNonEmpty(download)
    // PNG signature
    expect(body.subarray(1, 4).toString('latin1')).toBe('PNG')
  })

  test('exports the map as PDF', async ({ page }) => {
    const download = await exportAs(page, 'PDF')
    expect(download.suggestedFilename()).toMatch(/\.pdf$/)
    const body = await expectNonEmpty(download)
    expect(body.subarray(0, 5).toString('latin1')).toBe('%PDF-')
  })
})
