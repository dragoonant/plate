// UI-3: every screen and panel fits the window at five sizes, with nothing cut off, overlapping, covered or scrolling.
import { test, expect, type Page } from '@playwright/test'
import { boot, layoutProblems, leaveMuster, newDuty, press } from './helpers.ts'

const SIZES = [[1920, 1080], [1280, 720], [1024, 768], [844, 390], [390, 844]] as const

async function check(page: Page, what: string): Promise<void> {
  expect(await layoutProblems(page), what).toEqual([])
}

for (const [w, h] of SIZES) {
  test(`UI-3 layout at ${w}x${h}: title, forms, HUD, target card, prompt, slips, pause`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h })
    await boot(page)
    await check(page, 'title, no save')
    await page.getByRole('button', { name: 'CONTROLS' }).click()
    await check(page, 'controls form')
    await page.getByRole('button', { name: 'BACK' }).click()

    await newDuty(page)
    await page.evaluate(() => window.__plate.advance(0.1))
    await expect(page.locator('#slip')).toBeVisible()
    await check(page, 'HUD with the start slip')
    await page.evaluate(() => window.__plate.advance(3))

    // at the duty station: the prompt, then the rest and its slip
    await page.evaluate(() => window.__plate.place(4.5, 6, 1.5708))
    await page.evaluate(() => window.__plate.advance(0.1))
    await expect(page.locator('#prompt')).toBeVisible()
    await check(page, 'rest prompt')
    await press(page, { interact: true })
    await page.evaluate(() => window.__plate.advance(1.7))
    await expect(page.locator('#slip')).toHaveText('Rested · saved')
    await check(page, 'rested slip and prompt')
    await leaveMuster(page)
    await page.evaluate(() => window.__plate.advance(3))

    // locked on in the hall, with a zone, and the longest slip on top
    await page.evaluate(() => { const p = window.__plate; p.place(0, 25, 0); p.look(0, -0.2) })
    await press(page, { lock: true })
    await press(page, { zoneX: -1 })
    await expect(page.locator('#target')).toBeVisible()
    await expect(page.locator('#reticle')).toHaveJSProperty('hidden', false)
    await check(page, 'target card with a zone')
    await page.evaluate(() => { window.__plate.state().player.stamina = 0; window.__plate.state().player.staminaWait = 600 })
    await press(page, { dodge: true, moveX: 1 })
    await expect(page.locator('#slip')).toHaveText('No stamina')
    await check(page, 'target card and a refusal slip')

    await page.evaluate(() => window.__plate.freeze(false))
    await page.keyboard.press('Escape')
    await expect.poll(() => page.evaluate(() => window.__plate.screen())).toBe('pause')
    await check(page, 'pause')
    await page.getByRole('button', { name: 'CONTROLS' }).click()
    await check(page, 'controls over pause')
    await page.getByRole('button', { name: 'BACK' }).click()
    await page.getByRole('button', { name: 'QUIT TO THE ROSTER' }).click()
    await check(page, 'confirm')
    await page.getByRole('button', { name: 'YES' }).click()
    await expect(page.getByRole('button', { name: 'CONTINUE' })).toBeVisible()
    await check(page, 'title with a save')

    // the worst title: a refused save, so the reason, DISCARD and every note show at once
    await page.evaluate(() => localStorage.setItem('plate-save', JSON.stringify({ game: 'plate', version: 99 })))
    await page.reload()
    await page.waitForFunction(() => !!window.__plate)
    await expect(page.locator('[data-save-note]')).toContainText('another version')
    await check(page, 'title with a refused save')
  })
}
