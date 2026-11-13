import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { addTokenViaMenu, mapPanel, openEditor, toLocalUrl } from './helpers.ts'

async function joinAs(player: Page, name: string): Promise<void> {
  await player.getByRole('textbox', { name: 'Twoje imię' }).fill(name)
  await player.getByRole('button', { name: 'Dołącz' }).click()
  await expect(player.getByRole('tablist', { name: 'Widoki' })).toBeVisible()
}

async function openPresentation(gm: Page) {
  await gm.getByRole('button', { name: 'Prezentacja' }).click()
  const dialog = gm.getByRole('dialog', { name: 'Prezentacja' })
  await expect(dialog).toBeVisible()
  return dialog
}

test('local player (BroadcastChannel) joins and never sees a token hidden from players', async ({ page, context }) => {
  await openEditor(page)

  // one visible and one hidden token, both added to the fight
  await addTokenViaMenu(page, [600, 400], 'Snajper')
  await addTokenViaMenu(page, [400, 250], 'Solo')
  await mapPanel(page).getByRole('checkbox', { name: 'Ukryj przed graczami' }).check()
  await page.getByRole('tab', { name: 'Walka' }).click()
  await page.getByRole('button', { name: 'Menu walki' }).click()
  await page.getByRole('menuitem', { name: 'Dodaj wszystkie tokeny' }).click()
  const gmFight = page.getByRole('list', { name: 'Kolejność tur' })
  await expect(gmFight.getByRole('listitem')).toHaveCount(2)

  const presentation = await openPresentation(page)
  await expect(presentation.getByRole('heading', { name: 'Połączeni gracze (0)' })).toBeVisible()
  await presentation.getByRole('checkbox', { name: 'Mgła wojny' }).check()
  await expect(presentation.getByRole('checkbox', { name: 'Mgła wojny' })).toBeChecked()

  const player = await context.newPage()
  await player.goto('/player')
  await expect(player.getByRole('heading', { name: 'Dołącz do sesji' })).toBeVisible()
  await joinAs(player, 'Kasia')

  await expect(presentation.getByRole('heading', { name: 'Połączeni gracze (1)' })).toBeVisible()
  await expect(presentation.getByRole('listitem').filter({ hasText: 'Kasia' })).toBeVisible()

  // fog off: the visible enemy token shows up in the player's fight list, the hidden one never does
  await presentation.getByRole('checkbox', { name: 'Mgła wojny' }).uncheck()
  await player.getByRole('tab', { name: 'Walka' }).click()
  const playerFight = player.getByRole('tabpanel')
  await expect(playerFight.getByText('Snajper 1')).toBeVisible()
  await expect(playerFight.getByText('Solo 1')).toHaveCount(0)

  // fog on again: the hidden token is still absent (and the hidden-token flag was not a one-off)
  await presentation.getByRole('checkbox', { name: 'Mgła wojny' }).check()
  await expect(playerFight.getByText('Solo 1')).toHaveCount(0)
  await expect(player.getByText('Solo 1')).toHaveCount(0)
})

test('player joins over the WebSocket relay from a separate browser context', async ({ page, browser, baseURL }) => {
  await openEditor(page)
  const presentation = await openPresentation(page)
  await expect(presentation.getByRole('status')).toContainText('połączono')

  const link = presentation.getByRole('textbox', { name: 'Link dla graczy' })
  await expect(link).toHaveValue(/#room=/)
  const playerUrl = toLocalUrl(await link.inputValue(), baseURL!)

  // different context = different storage, so BroadcastChannel cannot carry the join: only the relay can
  const remote = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } })
  try {
    const player = await remote.newPage()
    await player.goto(playerUrl)
    await joinAs(player, 'Zdalny')
    await expect(presentation.getByRole('heading', { name: 'Połączeni gracze (1)' })).toBeVisible()
    await expect(presentation.getByRole('listitem').filter({ hasText: 'Zdalny' })).toBeVisible()
  } finally {
    await remote.close()
  }
})
