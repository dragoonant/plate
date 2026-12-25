// M2 in the browser: the plate HUD, plates that come off the figures, the fallen stamp, a duel fought by the pilot,
// and every fighting action by touch alone.
import { test, expect, type Browser, type Page } from '@playwright/test'
import tuning from '../../src/data/tuning.json' with { type: 'json' }
import { boot, errorsOf, layoutProblems, newDuty, press } from './helpers.ts'

const adv = (page: Page, sec: number) => page.evaluate((s) => window.__plate.advance(s), sec)
const st = (page: Page) => page.evaluate(() => window.__plate.state())
const SIZES = [[1920, 1080], [1280, 720], [1024, 768], [844, 390], [390, 844]] as const

/** Face the Warden in the yard with it held open, so a test can look at one moment of a fight. */
async function faceWarden(page: Page): Promise<void> {
  await page.evaluate(() => {
    const p = window.__plate
    p.place(0, 44.4, 0); p.look(0, -0.2)
    const w = p.state().targets.find((t) => t.kind === 'warden')!
    w.stun = { kind: 'floored', ticks: 600 }; w.act = 'stun'
  })
}

for (const [w, h] of SIZES) {
  test(`UI-7 at ${w}x${h} the cards show plate states, the target's health and Stance, OPEN, and the fallen stamp, all inside the window`, async ({ page }) => {
    const errors = errorsOf(page)
    await page.setViewportSize({ width: w, height: h })
    await boot(page)
    await newDuty(page)
    await adv(page, 3)
    await faceWarden(page)
    await press(page, { lock: true })
    await page.evaluate(() => {
      const s = window.__plate.state(), wd = s.targets.find((t) => t.kind === 'warden')!
      s.player.plates.head = null
      s.player.plates.legs!.integrity = 5
      wd.plates.leadArm = null
      wd.plates.torso!.integrity = 10
      wd.hp = wd.hpMax / 2; wd.stance = wd.stanceMax / 2
    })
    await adv(page, 0.05)
    await expect(page.locator('#card [data-p="head"]')).toHaveClass(/bare/)
    await expect(page.locator('#card [data-p="legs"]')).toHaveClass(/cracked/)
    await expect(page.locator('#card [data-p="torso"]')).not.toHaveClass(/bare|cracked/)
    await expect(page.locator('#target [data-zone="torso"]')).toHaveClass(/cracked/)
    await expect(page.locator('#target [data-zone="left"]')).toHaveClass(/bare/) // facing us, its lead arm is on our left
    await expect(page.locator('#target [data-t-state]')).toHaveText('OPEN')
    await expect(page.locator('#target [data-name]')).toHaveText('Stood-down Warden')
    // health is shown in whole points, so half of an odd maximum is a hair over 0.5
    const hpFill = await page.locator('[data-t-hp-fill]').evaluate((el) => Number(/scaleX\(([\d.]+)\)/.exec((el as HTMLElement).style.transform)?.[1]))
    expect(hpFill).toBeGreaterThan(0.49)
    expect(hpFill).toBeLessThan(0.51)
    expect(await page.locator('[data-t-stance-fill]').evaluate((el) => (el as HTMLElement).style.transform)).toBe('scaleX(0.5)')
    await expect(page.locator('#card [data-weapon]')).toHaveText('Duty baton')
    await expect(page.locator('#card [data-stims]')).toHaveText(`Stim ${tuning.stim.count} / ${tuning.stim.count}`)
    expect(await layoutProblems(page), 'fight HUD').toEqual([])
    // the longest fight slip on top of it
    await page.evaluate(() => { const s = window.__plate.state(); s.player.plates.leadArm!.integrity = 1; const wd = s.targets.find((t) => t.kind === 'warden')!; wd.stun = null; wd.act = 'free'; wd.ai.mode = 'fight'; wd.ai.think = 0; wd.stamina = 90 })
    for (let i = 0; i < 40 && !(await page.locator('#slip').isVisible()); i++) await adv(page, 0.1)
    expect(await layoutProblems(page), 'fight HUD with a slip').toEqual([])
    // down: the stamp, then back at the start
    await page.evaluate(() => { window.__plate.state().player.hp = 0 })
    await adv(page, 0.6)
    await expect(page.locator('#fallen')).toBeVisible()
    await expect(page.locator('#card [data-act]')).toHaveText('Down')
    expect(await layoutProblems(page), 'fallen').toEqual([])
    await adv(page, tuning.death.fadeSec)
    await expect(page.locator('#fallen')).toBeHidden()
    await expect(page.locator('#slip')).toHaveText('Back at your last rest')
    expect((await st(page)).player.pos).toEqual({ x: 0, z: 2 })
    expect(await layoutProblems(page), 'respawned').toEqual([])
    expect((await page.locator('#hud').innerText())).not.toMatch(/undefined|NaN|null/)
    expect(errors).toEqual([])
  })
}

