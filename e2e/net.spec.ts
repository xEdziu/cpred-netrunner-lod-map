import { expect, test } from '@playwright/test'
import { clickCanvas, mapPanel, openEditor } from './helpers.ts'

test('generates an architecture from a fixed seed and applies it', async ({ page }) => {
  await openEditor(page)
  await page.getByRole('tab', { name: 'Sieć', exact: true }).click()
  await page.getByRole('button', { name: 'Generuj…' }).click()

  const dialog = page.getByRole('dialog', { name: 'Generator architektury' })
  await dialog.getByRole('textbox', { name: 'Seed' }).fill('e2e-seed')
  await dialog.getByRole('button', { name: 'Losuj' }).click()
  const preview = dialog.getByRole('list', { name: 'Podgląd architektury' })
  await expect(preview.getByRole('listitem').first()).toBeVisible()
  expect(await preview.getByRole('listitem').count()).toBeGreaterThan(3)

  await dialog.getByRole('button', { name: 'Zastosuj' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Zastąp' }).click()

  const tree = page.getByRole('group', { name: 'Drzewo pięter' })
  await expect(tree.getByRole('group', { name: 'Piętro 1', exact: true })).toBeVisible()
  await expect(tree.getByRole('group', { name: /^Piętro / }).nth(1)).toBeVisible()
  // this seed always rolls a Węzeł kontrolny
  await expect(tree.getByRole('button', { name: /^Węzeł kontrolny/ }).first()).toBeVisible()
})

test('adds a control node, links a map device to it and jumps back to the NET', async ({ page }) => {
  await openEditor(page)
  await page.getByRole('tab', { name: 'Sieć', exact: true }).click()
  await page.getByRole('group', { name: 'Piętro 1', exact: true }).getByRole('button').first().click()
  await page.getByRole('button', { name: 'Węzeł kontrolny', exact: true }).click()
  await expect(
    page.getByRole('group', { name: 'Piętro 1', exact: true }).getByRole('button', { name: /^Węzeł kontrolny/ }),
  ).toBeVisible()

  await page.getByRole('tab', { name: 'Mapa', exact: true }).click()
  await page.keyboard.press('d')
  await clickCanvas(page, [300, 300])

  const panel = mapPanel(page)
  await expect(panel.getByText('Urządzenie', { exact: true }).first()).toBeVisible()
  const select = panel.getByRole('combobox', { name: 'Węzeł kontrolny' })
  await select.selectOption({ label: 'Piętro 1 · Węzeł kontrolny PT 8' })
  await expect(select.locator('option:checked')).toContainText('Węzeł kontrolny')

  await panel.getByRole('button', { name: 'Przejdź do węzła' }).click()
  await expect(page.getByRole('tab', { name: 'Sieć', exact: true })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('toolbar', { name: 'Architektura Sieci' })).toBeVisible()
})
