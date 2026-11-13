/** GM screenshots, part 2: line of sight, library, devices, NET, Cyberdeck. */
import { expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { GM_TALL, GM_VIEW, boxOf, clickWho, home, shot, sidePanel, wanted, worldBox } from './capture.lib.ts'

export async function gmShots2(page: Page): Promise<void> {
  const side = sidePanel(page)

  // --- player-view preview (overlay + full)
  if (wanted('gm-sight-overlay') || wanted('gm-sight-full')) {
    await home(page)
    const toggle = page.getByRole('button', { name: 'Podgląd: widok gracza' })
    const choose = async (name: string): Promise<void> => {
      await toggle.click()
      await page.getByRole('menuitemradio', { name }).click()
      await page.keyboard.press('Escape')
    }
    await choose('Wszyscy gracze')
    await choose('Nakładka')
    await page.waitForTimeout(500)
    await shot(page, 'gm-sight-overlay', {
      marks: [
        { n: 1, target: toggle, pad: 4 },
        { n: 2, target: worldBox(2, 2, 18, 30), pad: -4 },
        { n: 3, target: worldBox(20, 2, 16, 11), pad: -4 },
      ],
    })
    await choose('Pełny podgląd')
    await page.waitForTimeout(700)
    await shot(page, 'gm-sight-full')
    await choose('Nakładka')
    await choose('Wyłączony')
    await page.waitForTimeout(300)
  }

  // --- „Czy A widzi B?”
  if (wanted('gm-pair-sight')) {
    await home(page)
    await clickWho(page, 'kasia')
    await clickWho(page, 'drone', { modifiers: ['Shift'] })
    await expect(page.getByTestId('pair-sight')).toBeVisible()
    await shot(page, 'gm-pair-sight', {
      clip: { x: 1120, y: 92, width: 320, height: 300 },
      marks: [{ n: 1, target: page.getByTestId('pair-sight'), pad: 6 }],
    })
  }

  // --- object library
  if (wanted('gm-library-add') || wanted('gm-library')) {
    await home(page)
    await clickWho(page, 'containers')
    await side.getByRole('button', { name: /Dodaj do biblioteki/ }).click()
    const dlg = page.getByRole('dialog', { name: 'Dodaj do biblioteki' })
    await expect(dlg).toBeVisible()
    await dlg.getByRole('textbox', { name: 'Nazwa' }).fill('Stos kontenerów')
    await dlg.getByRole('textbox', { name: /Tagi/ }).fill('magazyn, osłona')
    await shot(page, 'gm-library-add', {
      clip: dlg,
      marks: [
        { n: 1, target: dlg.getByRole('img', { name: 'Podgląd obiektu' }) },
        { n: 2, target: dlg.getByRole('textbox', { name: 'Nazwa' }) },
        { n: 3, target: dlg.getByRole('textbox', { name: /Tagi/ }) },
        { n: 4, target: dlg.getByRole('button', { name: 'Dodaj do biblioteki' }) },
      ],
    })
    await dlg.getByRole('button', { name: 'Dodaj do biblioteki' }).click()
    await expect(dlg).toBeHidden()
    await page.keyboard.press('Escape')
    await clickWho(page, 'tower')
    await side.getByRole('button', { name: /Dodaj do biblioteki/ }).click()
    await dlg.getByRole('textbox', { name: 'Nazwa' }).fill('Wieża chłodnicza')
    await dlg.getByRole('textbox', { name: /Tagi/ }).fill('przemysł,')
    await dlg.getByRole('button', { name: 'Dodaj do biblioteki' }).click()
    await expect(dlg).toBeHidden()
    await page.keyboard.press('Escape')
    await side.getByRole('tab', { name: 'Biblioteka' }).click()
    await page.waitForTimeout(500)
    await shot(page, 'gm-library', {
      clip: { x: 1120, y: 92, width: 320, height: 330 },
      marks: [
        { n: 1, target: side.getByPlaceholder(/Szukaj/) },
        { n: 2, target: side.getByText('Stos kontenerów').first(), pad: 28 },
        { n: 3, target: side.getByRole('button', { name: /Importuj|Eksportuj/ }).first() },
      ],
    })
    await side.getByRole('tab', { name: 'Właściwości' }).click()
  }

  // --- device + link to a NET node
  if (wanted('gm-device')) {
    await home(page)
    await clickWho(page, 'camera2')
    await expect(side.getByRole('heading', { name: 'Urządzenie' })).toBeVisible()
    await shot(page, 'gm-device', {
      marks: [
        { n: 1, target: worldBox(27.2, 2.7, 1.6, 1.6), pad: 8 },
        { n: 2, target: worldBox(41.2, 23.2, 1.6, 1.6), pad: 8 },
        { n: 3, target: side.getByRole('heading', { name: 'Urządzenie' }) },
        { n: 4, target: side.getByLabel('Węzeł kontrolny') },
        { n: 5, target: side.getByRole('button', { name: 'Przejdź do węzła' }) },
      ],
    })
  }

  await netShots(page)
  await deckShots(page)
}

async function netShots(page: Page): Promise<void> {
  const side = sidePanel(page)
  void side
  await home(page)
  await page.getByRole('tab', { name: 'Sieć', exact: true }).click()
  await page.waitForTimeout(600)
  const netSide = page.getByRole('complementary').last()
  const netTabs = netSide.getByRole('tablist')
  await shot(page, 'gm-net', {
    marks: [
      { n: 1, target: page.getByLabel('Poziom trudności', { exact: false }).first() },
      { n: 2, target: page.getByRole('button', { name: /Generuj/ }) },
      { n: 3, target: page.getByText(/Szacunkowy koszt/) },
      { n: 4, target: { x: 14, y: 156, width: 168, height: 354 }, pad: 0 },
      { n: 5, target: { x: 150, y: 164, width: 28, height: 24 }, pad: 6 },
      { n: 6, target: netTabs },
    ],
  })

  // a floor selected: its panel (tall)
  await page.mouse.click(90, 440)
  await page.waitForTimeout(400)
  if (wanted('gm-net-floor')) {
    await page.setViewportSize(GM_TALL)
    await page.waitForTimeout(300)
    const panel = netSide
    const pbox = await boxOf(panel)
    await shot(page, 'gm-net-floor', {
      clip: { x: pbox.x, y: pbox.y, width: pbox.width, height: 760 },
      marks: [
        { n: 1, target: panel.getByRole('checkbox', { name: /Odsłonięte graczom/ }) },
        { n: 2, target: panel.getByRole('button', { name: /Węzeł kontrolny/ }).first() },
        { n: 3, target: panel.getByRole('button', { name: /LOD \/ Demon/ }) },
        { n: 4, target: panel.getByRole('button', { name: /Dodaj do walki/ }) },
        { n: 5, target: panel.getByText('Powiąż urządzenie').first(), pad: 8 },
      ],
    })
    await page.setViewportSize(GM_VIEW)
    await page.waitForTimeout(300)
  }

  // Karty tab
  if (wanted('gm-net-cards')) {
    await netSide.getByRole('tab', { name: 'Karty' }).click()
    await shot(page, 'gm-net-cards', { clip: netSide })
    await netSide.getByRole('tab', { name: 'Piętro' }).click()
  }

  // generator dialog
  if (wanted('gm-net-generator')) {
    await page.getByRole('button', { name: /Generuj/ }).click()
    const dlg = page.getByRole('dialog', { name: /Generator architektury/ })
    await expect(dlg).toBeVisible()
    await dlg.getByRole('textbox').first().fill('magazyn-hoshi')
    await dlg.getByRole('button', { name: 'Losuj' }).click()
    await expect(page.getByRole('list', { name: 'Podgląd architektury' })).toBeVisible()
    await page.setViewportSize({ width: 1440, height: 1100 })
    await page.waitForTimeout(300)
    await shot(page, 'gm-net-generator', {
      clip: dlg,
      marks: [
        { n: 1, target: dlg.getByLabel('Poziom trudności generatora') },
        { n: 2, target: dlg.getByText('Piętra', { exact: true }) },
        { n: 3, target: dlg.getByText('Seed', { exact: true }) },
        { n: 4, target: dlg.getByRole('button', { name: 'Losuj' }) },
        { n: 5, target: page.getByRole('list', { name: 'Podgląd architektury' }) },
        { n: 6, target: dlg.getByRole('button', { name: 'Zastosuj' }) },
      ],
    })
    await page.setViewportSize(GM_VIEW)
    await dlg.getByRole('button', { name: 'Anuluj' }).click()
    await expect(dlg).toBeHidden()
  }
}

async function deckShots(page: Page): Promise<void> {
  await home(page)
  await page.getByRole('tab', { name: 'Cyberdeck', exact: true }).click()
  await page.waitForTimeout(700)
  const card = (name: string): Locator => page.getByText(name, { exact: true }).first()
  await shot(page, 'gm-cyberdeck', {
    marks: [
      { n: 1, target: page.getByPlaceholder(/Szukaj/) },
      { n: 2, target: page.getByRole('button', { name: 'Czarny LOD', exact: true }) },
      { n: 3, target: page.getByRole('button', { name: 'Nowa karta' }) },
      { n: 4, target: page.getByRole('button', { name: 'Więcej działań biblioteki' }) },
      { n: 5, target: { x: 16, y: 206, width: 340, height: 207 }, pad: 0 },
    ],
  })
  void card

  if (wanted('gm-card-editor')) {
    await page.getByRole('button', { name: 'Nowa karta' }).click()
    const dlg = page.getByRole('dialog', { name: 'Nowa karta' })
    await expect(dlg).toBeVisible()
    await dlg.getByRole('radio', { name: 'Program' }).click()
    await dlg.getByRole('textbox', { name: 'Nazwa' }).fill('Szyfrant Hoshi')
    await dlg.getByRole('textbox', { name: 'ATK' }).fill('0')
    await dlg.getByRole('textbox', { name: 'OBR' }).fill('2')
    await dlg.getByRole('textbox', { name: 'REZ' }).fill('7')
    await dlg.getByRole('textbox', { name: 'Efekt' }).fill('Szyfruje transfer plików: +2 do obrony pliku, dopóki działa.')
    await dlg.getByRole('textbox', { name: 'Cena' }).fill('50 ed')
    await page.setViewportSize({ width: 1440, height: 1100 })
    await page.waitForTimeout(300)
    await shot(page, 'gm-card-editor', {
      clip: dlg,
      marks: [
        { n: 1, target: dlg.getByRole('radiogroup', { name: 'Typ karty' }) },
        { n: 2, target: dlg.getByRole('group', { name: 'Statystyki' }) },
        { n: 3, target: dlg.getByRole('textbox', { name: 'Efekt' }) },
        { n: 4, target: dlg.getByRole('button', { name: 'Wgraj skan' }) },
        { n: 5, target: dlg.getByRole('button', { name: 'Zapisz kartę' }) },
      ],
    })
    await page.setViewportSize(GM_VIEW)
    await dlg.getByRole('button', { name: 'Zapisz kartę' }).click()
    await expect(dlg).toBeHidden()
    await page.getByRole('button', { name: 'Własne', exact: true }).click()
    await page.waitForTimeout(400)
    await shot(page, 'gm-cyberdeck-own', { clip: { x: 0, y: 92, width: 720, height: 330 } })
    await page.getByRole('button', { name: 'Wszystkie', exact: true }).click()
  }
  await page.getByRole('tab', { name: 'Mapa', exact: true }).first().click()
}
