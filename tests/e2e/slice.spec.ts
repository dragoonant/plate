// The Night Shift slice in the browser: the HUD's new lines, what the scene draws, enemy figures, the Muster Point
// sheet by keys, pad and touch, and the touch controls that came with the slice. Rules are in spec sections 27 to 33.
import { test, expect, type Browser, type Page } from '@playwright/test'
import tuning from '../../src/data/tuning.json' with { type: 'json' }
import { boot, errorsOf, fakePad, layoutProblems, newDuty, press } from './helpers.ts'

const adv = (page: Page, sec: number) => page.evaluate((s) => window.__plate.advance(s), sec)
const st = (page: Page) => page.evaluate(() => window.__plate.state())
const hud = (page: Page) => page.evaluate(() => window.__plate.hud())
const scene = (page: Page) => page.evaluate(() => window.__plate.scene())
const screen = (page: Page) => page.evaluate(() => window.__plate.screen())
const place = (page: Page, x: number, z: number, yaw = 0) => page.evaluate(([x, z, yaw]) => { window.__plate.place(x, z, yaw); window.__plate.advance(0.1) }, [x, z, yaw] as const)
/** Nobody comes for the player while a test looks at something else. */
const calm = (page: Page) => page.evaluate(() => { for (const t of window.__plate.state().targets) t.ai.wait = 999999 })

/** Rest at the first duty station the way a player does, which opens the Muster Point sheet. */
async function restAtStation(page: Page): Promise<void> {
  await place(page, 4.5, 6, 1.5708)
  await press(page, { interact: true })
  await adv(page, 2)
  await expect.poll(() => screen(page)).toBe('muster')
}

test('UI-9 the HUD shows Tally, level, the canister in use, the place and the boss strip', async ({ page }) => {
  const errors = errorsOf(page)
  await boot(page)
  await newDuty(page)
  await adv(page, 0.1)
  let h = await hud(page)
  await expect(page.locator('#card [data-tally]')).toHaveText(`Tally ${h.tally}`)
  await expect(page.locator('#card [data-carry]')).toHaveText(`Lv ${h.level}`)
  await expect(page.locator('#card [data-stims]')).toHaveText(`${h.item.label} ${tuning.stim.count} / ${tuning.stim.count}`)
  expect(h.item.kind).toBe('stim')
  const first = h.place
  await expect(page.locator('#place')).toContainText(first)

  // the other canister
  await press(page, { itemNext: true })
  h = await hud(page)
  expect(h.item.kind).toBe('weld')
  await expect(page.locator('#card [data-stims]')).toHaveText(`${h.item.label} ${tuning.weld.count} / ${tuning.weld.count}`)

  // Tally held, and Tally lying in a tag
  await page.evaluate(() => { const s = window.__plate.state(); s.player.tally = 250; s.tag = { x: 0, z: 20, tally: 90 } })
  await adv(page, 0.1)
  await expect(page.locator('#card [data-tally]')).toHaveText('Tally 250 · tag 90')

  // somewhere else has another name
  await calm(page)
  await place(page, -3, 58)
  h = await hud(page)
  expect(h.place).not.toBe(first)
  await expect(page.locator('#place')).toContainText(h.place)

  // the boss strip: name, health and how much of the wall stands
  await expect(page.locator('#boss')).toBeHidden()
  await place(page, 11.3, 126)
  await calm(page)
  await adv(page, 0.1)
  h = await hud(page)
  expect(h.boss).not.toBeNull()
  await expect(page.locator('#boss')).toBeVisible()
  await expect(page.locator('[data-boss-name]')).toHaveText(h.boss!.name)
  await expect(page.locator('[data-boss-wall]')).toHaveText(`Wall ${h.boss!.wall}`)
  expect(h.boss!.wall).toBeGreaterThan(0)
  expect(await layoutProblems(page), 'boss strip').toEqual([])
  expect(errors).toEqual([])
})

