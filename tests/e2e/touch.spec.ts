// TOUCH-1..6: a phone plays the whole build by touch alone. Fingers are touch pointer events sent to whatever element
// is really under that point, so a control that is covered or lets the touch fall through fails here.
import { test, expect, type Browser, type Page } from '@playwright/test'
import tuning from '../../src/data/tuning.json' with { type: 'json' }
import { boot, errorsOf, layoutProblems, leaveMuster } from './helpers.ts'

async function phone(browser: Browser, width: number, height: number): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 })
  return ctx.newPage()
}

/** One finger event at a point, delivered to the element under it. Returns that element's id or tag. */
async function finger(page: Page, type: 'pointerdown' | 'pointermove' | 'pointerup', id: number, x: number, y: number, sel?: string): Promise<string> {
  return page.evaluate(([type, id, x, y, sel]) => {
    // a finger that is already down keeps talking to the view it landed on, as pointer capture does on a real phone
    const el = (sel ? document.querySelector(sel as string) : type === 'pointerdown' ? document.elementFromPoint(x as number, y as number) : document.querySelector('#view'))!
    el.dispatchEvent(new PointerEvent(type as string, { pointerId: id as number, pointerType: 'touch', clientX: x as number, clientY: y as number, bubbles: true, cancelable: true, isPrimary: id === 1 }))
    return el.closest('[data-touch]')?.getAttribute('data-touch') ?? el.closest('[id]')?.id ?? el.tagName
  }, [type, id, x, y, sel ?? null] as const)
}
const centre = async (page: Page, sel: string) => { const b = (await page.locator(sel).boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 } }
const adv = (page: Page, sec: number) => page.evaluate((s) => window.__plate.advance(s), sec)
const st = (page: Page) => page.evaluate(() => window.__plate.state())

/** Tap an on-screen button so fast that no frame falls between the finger landing and lifting. */
async function flick(page: Page, sel: string, id = 8): Promise<void> {
  const c = await centre(page, sel)
  await finger(page, 'pointerdown', id, c.x, c.y)
  await finger(page, 'pointerup', id, c.x, c.y, sel)
}

/** Press an on-screen button with a finger for `sec` of game time. */
async function hold(page: Page, sel: string, sec: number, id = 9): Promise<void> {
  const c = await centre(page, sel)
  expect(await finger(page, 'pointerdown', id, c.x, c.y), `${sel} takes the touch`).toBe(await page.locator(sel).evaluate((el) => el.getAttribute('data-touch') ?? el.id))
  await adv(page, sec)
  await finger(page, 'pointerup', id, c.x, c.y, sel)
  await adv(page, 2 / 60)
}

async function startDuty(page: Page): Promise<void> {
  await boot(page)
  await page.evaluate(() => window.__plate.freeze(true))
  await page.getByRole('button', { name: 'NEW DUTY' }).tap()
  if ((await page.evaluate(() => window.__plate.modal())) === 'confirm') await page.getByRole('button', { name: 'YES' }).tap()
  await expect.poll(() => page.evaluate(() => window.__plate.screen())).toBe('play')
  await adv(page, 0.1)
}

