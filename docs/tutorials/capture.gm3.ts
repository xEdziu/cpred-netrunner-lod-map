/** GM screenshots, part 3: combat, export, help, phone. */
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { GM_VIEW, PHONE, home, shot, sidePanel, wanted } from './capture.lib.ts'

export async function gmShots3(page: Page): Promise<void> {
  const side = sidePanel(page)

  // --- combat tracker
  if (wanted('gm-combat') || wanted('gm-damage')) {
    await home(page)
    await side.getByRole('tab', { name: 'Walka' }).click()
    await page.waitForTimeout(400)
    await shot(page, 'gm-combat', {
      clip: { x: 1120, y: 92, width: 320, height: 808 },
      marks: [
        { n: 1, target: side.getByRole('heading', { name: /Runda/ }) },
        { n: 2, target: side.getByRole('button', { name: 'Menu walki' }) },
        { n: 3, target: side.getByRole('button', { name: 'Następny' }) },
        { n: 4, target: side.getByRole('textbox', { name: 'Inicjatywa: Zabójca' }), pad: 4 },
        { n: 5, target: side.getByRole('button', { name: 'Obrażenia −1: Marek' }), pad: 4 },
        { n: 6, target: side.getByText('Ciężko ranny') },
        { n: 7, target: side.getByRole('meter', { name: 'REZ' }), pad: 8 },
      ],
    })
    await side.getByRole('button', { name: 'Obrażenia / leczenie: Cieć 1' }).click()
    const dlg = page.getByRole('dialog')
    await expect(dlg).toBeVisible()
    await shot(page, 'gm-damage', { clip: dlg })
    await page.keyboard.press('Escape')
    await side.getByRole('tab', { name: 'Właściwości' }).click()
  }

  // --- graphic export dialog
  if (wanted('gm-export') || wanted('gm-export-pdf')) {
    await home(page)
    await page.setViewportSize({ width: 1440, height: 1400 })
    await page.getByRole('button', { name: 'Projekt', exact: true }).click()
    await page.getByRole('menuitem', { name: /Eksport graficzny/ }).click()
    const dlg = page.getByRole('dialog', { name: 'Eksport graficzny' })
    await expect(dlg).toBeVisible()
    await dlg.getByRole('heading', { name: 'Eksport graficzny' }).click()
    await page.waitForTimeout(1200)
    await shot(page, 'gm-export', {
      clip: dlg,
      marks: [
        { n: 1, target: dlg.getByRole('group', { name: 'Widok' }) },
        { n: 2, target: dlg.getByText('Warstwy', { exact: true }).first(), pad: 6 },
        { n: 3, target: dlg.getByLabel('Wersja dla graczy') },
        { n: 4, target: dlg.getByRole('group', { name: 'Format pliku' }) },
        { n: 5, target: dlg.getByRole('button', { name: 'Eksportuj' }) },
      ],
    })
    await dlg.getByRole('button', { name: 'PDF', exact: true }).click()
    await dlg.getByRole('button', { name: /Skala 1:1/ }).click()
    await dlg.getByRole('heading', { name: 'Eksport graficzny' }).click()
    await page.waitForTimeout(1200)
    await shot(page, 'gm-export-pdf', {
      clip: dlg,
      marks: [
        { n: 1, target: dlg.getByRole('group', { name: 'Format pliku' }) },
        { n: 2, target: dlg.getByText('Papier', { exact: true }), pad: 6 },
        { n: 3, target: dlg.getByRole('group', { name: 'Skala mapy' }) },
        { n: 4, target: dlg.getByTestId('pdf-pages'), pad: 6 },
      ],
    })
    await page.keyboard.press('Escape')
    await page.setViewportSize(GM_VIEW)
  }

  // --- help dialog
  if (wanted('gm-help')) {
    await home(page)
    await page.keyboard.press('?')
    const dlg = page.getByRole('dialog', { name: 'Skróty i pomoc' })
    await expect(dlg).toBeVisible()
    await dlg.getByRole('heading', { name: 'Skróty i pomoc' }).click()
    await shot(page, 'gm-help', {
      clip: dlg,
      marks: [
        { n: 1, target: dlg.getByTestId('tutorial-links'), pad: 6 },
        { n: 2, target: dlg.getByRole('heading', { name: 'Narzędzia' }), pad: 6 },
      ],
    })
    await page.keyboard.press('Escape')
  }
  void PHONE
}