test('UI-10 UI-12 the scene draws shut doors, things to take, the tag, and never more than six lamps', async ({ page }) => {
  const errors = errorsOf(page)
  await boot(page)
  await newDuty(page)
  await calm(page)
  await adv(page, 0.1)
  let sc = await scene(page)
  expect(sc.doorsShut.sort()).toEqual(['door-hall', 'panel-store', 'shutter-row'])
  expect(sc.pickups.length).toBe(7)
  expect(sc.tag).toBe(false)

  // a shutter worked from its own side stands open afterwards
  await place(page, 10.5, 81.2, -1.5708)
  await expect(page.locator('#prompt')).toBeVisible()
  await press(page, { interact: true })
  await adv(page, 1.5)
  sc = await scene(page)
  expect(sc.open).toContain('shutter-row')
  expect(sc.doorsShut).not.toContain('shutter-row')

  // something taken is gone from the floor
  await place(page, 12.4, 77.4)
  await press(page, { interact: true })
  await adv(page, 1)
  sc = await scene(page)
  expect(sc.pickups).not.toContain('rivet-pass')
  expect((await st(page)).player.rivets).toBe(2)

  // the locker tag
  await page.evaluate(() => { window.__plate.state().tag = { x: 12, z: 80, tally: 40 } })
  await adv(page, 0.1)
  expect((await scene(page)).tag).toBe(true)

  // lamps: the pool never grows, wherever the player stands
  for (const [x, z] of [[0, 4], [0, 30], [-3, 58], [0, 75], [-5, 100], [0, 115], [11.3, 110], [15, 70]]) {
    await place(page, x, z)
    await adv(page, 0.5)
    const n = (await scene(page)).lights
    expect(n, `lamps lit at ${x}, ${z}`).toBeGreaterThan(0)
    expect(n, `lamps lit at ${x}, ${z}`).toBeLessThanOrEqual(6)
  }
  expect(errors).toEqual([])
})

test('UI-11 every enemy stands in the scene as its own kind, with its weapon', async ({ page }) => {
  const errors = errorsOf(page)
  await boot(page)
  await newDuty(page)
  await adv(page, 0.1)
  const s = await st(page)
  const f = await page.evaluate(() => window.__plate.figures())
  expect(Object.keys(f.targets).sort()).toEqual(s.targets.map((t) => t.id).sort())
  expect(f.targets['pole-1'].weapon).toBe('Pole')
  expect(f.targets['marks-1'].weapon).toBe('Thrower')
  expect(f.targets['scav-1'].weapon).toBe('Pipe')
  expect(f.targets['voss'].weapon).toBe('Blade')
  // a hound wears one plate, on its skull
  expect(Object.keys(f.targets['hound-1'].plates)).toEqual(['head'])
  expect(Object.keys(f.targets['warden-1'].plates).length).toBe(5)
  expect(errors).toEqual([])
})

