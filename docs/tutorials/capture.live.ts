/** Screenshots that need a connected player: Prezentacja panel, player phone views, presence, laser. */
import { expect } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'
import { DEMO, GM_TALL, GM_VIEW, PHONE, clickWho, home, settleUi, shot, toolbar, wanted, w2p } from './capture.lib.ts'

const FAKE_LAN = 'http://192.168.1.20:8080'

/** Rewrites the host of the link shown by the app (LAN address) to the test server's origin. */
function toLocalUrl(link: string, baseURL: string): string {
  const url = new URL(link)
  return new URL(url.pathname + url.search + url.hash, baseURL).toString()
}

/** The GM interface on a phone: bottom toolbar, menu sheet. */
async function phoneGm(browser: Browser, baseURL: string): Promise<void> {
  if (!wanted('gm-phone-map') && !wanted('gm-phone-menu')) return
  const ctx = await browser.newContext({
    viewport: PHONE,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    colorScheme: 'dark',
    reducedMotion: 'reduce',
    baseURL,
  })
  ctx.setDefaultTimeout(15_000)
  const page = await ctx.newPage()
  await page.goto('/')
  await page.getByRole('button', { name: 'Menu projektu' }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: /Importuj z pliku/ }).click()
  await (await chooser).setFiles(DEMO)
  await page.waitForTimeout(1500)
  await settleUi(page)
  await page.waitForTimeout(1200)
  await shot(page, 'gm-phone-map', {
    marks: [
      { n: 1, target: page.getByRole('button', { name: 'Menu projektu' }), pad: 4 },
      { n: 2, target: page.getByRole('button', { name: 'Prezentacja' }), pad: 4 },
      { n: 3, target: page.getByRole('tablist').first() },
      { n: 4, target: page.getByRole('button', { name: 'Podgląd: widok gracza' }), pad: 4 },
      { n: 5, target: toolbar(page), pad: 0 },
      { n: 6, target: page.getByRole('button', { name: 'Właściwości i warstwy' }), pad: 4 },
    ],
  })
  await page.getByRole('button', { name: 'Menu projektu' }).click()
  await page.waitForTimeout(400)
  await shot(page, 'gm-phone-menu', {
    marks: [
      { n: 1, target: page.getByRole('button', { name: /Nowa scena/ }) },
      { n: 2, target: page.getByRole('button', { name: /Importuj z pliku/ }) },
      { n: 3, target: page.getByRole('button', { name: /Eksportuj do pliku/ }) },
      { n: 4, target: page.getByRole('button', { name: /Eksport graficzny/ }) },
    ],
  })
  await ctx.close()
}