test('UI-8 figures show plates as they stand: a sheared plate leaves the body and lies on the floor, and the weapon in hand changes', async ({ page }) => {
  const errors = errorsOf(page)
  await boot(page)
  await newDuty(page)
  await adv(page, 1)
  await page.evaluate(() => { const p = window.__plate; p.place(0, 28.6, 0); p.look(0, -0.2); const d = p.state().targets[0]; d.plates.offArm!.integrity = 2; d.plates.torso!.integrity = 20 })
  await adv(page, 0.05)
  let f = await page.evaluate(() => window.__plate.figures())
  expect(f.drops).toBe(0)
  expect(f.targets['dummy-1'].plates).toMatchObject({ offArm: 'cracked', torso: 'cracked', head: 'intact' })
  expect(f.player.weapon).toBe('Baton')
  await press(page, { light: true }) // face to face, a horizontal swing lands on the off arm
  await adv(page, 0.8)
  const s = await st(page)
  expect(s.drops).toHaveLength(1)
  expect(s.targets[0].plates.offArm).toBeNull()
  f = await page.evaluate(() => window.__plate.figures())
  expect(f.drops).toBe(1)
  expect(f.targets['dummy-1'].plates.offArm).toBe('exposed')
  await expect(page.locator('#slip')).toHaveText('Off arm plate sheared')
  await press(page, { swap: true })
  await adv(page, 0.1)
  expect((await page.evaluate(() => window.__plate.figures())).player.weapon).toBe('Blade')
  // the player's own plates show the same way, and the Warden's figure lies down when felled
  await page.evaluate(() => { const st = window.__plate.state(); st.player.plates.head = null; st.player.plates.torso!.integrity = 3; const w = st.targets.find((t) => t.kind === 'warden')!; w.hp = 0 })
  for (let i = 0; i < 6; i++) await adv(page, 0.25) // a few drawn frames for it to fall
  f = await page.evaluate(() => window.__plate.figures())
  expect(f.player.plates).toMatchObject({ head: 'exposed', torso: 'cracked' })
  expect(f.targets['warden-1'].down).toBe(true)
  // left alone the dummy is re-plated and the plate on the floor is picked up
  await adv(page, tuning.dummy.resetSec + 0.5)
  f = await page.evaluate(() => window.__plate.figures())
  expect(f.drops).toBe(0)
  expect(f.targets['dummy-1'].plates.offArm).toBe('intact')
  expect(errors).toEqual([])
})

test('SIM-3 the pilot finishes the course, walks into the yard and fells the Warden in the browser', async ({ page }) => {
  test.setTimeout(240_000)
  const errors = errorsOf(page)
  await boot(page, '?seed=3')
  await newDuty(page)
  await page.evaluate(() => window.__plate.autopilot(true))
  const texts: string[] = []
  for (let i = 0; i < 480 && !(await page.evaluate(() => window.__plate.pilotDone())); i++) {
    await adv(page, 0.5)
    texts.push(await page.locator('#hud').innerText())
  }
  expect(await page.evaluate(() => window.__plate.pilotDone())).toBe(true)
  const s = await st(page)
  expect(s.stats.felled).toBe(1)
  expect(s.stats.hits).toBeGreaterThan(3)
  const all = texts.join('\n').toUpperCase()
  expect(all).not.toMatch(/UNDEFINED|NAN|NULL/)
  for (const word of ['Stood-down Warden', 'STANCE', 'PLATES', 'Stim', 'Striking']) expect(all, word).toContain(word.toUpperCase())
  for (let i = 0; i < 6; i++) await adv(page, 0.25)
  expect((await page.evaluate(() => window.__plate.figures())).targets['warden-1'].down).toBe(true)
  expect(errors).toEqual([])
})