test('MENU-1 the Muster Point sheet: five tabs, stores, greyed choices with a reason, keys, and a save after each choice', async ({ page }) => {
  const errors = errorsOf(page)
  await boot(page)
  await newDuty(page)
  await restAtStation(page)
  await expect(page.locator('#muster')).toBeVisible()
  await expect(page.locator('#muster [data-m-tabs] button')).toHaveText(['LEVEL', 'PLATES', 'BENCH', 'CANISTERS', 'TRAVEL'])
  const m = (await page.evaluate(() => window.__plate.muster()))!
  await expect(page.locator('[data-m-name]')).toHaveText(m.name)
  await expect(page.locator('[data-m-tally]')).toHaveText(`Tally ${m.tally}`)
  await expect(page.locator('[data-m-level]')).toHaveText(`Level ${m.level}`)
  await expect(page.locator('[data-m-stock]')).toContainText('Rivet stock')
  await expect(page.locator('[data-m-load]')).toContainText('Load')

  // with no Tally a level is greyed, and asking anyway says why
  const row = page.locator('#muster [data-m-body] button[data-action="cmd"]').first()
  await expect(row).toHaveClass(/off/)
  await row.click()
  await expect(page.locator('[data-m-note]')).not.toHaveText('')
  expect((await st(page)).player.level).toBe(m.level)

  // with Tally, the keys pick a row and take it; the choice is saved at once
  await page.evaluate(() => window.__plate.give({ tally: 5000 }))
  await expect(row).not.toHaveClass(/off/)
  for (let i = 0; i < 12 && !(await page.locator('#muster button.sel[data-action="cmd"]').count()); i++) await page.keyboard.press('ArrowDown')
  await expect(page.locator('#muster button.sel[data-action="cmd"]')).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await st(page)).player.level).toBe(m.level + 1)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('plate-save')!).snapshot.player.level)).toBe(m.level + 1)

  // each tab shows its own rows
  await page.locator('#muster button[data-tab="plates"]').click()
  await expect(page.locator('#muster .m-head').first()).toHaveText('Worn')
  await page.locator('#muster [data-m-body] button[data-action="cmd"]').first().click() // stow the first worn plate
  expect(Object.values((await st(page)).player.plates).filter((p) => !p).length).toBe(1)
  await expect(page.locator('#muster [data-m-body] button[data-action="cmd"]', { hasText: 'wear it' })).toHaveCount(1)
  await page.locator('#muster button[data-tab="bench"]').click()
  await expect(page.locator('#muster .m-head').first()).toHaveText('Weapons')
  await page.locator('#muster button[data-tab="stims"]').click()
  await expect(page.locator('#muster [data-m-body]')).toContainText('canisters')
  await page.locator('#muster button[data-tab="travel"]').click()
  await expect(page.locator('#muster [data-m-body]')).toContainText('You are here')

  // Esc goes back to duty
  await page.keyboard.press('Escape')
  await expect.poll(() => screen(page)).toBe('play')
  expect(errors).toEqual([])
})

test('MENU-1 the Muster Point sheet by controller: move, choose, change tab and leave', async ({ page }) => {
  await fakePad(page)
  const errors = errorsOf(page)
  await boot(page)
  await newDuty(page)
  await restAtStation(page)
  await page.evaluate(() => { window.__plate.give({ tally: 5000 }); (window as unknown as { __padOn: boolean }).__padOn = true })
  const tapPad = async (b: number) => {
    await page.evaluate((b) => { (window as unknown as { __pad: { buttons: { pressed: boolean }[] } }).__pad.buttons[b].pressed = true }, b)
    await page.waitForTimeout(80)
    await page.evaluate((b) => { (window as unknown as { __pad: { buttons: { pressed: boolean }[] } }).__pad.buttons[b].pressed = false }, b)
    await page.waitForTimeout(80)
  }
  const level = (await st(page)).player.level
  for (let i = 0; i < 12 && !(await page.locator('#muster button.sel[data-action="cmd"]').count()); i++) await tapPad(13) // d-pad down
  await expect(page.locator('#muster button.sel[data-action="cmd"]')).toHaveCount(1)
  await tapPad(0) // A
  await expect.poll(async () => (await st(page)).player.level).toBe(level + 1)
  await tapPad(1) // B
  await expect.poll(() => screen(page)).toBe('play')
  expect(errors).toEqual([])
})

const SIZES = [[1920, 1080], [1280, 720], [1024, 768], [844, 390], [390, 844]] as const
for (const [w, h] of SIZES) {
  test(`UI-3 MENU-1 layout at ${w}x${h}: every Muster Point tab, and the HUD in the boss fight`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h })
    await boot(page)
    await newDuty(page)
    await restAtStation(page)
    await page.evaluate(() => window.__plate.give({ tally: 123456, rivets: 12, barStock: 12, armory: ['breachCuirass', 'scoutVest', 'breachHelm', 'lineGreaves'], wrecked: ['lineHelm'] }))
    for (const tab of ['level', 'plates', 'bench', 'stims', 'travel']) {
      await page.locator(`#muster button[data-tab="${tab}"]`).click()
      expect(await layoutProblems(page), `Muster sheet, ${tab}`).toEqual([])
    }
    await page.locator('#muster button[data-action="leave"]').click()
    await expect.poll(() => screen(page)).toBe('play')
    await calm(page)
    await place(page, 11.3, 126)
    await calm(page)
    await page.evaluate(() => { const s = window.__plate.state(); s.player.tally = 123456; s.tag = { x: 0, z: 20, tally: 98765 } })
    await adv(page, 0.1)
    await expect(page.locator('#boss')).toBeVisible()
    expect(await layoutProblems(page), 'HUD in the boss fight').toEqual([])
  })
}