for (const [w, h, name] of [[390, 844, 'portrait'], [844, 390, 'landscape']] as const) {
  test(`TOUCH-1 TOUCH-2 TOUCH-3 TOUCH-4 TOUCH-5 a phone in ${name} plays the whole loop by touch alone`, async ({ browser }) => {
    const page = await phone(browser, w, h)
    const errors = errorsOf(page)
    await boot(page)
    // TOUCH-1: a phone starts on touch, and nothing sends the player for other hardware
    expect(await page.evaluate(() => window.__plate.device())).toBe('touch')
    await expect(page.locator('#title')).not.toContainText(/needs a controller|come later/i)
    await page.getByRole('button', { name: 'CONTROLS' }).tap()
    await expect(page.locator('#controls')).toContainText('Left thumb: drag anywhere')
    await expect(page.locator('#controls td', { hasText: 'W A S D' })).toBeHidden()
    await page.getByRole('button', { name: 'BACK' }).tap()
    await startDuty(page)
    await expect(page.locator('#touch')).toBeVisible()
    await expect(page.locator('#hints')).toBeHidden()

    // TOUCH-2: the stick appears under the left thumb and is analogue
    const sx = w * 0.22, sy = h * 0.72
    expect(await finger(page, 'pointerdown', 1, sx, sy)).toBe('view')
    await finger(page, 'pointermove', 1, sx, sy - 20) // a third of the way: a walk
    await adv(page, 1)
    await expect(page.locator('#stick')).toHaveClass(/held/)
    let s = await st(page)
    expect(Math.hypot(s.player.vel.x, s.player.vel.z)).toBeCloseTo(tuning.move.walkSpeed, 1)
    await finger(page, 'pointermove', 1, sx, sy - 90) // past the rim: a run, no faster
    await adv(page, 1)
    s = await st(page)
    expect(Math.hypot(s.player.vel.x, s.player.vel.z)).toBeCloseTo(tuning.move.runSpeed, 1)
    expect(s.player.pos.z).toBeGreaterThan(4)

    // TOUCH-3 and TOUCH-5: a second finger on the right turns the camera while the first keeps walking
    const lx = w * 0.72, ly = h * 0.45
    const z0 = s.player.pos.z, yaw0 = (await page.evaluate(() => window.__plate.camera())).yaw
    expect(await finger(page, 'pointerdown', 2, lx, ly)).toBe('view')
    await finger(page, 'pointermove', 2, lx - 50, ly)
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))) // the camera turn is taken once a frame
    await page.evaluate(() => window.__plate.freeze(false))
    await expect.poll(async () => (await page.evaluate(() => window.__plate.camera())).yaw).toBeGreaterThan(yaw0 + 0.25)
    await page.evaluate(() => window.__plate.freeze(true))
    await finger(page, 'pointerup', 2, lx - 50, ly)
    expect((await st(page)).player.pos.z).not.toBe(z0)

    // TOUCH-4 and TOUCH-5: ROLL tapped with a third finger while the stick is held rolls; held, it sprints
    await hold(page, '[data-touch="dodge"]', 0.05)
    expect((await st(page)).stats.rolls).toBe(1)
    await adv(page, 1.2)
    const c = await centre(page, '[data-touch="dodge"]')
    await finger(page, 'pointerdown', 3, c.x, c.y)
    await adv(page, 0.6)
    expect((await st(page)).player.sprinting).toBe(true)
    await finger(page, 'pointerup', 3, c.x, c.y, '[data-touch="dodge"]')
    await adv(page, 0.1)
    expect((await st(page)).stats.rolls).toBe(1)
    // let go of the stick: the player stops, and ROLL alone is a backstep
    await finger(page, 'pointerup', 1, sx, sy - 90)
    await adv(page, 0.6)
    s = await st(page)
    expect(Math.hypot(s.player.vel.x, s.player.vel.z)).toBe(0)
    await expect(page.locator('#stick')).not.toHaveClass(/held/)
    await hold(page, '[data-touch="dodge"]', 0.05)
    expect((await st(page)).stats.backsteps).toBe(1)
    await adv(page, 1)

    // TOUCH-4: the rest prompt is its own button
    await page.evaluate(() => window.__plate.place(4.5, 6, 1.5708))
    await adv(page, 0.1)
    await expect(page.locator('#prompt')).toContainText(/TAP\s*REST/i)
    await hold(page, '#prompt', 0.05)
    await adv(page, 2)
    expect((await st(page)).stats.rests).toBe(1)
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('plate-save')!).summary.rests)).toBe(1)
    // the rest opened the Muster Point sheet; BACK TO DUTY is tapped like any button
    await expect.poll(() => page.evaluate(() => window.__plate.screen())).toBe('muster')
    await page.evaluate(() => window.__plate.freeze(false))
    await page.getByRole('button', { name: 'BACK TO DUTY' }).tap()
    await expect.poll(() => page.evaluate(() => window.__plate.screen())).toBe('play')
    await page.evaluate(() => window.__plate.freeze(true))

    // TOUCH-4: LOCK locks on; TOUCH-3: locked, a swipe on the right picks a zone and does not turn the camera
    await page.evaluate(() => { const p = window.__plate; p.place(0, 25, 0); p.look(0, -0.2) })
    await hold(page, '[data-touch="lock"]', 0.05)
    expect((await st(page)).player.lock?.id).toBe('dummy-1')
    await expect(page.locator('#target')).toBeVisible()
    await expect(page.locator('.swipe-note')).toBeVisible()
    const swipe = async (dx: number, dy: number) => {
      await finger(page, 'pointerdown', 2, lx, ly)
      await finger(page, 'pointermove', 2, lx + dx, ly + dy)
      await adv(page, 0.1)
      await finger(page, 'pointerup', 2, lx + dx, ly + dy)
      await adv(page, 0.1)
    }
    await swipe(0, -40)
    expect((await st(page)).player.lock?.zone).toBe('head')
    await swipe(-40, 0)
    expect((await st(page)).player.lock?.zone).toBe('leadArm') // the dummy faces us: its lead arm is on our left
    await swipe(40, 0)
    expect((await st(page)).player.lock?.zone).toBe('torso')
    await swipe(0, 40)
    expect((await st(page)).player.lock?.zone).toBe('legs')
    expect(Math.abs((await page.evaluate(() => window.__plate.camera())).yaw)).toBeLessThan(0.05)
    await hold(page, '[data-touch="lock"]', 0.05)
    expect((await st(page)).player.lock).toBeNull()

    // TOUCH-4: pause, and every menu, by tapping
    await page.evaluate(() => window.__plate.freeze(false))
    await page.locator('[data-touch="pause"]').tap()
    await expect.poll(() => page.evaluate(() => window.__plate.screen())).toBe('pause')
    await page.getByRole('button', { name: 'RESUME' }).tap()
    await expect.poll(() => page.evaluate(() => window.__plate.screen())).toBe('play')
    await page.locator('[data-touch="pause"]').tap()
    await page.getByRole('button', { name: 'QUIT TO THE ROSTER' }).tap()
    await page.getByRole('button', { name: 'YES' }).tap()
    await expect(page.getByRole('button', { name: 'CONTINUE' })).toBeVisible()
    await page.evaluate(() => window.__plate.freeze(true))
    await page.getByRole('button', { name: 'CONTINUE' }).tap()
    await expect.poll(() => page.evaluate(() => window.__plate.screen())).toBe('play')
    expect((await st(page)).stats.rests).toBe(1)
    expect(await page.evaluate(() => window.__plate.device())).toBe('touch') // the taps' made-up mouse events did not switch it
    expect(errors).toEqual([])
    await page.context().close()
  })
}