test('IN-1 keyboard and pad fight: attack, guard, parry, stim and swap on both', async ({ page }) => {
  const errors = errorsOf(page)
  await page.addInitScript(() => {
    const w = window as unknown as { __pad: unknown; __padOn: boolean }
    w.__pad = { axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), connected: true, index: 0, id: 'test pad', mapping: 'standard', timestamp: 0 }
    w.__padOn = false
    navigator.getGamepads = () => (w.__padOn ? [w.__pad as Gamepad] : [])
  })
  await boot(page)
  await newDuty(page)
  await page.evaluate(() => { const p = window.__plate; p.place(0, 22, 0); p.freeze(false) })
  // keys
  await page.keyboard.press('KeyJ')
  await expect.poll(async () => (await st(page)).stats.swings).toBe(1)
  await expect.poll(async () => (await st(page)).player.act).toBe('free')
  await page.keyboard.press('KeyX')
  await expect.poll(async () => (await st(page)).player.weapon).toBe(1)
  await page.keyboard.press('KeyK')
  await expect.poll(async () => (await st(page)).stats.swings).toBe(2)
  await expect.poll(async () => (await st(page)).player.act).toBe('free')
  await page.keyboard.down('KeyL')
  await expect.poll(async () => (await st(page)).player.guarding).toBe(true)
  await page.keyboard.up('KeyL')
  await expect.poll(async () => (await st(page)).player.guarding).toBe(false)
  await page.keyboard.press('KeyC')
  await expect.poll(async () => (await st(page)).player.stamina).toBeLessThan(100)
  await expect.poll(async () => (await st(page)).player.act).toBe('free')
  await page.evaluate(() => { window.__plate.state().player.hp = 30 })
  await page.keyboard.press('KeyR')
  await expect.poll(async () => (await st(page)).stats.stims).toBe(1)
  await expect.poll(async () => (await st(page)).player.act).toBe('free')
  // the pad: RB, RT, LB, LT, X, d-pad right
  await page.evaluate(() => { (window as unknown as { __padOn: boolean }).__padOn = true })
  const tap = async (i: number) => {
    await page.evaluate((b) => { (window as unknown as { __pad: { buttons: { pressed: boolean }[] } }).__pad.buttons[b].pressed = true }, i)
    await page.waitForTimeout(70)
    await page.evaluate((b) => { (window as unknown as { __pad: { buttons: { pressed: boolean }[] } }).__pad.buttons[b].pressed = false }, i)
  }
  await tap(5)
  await expect.poll(async () => (await st(page)).stats.swings).toBe(3)
  await expect.poll(async () => (await st(page)).player.act).toBe('free')
  await tap(7)
  await expect.poll(async () => (await st(page)).stats.swings).toBe(4)
  await expect.poll(async () => (await st(page)).player.act).toBe('free')
  await tap(15)
  await expect.poll(async () => (await st(page)).player.weapon).toBe(2)
  await tap(15)
  await expect.poll(async () => (await st(page)).player.weapon).toBe(0)
  await page.evaluate(() => { (window as unknown as { __pad: { buttons: { pressed: boolean }[] } }).__pad.buttons[4].pressed = true })
  await expect.poll(async () => (await st(page)).player.guarding).toBe(true)
  await page.evaluate(() => { (window as unknown as { __pad: { buttons: { pressed: boolean }[] } }).__pad.buttons[4].pressed = false })
  await expect.poll(async () => (await st(page)).player.guarding).toBe(false)
  await page.evaluate(() => { const s = window.__plate.state(); s.player.stamina = 100; s.player.hp = 30 })
  await tap(6)
  await expect.poll(async () => (await st(page)).player.stamina).toBeLessThan(100)
  await expect.poll(async () => (await st(page)).player.act).toBe('free')
  await tap(2)
  await expect.poll(async () => (await st(page)).stats.stims).toBe(2)
  expect(errors).toEqual([])
})

// ---- touch
async function phone(browser: Browser, width: number, height: number): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 })
  return ctx.newPage()
}
async function finger(page: Page, type: 'pointerdown' | 'pointerup', id: number, sel: string): Promise<string | null> {
  return page.evaluate(([type, id, sel]) => {
    const target = document.querySelector(sel as string)!
    const r = target.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2
    // the press goes to whatever is really on top at the button's centre
    const el = type === 'pointerdown' ? document.elementFromPoint(x, y)! : target
    el.dispatchEvent(new PointerEvent(type as string, { pointerId: id as number, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true }))
    return el.closest('[data-touch]')?.getAttribute('data-touch') ?? null
  }, [type, id, sel] as const)
}
async function tapButton(page: Page, name: string, sec = 0.05): Promise<void> {
  expect(await finger(page, 'pointerdown', 9, `[data-touch="${name}"]`), `${name} takes the touch`).toBe(name)
  await adv(page, sec)
  await finger(page, 'pointerup', 9, `[data-touch="${name}"]`)
  await adv(page, 2 / 60)
}

