import { expect, test } from '@playwright/test'
import { addTokenViaMenu, dragOnCanvas, mapPanel, openEditor } from './helpers.ts'

test('draws a rectangle with the Kształty tool; undo and redo', async ({ page }) => {
  await openEditor(page)
  const panel = mapPanel(page)

  // open the „Kształty” flyout and pick the rectangle
  await page.getByRole('button', { name: /^Kształty/ }).click()
  await page.getByRole('group', { name: 'Kształty' }).getByRole('button', { name: /Prostokąt/ }).click()
  await expect(page.getByTestId('group-flyout-shapes')).toBeHidden()
  await dragOnCanvas(page, null, [200, 200], [400, 300])

  await expect(panel.getByText('Prostokąt', { exact: true })).toBeVisible()
  await expect(panel.getByRole('textbox', { name: 'Szerokość (m)' })).not.toHaveValue('0.0')
  await expect(panel.getByRole('textbox', { name: 'Wysokość (m)' })).not.toHaveValue('0.0')

  await page.getByRole('tab', { name: 'Warstwy' }).click()
  const layer = page.getByRole('button', { name: 'Aktywna warstwa: Warstwa 1' })
  await expect(layer).toContainText('1 element')

  await page.getByRole('button', { name: 'Cofnij' }).click()
  await expect(layer).not.toContainText('1 element')
  await page.getByRole('button', { name: 'Ponów' }).click()
  await expect(layer).toContainText('1 element')
})

test('places a token from the context menu', async ({ page }) => {
  await openEditor(page)
  await addTokenViaMenu(page, [600, 400], 'Snajper')
  const panel = mapPanel(page)
  await expect(panel.getByText('Żeton', { exact: true })).toBeVisible()
  await expect(panel.getByRole('textbox', { name: 'Etykieta' })).toHaveValue('Snajper 1')
  await expect(panel.getByRole('button', { name: 'Archetyp', exact: true })).toContainText('Snajper')
})

test('Ctrl+G groups the selection and shows the group in Properties', async ({ page }) => {
  await openEditor(page)
  await dragOnCanvas(page, 'r', [150, 150], [250, 220])
  await dragOnCanvas(page, 'r', [350, 150], [450, 220])
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Control+g')

  const panel = mapPanel(page)
  await expect(panel.getByRole('heading', { name: 'Grupa', level: 3 })).toBeVisible()
  await expect(panel.getByText('2 elementy')).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Rozgrupuj' })).toBeVisible()

  await page.getByRole('button', { name: 'Cofnij' }).click()
  await expect(panel.getByRole('heading', { name: 'Grupa', level: 3 })).toBeHidden()
})