for (const [w, h] of [[390, 844], [844, 390], [360, 640], [1024, 768]] as const) {
  test(`TOUCH-6 touch layout at ${w}x${h}: controls are thumb-sized, in the window and clear of every card`, async ({ browser }) => {
    const page = await phone(browser, w, h)
    const check = async (what: string) => {
      expect(await layoutProblems(page), what).toEqual([])
      for (const sel of ['dodge', 'lock', 'pause', 'light', 'heavy', 'guard', 'parry', 'item', 'swap'].map((k) => `[data-touch="${k}"]`)) {
        const b = (await page.locator(sel).boundingBox())!
        expect(Math.min(b.width, b.height), `${sel} ${what}`).toBeGreaterThanOrEqual(48)
        const c = { x: b.x + b.width / 2, y: b.y + b.height / 2 }
        expect(await page.evaluate(([x, y]) => (document.elementFromPoint(x, y) as HTMLElement).closest('[data-touch]')?.getAttribute('data-touch') ?? null, [c.x, c.y]), `${sel} is on top, ${what}`).toBe(sel.slice(13, -2))
      }
    }
    await boot(page)
    expect(await layoutProblems(page), 'title').toEqual([])
    await page.getByRole('button', { name: 'CONTROLS' }).tap()
    expect(await layoutProblems(page), 'controls form').toEqual([])
    await page.getByRole('button', { name: 'BACK' }).tap()
    await startDuty(page)
    await check('HUD with the start slip')
    await adv(page, 3)
    // the stick, held at the far corner of its half
    await finger(page, 'pointerdown', 1, 70, h - 70)
    await finger(page, 'pointermove', 1, 70, h - 130)
    await adv(page, 0.2)
    await check('stick held')
    await finger(page, 'pointerup', 1, 70, h - 130)
    await page.evaluate(() => window.__plate.place(4.5, 6, 1.5708))
    await adv(page, 0.1)
    await expect(page.locator('#prompt')).toBeVisible()
    expect((await page.locator('#prompt').boundingBox())!.height).toBeGreaterThanOrEqual(48)
    await check('rest prompt')
    await hold(page, '#prompt', 0.05)
    await adv(page, 1.7)
    await leaveMuster(page)
    await check('rested slip')
    await adv(page, 3)
    await page.evaluate(() => { const p = window.__plate; p.place(0, 25, 0); p.look(0, -0.2) })
    await hold(page, '[data-touch="lock"]', 0.05)
    await expect(page.locator('#target')).toBeVisible()
    await page.evaluate(() => { window.__plate.state().player.stamina = 0; window.__plate.state().player.staminaWait = 600 })
    await finger(page, 'pointerdown', 1, 70, h - 70)
    await finger(page, 'pointermove', 1, 130, h - 70)
    await hold(page, '[data-touch="dodge"]', 0.05)
    await expect(page.locator('#slip')).toHaveText('No stamina')
    await check('target card, refusal slip, stick held')
    await page.evaluate(() => window.__plate.freeze(false))
    await page.locator('[data-touch="pause"]').tap()
    await expect.poll(() => page.evaluate(() => window.__plate.screen())).toBe('pause')
    expect(await layoutProblems(page), 'pause').toEqual([])
    await page.context().close()
  })
}

test('TOUCH-7 a tap that begins and ends between two frames still swings, rolls and swaps', async ({ browser }) => {
  const page = await phone(browser, 390, 844)
  await startDuty(page)
  await flick(page, '[data-touch="light"]')
  await adv(page, 0.1)
  expect((await st(page)).stats.swings, 'one quick HIT is one swing').toBe(1)
  await adv(page, 1.5)
  await flick(page, '[data-touch="dodge"]')
  await adv(page, 1 / 60) // one frame sees it down; the roll fires when the next sees it lifted
  await adv(page, 0.2)
  const s = await st(page)
  expect(s.stats.rolls + s.stats.backsteps, 'one quick ROLL is one dodge').toBe(1)
  await adv(page, 1.5)
  const before = (await st(page)).player.weapon
  await flick(page, '[data-touch="swap"]')
  await adv(page, 0.2)
  expect((await st(page)).player.weapon).not.toBe(before)
  // and nothing stays held afterwards
  await adv(page, 2)
  expect((await st(page)).stats.swings).toBe(1)
  await page.context().close()
})
