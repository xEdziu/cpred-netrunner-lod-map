import { expect, test } from '@playwright/test'
import { openEditor } from './helpers.ts'

test('app loads with a new project, header and tabs; ? opens the help', async ({ page }) => {
  await openEditor(page)

  const header = page.getByRole('banner')
  await expect(header.getByRole('button', { name: /Nazwa projektu: Nowy projekt/ })).toBeVisible()
  await expect(header.getByRole('button', { name: 'Projekt', exact: true })).toBeVisible()
  await expect(header.getByRole('button', { name: 'Prezentacja' })).toBeVisible()
  await expect(header.getByRole('button', { name: 'Pomoc' })).toBeVisible()
  await expect(header.getByRole('status')).toHaveText('Zapisano')

  for (const name of ['Mapa', 'Sieć', 'Cyberdeck']) {
    await expect(page.getByRole('tab', { name, exact: true })).toBeVisible()
  }
  await expect(page.getByRole('tab', { name: 'Mapa', exact: true })).toHaveAttribute('aria-selected', 'true')

  await page.keyboard.press('?')
  const help = page.getByRole('dialog')
  await expect(help).toBeVisible()
  await expect(help).toContainText('Skróty i pomoc')
  await page.keyboard.press('Escape')
  await expect(help).toBeHidden()
})

test('"Nowy projekt" from the Projekt menu starts a fresh project', async ({ page }) => {
  await openEditor(page)
  await page.getByRole('button', { name: 'Projekt', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Nowy projekt' }).click()
  await expect(page.getByRole('button', { name: /Nazwa projektu: Nowy projekt/ })).toBeVisible()
  await expect(page.getByRole('toolbar', { name: 'Narzędzia mapy' })).toBeVisible()
})