// ---- touch
async function phone(browser: Browser, width: number, height: number): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 })
  return ctx.newPage()
}
async function finger(page: Page, type: 'pointerdown' | 'pointerup', id: number, x: number, y: number, sel?: string): Promise<string> {
  return page.evaluate(([type, id, x, y, sel]) => {
    const el = (sel ? document.querySelector(sel as string) : document.elementFromPoint(x as number, y as number))!
    el.dispatchEvent(new PointerEvent(type as string, { pointerId: id as number, pointerType: 'touch', clientX: x as number, clientY: y as number, bubbles: true, cancelable: true, isPrimary: id === 1 }))
    return el.closest('[data-touch]')?.getAttribute('data-touch') ?? el.closest('[id]')?.id ?? el.tagName
  }, [type, id, x, y, sel ?? null] as const)
}
async function hold(page: Page, sel: string, sec = 0.05): Promise<void> {
  const b = (await page.locator(sel).boundingBox())!
  const c = { x: b.x + b.width / 2, y: b.y + b.height / 2 }
  expect(await finger(page, 'pointerdown', 9, c.x, c.y), `${sel} takes the touch`).toBe(await page.locator(sel).evaluate((el) => el.getAttribute('data-touch') ?? el.id))
  await adv(page, sec)
  await finger(page, 'pointerup', 9, c.x, c.y, sel)
  await adv(page, 2 / 60)
}
async function startDuty(page: Page): Promise<void> {
  await boot(page)
  await page.evaluate(() => window.__plate.freeze(true))
  await page.getByRole('button', { name: 'NEW DUTY' }).tap()
  if ((await page.evaluate(() => window.__plate.modal())) === 'confirm') await page.getByRole('button', { name: 'YES' }).tap()
  await expect.poll(() => screen(page)).toBe('play')
  await adv(page, 0.1)
}