export async function liveShots(gm: Page, browser: Browser, baseURL: string): Promise<void> {
  await phoneGm(browser, baseURL)
  await home(gm)

  // ---- GM opens the Prezentacja panel and reads the link
  await gm.getByRole('button', { name: 'Prezentacja' }).click()
  const dlg = gm.getByRole('dialog', { name: 'Prezentacja' })
  await expect(dlg).toBeVisible()
  await expect(dlg.getByText('połączono', { exact: true })).toBeVisible()
  const lan = dlg.getByLabel('Adres serwera w sieci lokalnej')
  await lan.fill(FAKE_LAN)
  const linkInput = dlg.getByRole('textbox', { name: 'Link dla graczy' })
  await expect(linkInput).toHaveValue(new RegExp(`^${FAKE_LAN}/player#room=`))
  const playerUrl = toLocalUrl(await linkInput.inputValue(), baseURL)
  await gm.keyboard.press('Escape')

  // ---- the player joins on a phone
  const pctx = await browser.newContext({
    viewport: PHONE,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    colorScheme: 'dark',
    reducedMotion: 'reduce',
    baseURL,
  })
  pctx.setDefaultTimeout(15_000)
  const player = await pctx.newPage()
  await player.goto(playerUrl)
  await expect(player.getByRole('heading', { name: 'Dołącz do sesji' })).toBeVisible()
  await player.addStyleTag({ content: '*,*::before,*::after{animation-duration:0s!important;transition-duration:0s!important}' })
  await player.getByRole('textbox', { name: 'Twoje imię' }).fill('Kasia')
  await player.getByRole('radio', { name: /różow|Róż/i }).first().click().catch(() => player.getByRole('radio').nth(2).click())
  await player.getByRole('textbox', { name: 'Twoje imię' }).blur()
  await shot(player, 'player-join', {
    clip: player.locator('form'),
    marks: [
      { n: 1, target: player.getByRole('textbox', { name: 'Twoje imię' }) },
      { n: 2, target: player.getByRole('radiogroup', { name: 'Kolor kursora' }) },
      { n: 3, target: player.getByRole('button', { name: 'Dołącz' }) },
      { n: 4, target: player.getByRole('link', { name: /Poradnik gracza/ }) },
    ],
  })
  await player.getByRole('button', { name: 'Dołącz' }).click()
  await expect(player.getByRole('tablist', { name: 'Widoki' })).toBeVisible()
  await player.waitForTimeout(1200)

  // ---- player map: zoom towards the party
  const canvas = player.locator('.konvajs-content').first()
  await expect(canvas).toBeVisible()
  const zoomIn = player.getByRole('button', { name: 'Powiększ', exact: true })
  for (let i = 0; i < 5; i++) await zoomIn.click()
  await player.waitForTimeout(400)
  const cb = (await canvas.boundingBox())!
  // pan: drag the map so the left part (the party) is in the middle
  await player.mouse.move(cb.x + 40, cb.y + cb.height * 0.5)
  await player.mouse.down()
  await player.mouse.move(cb.x + 340, cb.y + cb.height * 0.5, { steps: 8 })
  await player.mouse.up()
  await player.waitForTimeout(500)
  await shot(player, 'player-map', {
    marks: [
      { n: 1, target: player.getByRole('button', { name: /Zmień imię i kolor/ }), pad: 4 },
      { n: 2, target: player.getByRole('tablist', { name: 'Widoki' }) },
      { n: 3, target: player.getByRole('button', { name: 'Laser' }) },
      { n: 4, target: player.getByRole('button', { name: 'Powiększ', exact: true }), pad: 4 },
      { n: 5, target: player.getByRole('button', { name: 'Dopasuj widok do zawartości' }) },
      { n: 6, target: player.getByRole('link', { name: 'Pomoc' }), pad: 4 },
    ],
  })

  // ---- GM sees the player
  await gm.getByRole('button', { name: 'Prezentacja' }).click()
  await expect(dlg.getByRole('heading', { name: 'Połączeni gracze (1)' })).toBeVisible()
  if (wanted('gm-presentation')) {
    await gm.setViewportSize({ width: 1440, height: 1420 })
    await gm.waitForTimeout(500)
    // the real link and room code stay off the screenshot
    await linkInput.evaluate((el, value) => {
      ;(el as HTMLInputElement).value = value
    }, `${FAKE_LAN}/player#room=KOD-POKOJU-GENEROWANY-LOSOWO`)
    await shot(gm, 'gm-presentation', {
      clip: dlg,
      marks: [
        { n: 1, target: dlg.getByRole('button', { name: 'Otwórz okno graczy' }) },
        { n: 2, target: dlg.getByText(/Serwer sieciowy/) },
        { n: 3, target: lan },
        { n: 4, target: dlg.getByRole('button', { name: 'Kopiuj link' }) },
        { n: 5, target: dlg.getByRole('img', { name: /Kod QR/ }), pad: 4 },
        { n: 6, target: dlg.getByRole('button', { name: 'Nowy link' }) },
        { n: 7, target: dlg.getByRole('heading', { name: /Połączeni gracze/ }) },
        { n: 8, target: dlg.getByLabel('Mgła wojny') },
        { n: 9, target: dlg.getByLabel('Linia wzroku graczy') },
        { n: 10, target: dlg.getByLabel('Zamroź widok graczy') },
        { n: 11, target: dlg.getByText('Tokeny liczone do widoczności') },
      ],
    })
    await gm.setViewportSize(GM_VIEW)
  }
  await gm.keyboard.press('Escape')
  void GM_TALL

  // ---- presence: the player's cursor and viewport on the GM map
  if (wanted('gm-presence') || wanted('player-laser') || wanted('gm-laser')) {
    await home(gm)
    const pc = (await player.locator('.konvajs-content').first().boundingBox())!
    await player.mouse.move(pc.x + pc.width * 0.5, pc.y + pc.height * 0.3)
    for (let i = 0; i < 6; i++) {
      await player.mouse.move(pc.x + pc.width * (0.5 + i * 0.03), pc.y + pc.height * (0.3 + i * 0.04), { steps: 3 })
      await player.waitForTimeout(80)
    }
    await gm.waitForTimeout(700)
    await shot(gm, 'gm-presence', {
      marks: [
        { n: 1, target: { x: 468, y: 490, width: 56, height: 40 }, pad: 6 },
        { n: 2, target: { x: 699, y: 92, width: 9, height: 808 }, pad: 0 },
      ],
    })

    // GM laser: toggle the Laser button and hold on the map
    await gm.getByRole('button', { name: 'Laser' }).click()
    const target = w2p(10, 20)
    await gm.mouse.move(target.x - 40, target.y - 20)
    await gm.mouse.down()
    await gm.mouse.move(target.x, target.y, { steps: 6 })
    await gm.waitForTimeout(500)
    await shot(gm, 'gm-laser', {
      marks: [
        { n: 1, target: gm.getByRole('button', { name: 'Laser' }), pad: 4 },
        { n: 2, target: { x: target.x - 24, y: target.y - 24, width: 48, height: 48 } },
      ],
    })
    await player.waitForTimeout(300)
    await shot(player, 'player-laser', {
      marks: [{ n: 1, target: player.getByRole('button', { name: 'Laser' }), pad: 4 }],
    })
    await gm.mouse.up()
    await gm.getByRole('button', { name: 'Laser' }).click()
  }

  // ---- net + combat as the player sees them
  await player.getByRole('tab', { name: 'Sieć' }).click()
  await player.waitForTimeout(400)
  await shot(player, 'player-net', {
    marks: [
      { n: 1, target: player.getByRole('tab', { name: 'Sieć' }) },
      { n: 2, target: player.getByText('Piętro 1').first(), pad: 6 },
      { n: 3, target: player.getByText('Zabójca'), pad: 8 },
      { n: 4, target: player.getByText(/Hasło/), pad: 8 },
    ],
  })
  await player.getByRole('tab', { name: 'Walka' }).click()
  await player.waitForTimeout(400)
  await shot(player, 'player-combat', {
    marks: [
      { n: 1, target: player.getByRole('tab', { name: 'Walka' }) },
      { n: 2, target: player.getByText(/Runda/i).first(), pad: 6 },
      { n: 3, target: player.getByRole('listitem').first(), pad: 2 },
      { n: 4, target: player.getByRole('listitem').filter({ hasText: 'Snajper' }), pad: 2 },
      { n: 5, target: player.getByRole('listitem').filter({ hasText: 'Marek' }), pad: 2 },
    ],
  })

  // ---- rename
  await player.getByRole('tab', { name: 'Mapa' }).click()
  await player.getByRole('button', { name: /Zmień imię i kolor/ }).click()
  await expect(player.getByRole('heading', { name: 'Zmień imię i kolor' })).toBeVisible()
  await shot(player, 'player-rename', {
    clip: player.locator('form'),
    marks: [
      { n: 1, target: player.getByRole('textbox', { name: 'Twoje imię' }) },
      { n: 2, target: player.getByRole('radiogroup', { name: 'Kolor kursora' }) },
      { n: 3, target: player.getByRole('button', { name: 'Zapisz' }) },
    ],
  })
  await player.getByRole('button', { name: 'Anuluj' }).click()
  await player.waitForTimeout(300)

  // ---- connection problems
  await gm.close()
  await player.waitForTimeout(2500)
  await shot(player, 'player-gm-left', { marks: [{ n: 1, target: player.getByText('MG się rozłączył') }] })
  await pctx.close()
  void clickWho
}
