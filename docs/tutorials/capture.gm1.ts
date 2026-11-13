/** GM screenshots, part 1: overview, menus, toolbar, properties, shapes, layers. */
import { expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { clickWho, clickWorld, dragWorld, home, panelShot, selectWho, shot, sidePanel, toolbar, wanted, worldBox } from './capture.lib.ts'

export async function gmShots1(page: Page): Promise<void> {
  const side = sidePanel(page)
  const field = (label: string): Locator => side.getByLabel(label, { exact: true }).first()
  const heading = (text: string): Locator => side.getByRole('heading', { name: text, exact: true }).first()

  // --- overview
  await home(page)
  await shot(page, 'gm-overview', {
    marks: [
      { n: 1, target: page.getByRole('button', { name: /Nazwa projektu/ }), pad: 6 },
      { n: 2, target: page.getByRole('tablist').first() },
      { n: 3, target: toolbar(page) },
      { n: 4, target: page.locator('.konvajs-content').first(), pad: -8 },
      { n: 5, target: side.getByRole('tablist') },
      { n: 6, target: page.getByRole('button', { name: 'Prezentacja' }) },
      { n: 7, target: page.getByRole('button', { name: 'Podgląd: widok gracza' }), pad: 4 },
      { n: 8, target: page.getByRole('button', { name: 'Dopasuj widok do zawartości' }) },
    ],
  })

  // --- project menu
  if (wanted('gm-project-menu')) {
    await page.getByRole('button', { name: 'Projekt', exact: true }).click()
    const menu = page.getByRole('menu')
    await expect(menu).toBeVisible()
    await shot(page, 'gm-project-menu', {
      clip: { x: 700, y: 0, width: 740, height: 300 },
      marks: [
        { n: 1, target: menu.getByRole('menuitem', { name: 'Nowy projekt' }) },
        { n: 2, target: menu.getByRole('menuitem', { name: /Projekty/ }) },
        { n: 3, target: menu.getByRole('menuitem', { name: /Importuj z pliku/ }) },
        { n: 4, target: menu.getByRole('menuitem', { name: 'Eksportuj do pliku' }) },
        { n: 5, target: menu.getByRole('menuitem', { name: /Eksport graficzny/ }) },
      ],
    })
    await page.keyboard.press('Escape')
  }

  // --- toolbar flyouts
  if (wanted('gm-flyout-token') || wanted('gm-flyout-wall')) {
    await home(page)
    await toolbar(page).getByRole('button', { name: 'Token', exact: true }).click()
    const tokenFlyout = page.getByTestId('token-flyout')
    await expect(tokenFlyout).toBeVisible()
    await shot(page, 'gm-flyout-token', {
      clip: { x: 0, y: 92, width: 420, height: 760 },
      marks: [
        { n: 1, target: toolbar(page).getByRole('button', { name: 'Token', exact: true }) },
        { n: 2, target: tokenFlyout.getByText('Archetyp tokenu') },
        { n: 3, target: tokenFlyout.getByRole('button', { name: /Zarządzaj archetypami/ }) },
      ],
    })
    await page.keyboard.press('Escape')
    await home(page)
    await toolbar(page).getByRole('button', { name: 'Ściana', exact: true }).click()
    const wallFlyout = page.getByTestId('wall-flyout')
    await expect(wallFlyout).toBeVisible()
    await shot(page, 'gm-flyout-wall', {
      clip: { x: 0, y: 92, width: 420, height: 380 },
      marks: [
        { n: 1, target: toolbar(page).getByRole('button', { name: 'Ściana', exact: true }) },
        { n: 2, target: wallFlyout.getByRole('button', { name: 'Do sufitu' }) },
        { n: 3, target: wallFlyout.getByRole('button', { name: /Niska osłona/ }) },
        { n: 4, target: wallFlyout.getByRole('button', { name: /Własna/ }) },
      ],
    })
    await page.keyboard.press('Escape')
    await home(page)
  }

  // --- context menu on a token
  if (wanted('gm-context-menu')) {
    await home(page)
    await clickWho(page, 'kasia', { button: 'right' })
    const menu = page.getByRole('menu')
    await expect(menu).toBeVisible()
    await shot(page, 'gm-context-menu', {
      clip: { x: 100, y: 0, width: 520, height: 520 },
      marks: [
        { n: 1, target: menu.getByRole('menuitem', { name: 'Zapisz jako archetyp…' }) },
        { n: 2, target: menu.getByRole('menuitem', { name: 'Postawa' }) },
        { n: 3, target: menu.getByRole('menuitem', { name: 'Obrażenia / Leczenie…' }) },
        { n: 4, target: menu.getByRole('menuitem', { name: 'Dodaj do biblioteki…' }) },
        { n: 5, target: menu.getByRole('menuitem', { name: 'Kolejność' }) },
      ],
    })
    await page.keyboard.press('Escape')
  }

  // --- token properties
  if (wanted('gm-props-token')) {
    await home(page)
    await selectWho(page, 'guard1', 'Cieć 1')
    await panelShot(page, 'gm-props-token', [
      { n: 1, target: field('Etykieta') },
      { n: 2, target: side.getByText('Archetyp', { exact: true }).first(), pad: 4 },
      { n: 3, target: field('Strona') },
      { n: 4, target: side.getByRole('button', { name: 'Zapisz jako archetyp…' }) },
      { n: 5, target: side.getByRole('checkbox', { name: 'Pokaż stożek widzenia' }) },
      { n: 6, target: field('Postawa (wysokość oczu)') },
      { n: 7, target: field('HP') },
      { n: 8, target: field('REF (inicjatywa)') },
      { n: 9, target: side.getByRole('checkbox', { name: 'Ukryj przed graczami' }) },
    ], { top: 236, bottom: 24 })
  }

  // --- wall: line of sight
  if (wanted('gm-props-wall')) {
    await home(page)
    await clickWho(page, 'lowWall')
    await expect(side.getByRole('checkbox', { name: 'Blokuje widok' })).toBeChecked()
    await panelShot(
      page,
      'gm-props-wall',
      [
      { n: 1, target: side.getByRole('checkbox', { name: 'Blokuje widok' }) },
      { n: 2, target: field('Wysokość') },
      { n: 3, target: field('Wysokość (m)') },
    ],
      { top: 680, bottom: 330 },
    )
  }

  // --- compound shape (tower)
  if (wanted('gm-props-compound')) {
    await home(page)
    await clickWho(page, 'tower')
    await expect(heading('Kształt złożony')).toBeVisible()
    await panelShot(
      page,
      'gm-props-compound',
      [
        { n: 1, target: heading('Kształt złożony') },
        { n: 2, target: field('Operacja') },
        { n: 3, target: side.getByRole('button', { name: 'Edytuj kształty' }) },
        { n: 4, target: side.getByRole('button', { name: 'Spłaszcz' }) },
        { n: 5, target: side.getByRole('button', { name: 'Rozłącz' }) },
        { n: 6, target: side.getByRole('checkbox', { name: 'Blokuje widok' }) },
      ],
      { top: 300, bottom: 400 },
    )
  }

  // --- combine two drawn shapes
  if (wanted('gm-combine')) {
    await home(page)
    await page.keyboard.press('r')
    await dragWorld(page, [30, -4], [36, 0])
    await page.keyboard.press('r')
    await dragWorld(page, [34, -2], [40, 0])
    await page.keyboard.press('v')
    await page.waitForTimeout(300)
    await clickWorld(page, 30, -2)
    await page.waitForTimeout(300)
    await clickWorld(page, 40, -1, { modifiers: ['Shift'] })
    await page.waitForTimeout(300)
    await expect(side.getByRole('heading', { name: 'Łączenie kształtów' })).toBeVisible()
    await shot(page, 'gm-combine', {
      marks: [
        { n: 1, target: worldBox(30, -4, 10, 4), pad: 6 },
        { n: 2, target: side.getByRole('heading', { name: 'Łączenie kształtów' }) },
        { n: 3, target: side.getByRole('button', { name: 'Połącz' }) },
        { n: 4, target: side.getByRole('button', { name: 'Odejmij' }) },
        { n: 5, target: side.getByRole('button', { name: 'Część wspólna' }) },
        { n: 6, target: side.getByRole('button', { name: 'Wyklucz' }) },
      ],
    })
    for (let i = 0; i < 2; i++) await page.keyboard.press('Control+z')
    await page.waitForTimeout(300)
  }

  // --- layers
  if (wanted('gm-layers')) {
    await home(page)
    await side.getByRole('tab', { name: 'Warstwy' }).click()
    await shot(page, 'gm-layers', {
      clip: { x: 1120, y: 92, width: 320, height: 470 },
      marks: [
        { n: 1, target: side.getByRole('button', { name: /Dodaj warstwę/ }) },
        { n: 2, target: side.getByRole('button', { name: /Ukryj warstwę Postacie/ }) },
        { n: 3, target: side.getByRole('button', { name: /Zablokuj warstwę Postacie/ }) },
        { n: 4, target: side.getByText('Wieża chłodnicza') },
        { n: 5, target: side.getByRole('button', { name: /Odblokuj elementy/ }) },
      ],
    })
    await side.getByRole('tab', { name: 'Właściwości' }).click()
  }
}