for (const [w, h, name] of [[390, 844, 'portrait'], [844, 390, 'landscape']] as const) {
  test(`TOUCH-7 a phone in ${name} fights by touch alone: hit, heavy, guard, parry, stim, swap, a critical and the kill`, async ({ browser }) => {
    const page = await phone(browser, w, h)
    const errors = errorsOf(page)
    await boot(page)
    await page.evaluate(() => window.__plate.freeze(true))
    await page.getByRole('button', { name: 'NEW DUTY' }).tap()
    if ((await page.evaluate(() => window.__plate.modal())) === 'confirm') await page.getByRole('button', { name: 'YES' }).tap()
    await expect.poll(() => page.evaluate(() => window.__plate.screen())).toBe('play')
    await adv(page, 3)
    expect(await page.evaluate(() => window.__plate.device())).toBe('touch')
    await page.evaluate(() => { const p = window.__plate; p.place(0, 28.6, 0); p.look(0, -0.2) })
    await adv(page, 0.05)
    for (const k of ['light', 'heavy', 'guard', 'parry', 'item', 'swap']) await expect(page.locator(`[data-touch="${k}"]`)).toBeVisible()

    await tapButton(page, 'light')
    expect((await st(page)).stats.swings).toBe(1)
    await adv(page, 0.8)
    expect((await st(page)).stats.hits).toBe(1)
    await tapButton(page, 'swap')
    expect((await st(page)).player.weapon).toBe(1)
    await expect(page.locator('#card [data-weapon]')).toHaveText("Proctor's blade")
    // HEAVY held charges; the release lands it
    expect(await finger(page, 'pointerdown', 4, '[data-touch="heavy"]')).toBe('heavy')
    await adv(page, 0.9)
    expect((await st(page)).player.atk?.charge ?? 0).toBeGreaterThan(10)
    await finger(page, 'pointerup', 4, '[data-touch="heavy"]')
    await adv(page, 1)
    expect((await st(page)).stats.hits).toBe(2)
    // GUARD is held
    expect(await finger(page, 'pointerdown', 5, '[data-touch="guard"]')).toBe('guard')
    await adv(page, 0.3)
    expect((await st(page)).player.guarding).toBe(true)
    await expect(page.locator('#card [data-act]')).toHaveText('Guarding')
    expect(await layoutProblems(page), 'guarding at the dummy').toEqual([])
    await finger(page, 'pointerup', 5, '[data-touch="guard"]')
    await adv(page, 0.1)
    expect((await st(page)).player.guarding).toBe(false)
    await page.evaluate(() => { window.__plate.state().player.stamina = 100 })
    await tapButton(page, 'parry')
    expect((await st(page)).player.act).toBe('parry')
    await adv(page, 1)
    // STIM heals and counts down on its own button
    await page.evaluate(() => { window.__plate.state().player.hp = 30 })
    await tapButton(page, 'item')
    await adv(page, 1.3)
    expect((await st(page)).player.hp).toBe(30 + tuning.stim.heal)
    await expect(page.locator('[data-touch-stims]')).toHaveText(`${tuning.stim.count - 1} left`)

    // the Warden, floored: HIT is the critical, and the next HIT is the kill
    await page.evaluate(() => {
      const p = window.__plate
      p.place(0, 44.4, 0); p.look(0, -0.2)
      const wd = p.state().targets.find((t) => t.kind === 'warden')!
      wd.stun = { kind: 'floored', ticks: 600 }; wd.act = 'stun'; wd.hp = 12
    })
    await tapButton(page, 'lock')
    expect((await st(page)).player.lock?.id).toBe('warden-1')
    await expect(page.locator('#target [data-t-state]')).toHaveText('OPEN')
    expect(await layoutProblems(page), 'locked on the open Warden').toEqual([])
    await tapButton(page, 'light')
    expect((await st(page)).player.atk?.kind).toBe('crit')
    await adv(page, 1.4)
    let s = await st(page)
    expect(s.stats.crits).toBe(1)
    if (s.stats.felled === 0) { await tapButton(page, 'light'); await adv(page, 1.4); s = await st(page) }
    expect(s.stats.felled).toBe(1)
    expect(s.player.lock).toBeNull()
    expect(await page.evaluate(() => window.__plate.device())).toBe('touch')
    expect(errors).toEqual([])
    await page.context().close()
  })
}
