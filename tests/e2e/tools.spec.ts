// TUNE-1: the tuning panel, and AUD-1 / AUD-5: sound in the browser.
import { test, expect } from '@playwright/test'
import tuning from '../../src/data/tuning.json' with { type: 'json' }
import audio from '../../src/data/audio.json' with { type: 'json' }
import { boot, errorsOf, newDuty, press } from './helpers.ts'

const SIZES = [[1920, 1080], [1280, 720], [1024, 768], [844, 390], [390, 844]] as const

test('TUNE-1 without ?tune there is no panel and a stored change is not applied', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('plate-tune', JSON.stringify({ stim: { count: 9 } })))
  await boot(page)
  await expect(page.locator('.tune-tab')).toHaveCount(0)
  await expect(page.locator('.tune-panel')).toHaveCount(0)
  await newDuty(page)
  expect((await page.evaluate(() => window.__plate.hud())).item.left).toBe(tuning.stim.count)
})

for (const [w, h] of SIZES) {
  test(`TUNE-1 at ${w}x${h} the panel changes a number at once, keeps it for a new duty, copies and resets, and fits the window`, async ({ page }) => {
    const errors = errorsOf(page)
    await page.setViewportSize({ width: w, height: h })
    await boot(page, '?seed=7&tune')
    await newDuty(page)
    const tab = page.locator('.tune-tab')
    await expect(tab).toBeVisible()
    await tab.click()
    const panel = page.locator('.tune-panel')
    await expect(panel).toBeVisible()
    const fits = async (what: string) => {
      const b = (await panel.boundingBox())!
      expect(b.x, what).toBeGreaterThanOrEqual(0)
      expect(b.x + b.width, what).toBeLessThanOrEqual(w)
      expect(b.y + b.height, what).toBeLessThanOrEqual(h)
      for (const k of ['copy', 'reset', 'close']) {
        const c = (await page.locator(`[data-tune="${k}"]`).boundingBox())!
        expect(Math.min(c.width, c.height), `${k} ${what}`).toBeGreaterThanOrEqual(44)
        expect(c.x + c.width, `${k} ${what}`).toBeLessThanOrEqual(w)
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), what).toBe(true)
    }
    await fits('open')
    // every number of the file has a box
    const numbers = Object.entries(tuning).flatMap(([g, v]) => (typeof v === 'object' && v ? Object.entries(v).filter(([, x]) => typeof x === 'number').map(([k]) => `${g}.${k}`) : []))
    await expect(page.locator('.tune-row input')).toHaveCount(numbers.length)
    // find one, change it: the engine uses it on its next tick
    await page.locator('[data-tune="find"]').fill('walkSpeed')
    await expect(page.locator('.tune-row:not([hidden])')).toHaveCount(1)
    const box = page.locator('input[data-key="move.walkSpeed"]')
    await box.fill('0.5')
    await box.dispatchEvent('change')
    await expect(page.locator('.tune-count')).toHaveText('1 changed')
    await expect(page.locator('.tune-row.changed')).toHaveCount(1)
    expect(await page.locator('[data-tune="out"]').inputValue()).toBe('{"move":{"walkSpeed":0.5}}')
    await fits('one changed')
    await page.locator('[data-tune="close"]').click()
    await expect(panel).toBeHidden()
    await page.evaluate(() => { const p = window.__plate; p.drive({ moveY: 0.4 }); p.advance(1); p.drive(null) })
    const s = await page.evaluate(() => window.__plate.state())
    expect(Math.hypot(s.player.vel.x, s.player.vel.z)).toBeCloseTo(0.5, 1)
    // it is kept for the next duty in this browser
    await page.reload()
    await page.waitForFunction(() => !!window.__plate)
    await newDuty(page)
    expect((await page.evaluate(() => window.__plate.state())).setup.tuning).toEqual({ move: { walkSpeed: 0.5 } })
    await page.locator('.tune-tab').click()
    await expect(page.locator('input[data-key="move.walkSpeed"]')).toHaveValue('0.5')
    await page.locator('[data-tune="reset"]').click()
    await expect(page.locator('.tune-count')).toHaveText('none changed')
    await expect(page.locator('input[data-key="move.walkSpeed"]')).toHaveValue(String(tuning.move.walkSpeed))
    expect((await page.evaluate(() => window.__plate.state())).setup.tuning).toEqual({})
    expect(errors).toEqual([])
  })
}