for (const [w, h, name] of [[390, 844, 'portrait'], [844, 390, 'landscape']] as const) {
  test(`TOUCH-8 a phone in ${name}: the prompt opens, takes and rests, the small button swaps canisters, NEXT moves the lock, and the sheet is worked by tapping`, async ({ browser }) => {
    const page = await phone(browser, w, h)
    const errors = errorsOf(page)
    await startDuty(page)
    await calm(page)

    // the small button under the canister button switches stim and weld
    await expect(page.locator('[data-touch-item]')).toHaveText('STIM')
    await hold(page, '[data-touch="itemNext"]')
    expect((await hud(page)).item.kind).toBe('weld')
    await expect(page.locator('[data-touch-item]')).toHaveText('WELD')
    await hold(page, '[data-touch="itemNext"]')
    expect((await hud(page)).item.kind).toBe('stim')

    // NEXT moves the lock to the other foe in reach
    await page.evaluate(() => { const p = window.__plate; p.place(0, 39, 0); p.look(0, -0.2) })
    await hold(page, '[data-touch="lock"]')
    const first = (await st(page)).player.lock?.id
    expect(first).toBe('warden-1')
    await hold(page, '[data-touch="nextTarget"]')
    expect((await st(page)).player.lock?.id).toBe('dummy-1')
    await hold(page, '[data-touch="lock"]')

    // the prompt is the button for every context action: a shutter, then something to take
    await place(page, 10.5, 81.2, -1.5708)
    await expect(page.locator('#prompt')).toContainText(/TAP/i)
    await hold(page, '#prompt')
    await adv(page, 1.5)
    expect((await scene(page)).open).toContain('shutter-row')
    await place(page, 12.4, 77.4)
    await expect(page.locator('#prompt')).toContainText(/TAP/i)
    await hold(page, '#prompt')
    await adv(page, 1)
    expect((await st(page)).player.rivets).toBe(2)

    // resting by touch opens the sheet, and the sheet is worked by tapping
    await place(page, 4.5, 6, 1.5708)
    await hold(page, '#prompt')
    await adv(page, 2)
    await expect.poll(() => screen(page)).toBe('muster')
    await page.evaluate(() => window.__plate.give({ tally: 5000 }))
    expect(await layoutProblems(page), 'Muster sheet on a phone').toEqual([])
    const level = (await st(page)).player.level
    await page.locator('#muster [data-m-body] button[data-action="cmd"]').first().tap()
    await expect.poll(async () => (await st(page)).player.level).toBe(level + 1)
    for (const tab of ['plates', 'bench', 'stims', 'travel']) {
      await page.locator(`#muster button[data-tab="${tab}"]`).tap()
      await expect(page.locator(`#muster button[data-tab="${tab}"]`)).toHaveClass(/on/)
      expect(await layoutProblems(page), `Muster sheet on a phone, ${tab}`).toEqual([])
    }
    await page.locator('#muster button[data-tab="stims"]').tap()
    await page.locator('#muster [data-m-body] button[data-action="cmd"]').nth(1).tap() // one more weld
    expect((await st(page)).player.split).toEqual({ stim: tuning.stim.count - 1, weld: tuning.weld.count + 1 })
    await page.locator('#muster button[data-action="leave"]').tap()
    await expect.poll(() => screen(page)).toBe('play')
    expect(await page.evaluate(() => window.__plate.device())).toBe('touch')
    expect(errors).toEqual([])
    await page.context().close()
  })
}

for (const [w, h] of [[390, 844], [844, 390], [360, 640], [1024, 768]] as const) {
  test(`TOUCH-6 TOUCH-8 touch layout at ${w}x${h}: the new buttons are thumb-sized and on top, in the boss fight too`, async ({ browser }) => {
    const page = await phone(browser, w, h)
    await startDuty(page)
    await calm(page)
    const check = async (what: string) => {
      expect(await layoutProblems(page), what).toEqual([])
      for (const k of ['itemNext', 'nextTarget', 'item', 'swap', 'lock', 'pause']) {
        const b = (await page.locator(`[data-touch="${k}"]`).boundingBox())!
        expect(Math.min(b.width, b.height), `${k} ${what}`).toBeGreaterThanOrEqual(44)
        expect(await page.evaluate(([x, y]) => (document.elementFromPoint(x, y) as HTMLElement).closest('[data-touch]')?.getAttribute('data-touch') ?? null, [b.x + b.width / 2, b.y + b.height / 2]), `${k} is on top, ${what}`).toBe(k)
      }
    }
    await adv(page, 3)
    await check('HUD')
    // a door prompt with the longest label, and a slip above it
    await place(page, 10.5, 81.2, -1.5708)
    await expect(page.locator('#prompt')).toBeVisible()
    expect((await page.locator('#prompt').boundingBox())!.height).toBeGreaterThanOrEqual(48)
    await check('door prompt')
    // locked on in the boss fight with Tally and a tag
    await place(page, 11.3, 126)
    await calm(page)
    await page.evaluate(() => { const s = window.__plate.state(); s.player.tally = 123456; s.tag = { x: 0, z: 20, tally: 98765 }; window.__plate.look(0, -0.2) })
    await hold(page, '[data-touch="lock"]')
    await adv(page, 0.1)
    await expect(page.locator('#boss')).toBeVisible()
    await expect(page.locator('#target')).toBeVisible()
    await check('boss fight, locked on')
    await page.context().close()
  })
}