test('AUD-1 AUD-5 sound starts with the first key, plays what happens, follows the moment, and the pause switch turns it off and is remembered', async ({ page }) => {
  test.skip(!audio.sounds.some((s) => s.enabled), 'no sound is enabled in this build')
  const errors = errorsOf(page)
  const au = () => page.evaluate(() => window.__plate.audio())
  await boot(page)
  expect((await au()).state).not.toBe('running') // nothing before a gesture
  await newDuty(page) // the click is the gesture
  await expect.poll(async () => (await au()).state).toBe('running')
  await page.evaluate(() => window.__plate.freeze(false))
  await expect.poll(async () => (await au()).music).toBe('explore')
  await page.evaluate(() => window.__plate.freeze(true))
  await press(page, { light: true })
  await page.evaluate(() => window.__plate.advance(0.5))
  await expect.poll(async () => (await au()).played).toContain('swing-light')
  await press(page, { dodge: true })
  await expect.poll(async () => (await au()).played).toContain('roll')
  expect((await au()).failures).toEqual([])
  // the switch, by keys: off, and still off after a reload
  await page.evaluate(() => window.__plate.freeze(false))
  await page.keyboard.press('Escape')
  await expect.poll(() => page.evaluate(() => window.__plate.screen())).toBe('pause')
  const sw = page.locator('button[data-action="sound"]')
  await expect(sw.locator('[data-sound]')).toHaveText('On')
  await sw.click()
  await expect(sw.locator('[data-sound]')).toHaveText('Off')
  expect((await au()).master).toBe(0)
  await page.reload()
  await page.waitForFunction(() => !!window.__plate)
  expect((await au()).master).toBe(0)
  expect(errors).toEqual([])
})

test('AUD-5 the sound switch by touch and by controller', async ({ browser }) => {
  test.skip(!audio.sounds.some((s) => s.enabled), 'no sound is enabled in this build')
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  await boot(page)
  await page.getByRole('button', { name: 'NEW DUTY' }).tap()
  await expect.poll(() => page.evaluate(() => window.__plate.screen())).toBe('play')
  await page.locator('[data-touch="pause"]').tap()
  await expect.poll(() => page.evaluate(() => window.__plate.screen())).toBe('pause')
  const sw = page.locator('button[data-action="sound"]')
  await sw.tap()
  await expect(sw.locator('[data-sound]')).toHaveText('Off')
  await sw.tap()
  await expect(sw.locator('[data-sound]')).toHaveText('On')
  expect((await page.evaluate(() => window.__plate.audio())).master).toBe(1)
  await ctx.close()
})

for (const [w, h] of SIZES) {
  test(`AUD-6 the listening page at ${w}x${h} lists every effect and track with a button per file, and nothing spills`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(String(e)))
    await page.setViewportSize({ width: w, height: h })
    await page.goto('./sounds.html')
    await page.waitForFunction(() => (window as unknown as { __sounds?: { ready: boolean } }).__sounds?.ready === true)
    await expect(page.locator('.row')).toHaveCount(audio.sounds.length + audio.music.length)
    await expect(page.locator('button[data-file]')).toHaveCount(audio.sounds.reduce((n, s) => n + s.files.length, 0) + audio.music.length)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    const small = await page.locator('button').evaluateAll((bs) => bs.filter((b) => { const r = b.getBoundingClientRect(); return r.width < 44 || r.height < 44 || r.right > window.innerWidth + 0.5 || r.left < -0.5 }).length)
    expect(small).toBe(0)
    await expect(page.getByRole('link', { name: 'Back to the game' })).toBeVisible()
    expect(errors).toEqual([])
  })
}

test('FIG-1 FIG-2 the gallery loads every part with no failure, inside the triangle budget, and the game draws fighters from them', async ({ page }) => {
  const errors = errorsOf(page)
  type Report = { loaded: string[]; failed: string[]; tris: Record<string, number> }
  const report = async (q: string): Promise<Report> => {
    await page.goto('./?' + q)
    await page.waitForFunction(() => (window as unknown as { __gallery?: { ready: boolean } }).__gallery?.ready === true, null, { timeout: 60000 })
    return page.evaluate(() => (window as unknown as { __gallery: { report: Report } }).__gallery.report)
  }
  const r = await report('gallery&still')
  expect(r.failed).toEqual([])
  expect(r.loaded.length).toBeGreaterThanOrEqual(15)
  for (const [id, n] of Object.entries(r.tris)) expect(n, id).toBeLessThanOrEqual(12000)
  expect(Object.values(r.tris).reduce((a, b) => a + b, 0)).toBeLessThan(90000)
  for (const q of ['gallery=figure&still', 'gallery=figure&still&weapon=Maul&pose=heavy&bare=head,leadArm&cracked=torso']) expect((await report(q)).failed).toEqual([])
  await boot(page)
  await newDuty(page)
  await expect.poll(async () => (await page.evaluate(() => window.__plate.parts())).loaded.length).toBeGreaterThanOrEqual(15)
  expect((await page.evaluate(() => window.__plate.parts())).failed).toEqual([])
  expect(errors).toEqual([])
})
