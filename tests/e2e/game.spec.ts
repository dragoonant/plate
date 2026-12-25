// End-to-end gates for M1, named by spec id. The game is stepped through window.__plate.advance(seconds) and scripted
// inputs; only the device tests use real keys and a pad, and they wait on the state, never on a clock.
import { test, expect } from '@playwright/test'
import levels from '../../src/data/levels.json' with { type: 'json' }
import tuning from '../../src/data/tuning.json' with { type: 'json' }
import { boot, errorsOf, fakePad, newDuty, press, leaveMuster } from './helpers.ts'

const L = levels.levels[0]
const insideSolid = (x: number, z: number) => L.solids.some((s) => x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1)

test('UI-1 HOOK-1 title, a duty starts, pause holds the simulation, quitting asks first', async ({ page }) => {
  const errors = errorsOf(page)
  await boot(page)
  await expect(page.locator('#title h1')).toHaveText('PLATE')
  await expect(page.locator('#title')).toContainText('evilgouki')
  await newDuty(page)
  expect((await page.evaluate(() => window.__plate.advance(1))).tick).toBe(60)
  await page.keyboard.press('Escape')
  await expect.poll(() => page.evaluate(() => window.__plate.screen())).toBe('pause')
  expect((await page.evaluate(() => window.__plate.advance(1))).tick).toBe(60) // held
  await page.getByRole('button', { name: 'CONTROLS' }).click()
  await expect(page.locator('#controls')).toContainText('Flick right stick')
  await page.keyboard.press('Backspace')
  await expect.poll(() => page.evaluate(() => window.__plate.modal())).toBeNull()
  await page.getByRole('button', { name: 'RESUME' }).click()
  expect((await page.evaluate(() => window.__plate.advance(0.5))).tick).toBe(90)
  await page.keyboard.press('KeyP')
  await page.getByRole('button', { name: 'QUIT TO THE ROSTER' }).click()
  await expect(page.locator('#confirm')).toContainText('last rest')
  await page.getByRole('button', { name: 'NO', exact: true }).click()
  expect(await page.evaluate(() => window.__plate.screen())).toBe('pause')
  await page.getByRole('button', { name: 'QUIT TO THE ROSTER' }).click()
  await page.getByRole('button', { name: 'YES' }).click()
  expect(await page.evaluate(() => window.__plate.screen())).toBe('title')
  expect(errors).toEqual([])
})

test('UI-2 SIM-1 the pilot walks the whole course in the browser and the HUD never reads undefined', async ({ page }) => {
  const errors = errorsOf(page)
  await boot(page)
  await newDuty(page)
  await page.evaluate(() => window.__plate.autopilot(true))
  const texts: string[] = []
  let sawTarget = false, sawPrompt = false
  for (let i = 0; i < 160 && (await page.evaluate(() => window.__plate.pilotAt())) === 'course'; i++) {
    await page.evaluate(() => window.__plate.advance(0.25))
    texts.push(await page.locator('#hud').innerText())
    sawTarget ||= await page.locator('#target').isVisible()
    sawPrompt ||= await page.locator('#prompt').isVisible()
  }
  expect(await page.evaluate(() => window.__plate.pilotAt())).toBe('duel')
  const all = texts.join('\n').toUpperCase() // the stencil face is set in capitals
  expect(all).not.toMatch(/undefined|NaN|null/)
  for (const word of ['SUB-BASEMENT B-03', 'HEALTH', 'STAMINA', '100 / 100', 'Standard load', 'Drill dummy', 'ZONE', 'HEAD', 'LEAD', 'Rested · saved', 'Roll', 'Backstep', 'Sprint', 'Locked on']) expect(all, word).toContain(word.toUpperCase())
  expect(sawTarget && sawPrompt).toBe(true)
  const st = await page.evaluate(() => window.__plate.state().stats)
  expect(st).toMatchObject({ rests: 1, locks: 1, backsteps: 1 })
  expect(errors).toEqual([])
})

test('SAV-2 SAV-3 a new duty saves at once, a rest saves again, and Continue reopens that rest exactly', async ({ page }) => {
  const errors = errorsOf(page)
  await boot(page)
  expect(await page.evaluate(() => localStorage.getItem('plate-save'))).toBeNull()
  await expect(page.getByRole('button', { name: 'CONTINUE' })).toBeHidden()
  await newDuty(page)
  const first = await page.evaluate(() => JSON.parse(localStorage.getItem('plate-save')!))
  expect(first).toMatchObject({ game: 'plate', version: 3, summary: { muster: null, rests: 0 } })
  expect(first.snapshot.tick).toBe(0)
  // walking about does not save
  await page.evaluate(() => { const p = window.__plate; p.drive({ moveY: 1 }); p.advance(1); p.drive(null) })
  expect((await page.evaluate(() => JSON.parse(localStorage.getItem('plate-save')!))).snapshot.tick).toBe(0)
  // rest at the duty station
  await page.evaluate(() => window.__plate.place(4.5, 6, 1.5708))
  await press(page, { interact: true })
  await page.evaluate(() => window.__plate.advance(2))
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('plate-save')!))
  expect(saved.summary).toMatchObject({ muster: 'B-03 Duty Station', rests: 1 })
  expect(saved.snapshot.lit).toEqual(['b03-duty-station'])
  expect(saved.snapshot.player.act).toBe('free')
  await leaveMuster(page)
  // wander off, then come back another day
  await page.evaluate(() => { const p = window.__plate; p.drive({ moveX: 1, camYaw: 1.5708 }); p.advance(1.5); p.drive(null) })
  await page.reload()
  await page.waitForFunction(() => !!window.__plate)
  const cont = page.getByRole('button', { name: 'CONTINUE' })
  await expect(cont).toBeVisible()
  await expect(cont).toContainText('B-03 Duty Station · saved just now')
  await page.evaluate(() => window.__plate.freeze(true))
  await cont.click()
  await expect.poll(() => page.evaluate(() => window.__plate.screen())).toBe('play')
  expect(await page.evaluate(() => window.__plate.state())).toEqual(saved.snapshot)
  expect((await page.evaluate(() => window.__plate.advance(0.5))).tick).toBe(saved.snapshot.tick + 30)
  expect(errors).toEqual([])
})

test('SAV-4 a damaged save is refused on the title with a reason and can be discarded', async ({ page }) => {
  await boot(page)
  await page.evaluate(() => localStorage.setItem('plate-save', '{"game":"plate","version":1,'))
  await page.reload()
  await page.waitForFunction(() => !!window.__plate)
  await expect(page.locator('[data-save-note]')).toContainText('damaged')
  await expect(page.getByRole('button', { name: 'CONTINUE' })).toBeHidden()
  await page.getByRole('button', { name: 'DISCARD SAVE' }).click()
  await page.getByRole('button', { name: 'YES' }).click()
  expect(await page.evaluate(() => localStorage.getItem('plate-save'))).toBeNull()
  await expect(page.locator('[data-save-note]')).toBeHidden()
  await expect(page.getByRole('button', { name: 'DISCARD SAVE' })).toBeHidden()
  // another game's save in the slot
  await page.evaluate(() => localStorage.setItem('plate-save', JSON.stringify({ game: 'project-vanguard', version: 5 })))
  await page.reload()
  await page.waitForFunction(() => !!window.__plate)
  await expect(page.locator('[data-save-note]')).toContainText('different game')
})

test('CAM-1 the camera orbits within its pitch limits on a full-length boom in the open', async ({ page }) => {
  await boot(page)
  await newDuty(page)
  await page.evaluate(() => { const p = window.__plate; p.place(0, 28, Math.PI); p.look(Math.PI, 5) })
  expect((await page.evaluate(() => window.__plate.camera())).pitch).toBeCloseTo(tuning.camera.pitchMax, 6)
  await page.evaluate(() => window.__plate.look(Math.PI, -5))
  expect((await page.evaluate(() => window.__plate.camera())).pitch).toBeCloseTo(tuning.camera.pitchMin, 6)
  await page.evaluate(() => window.__plate.look(Math.PI, -0.1))
  const c = await page.evaluate(() => window.__plate.camera())
  expect(c.boom).toBeCloseTo(tuning.camera.distance - 0.05, 1)
  expect(c.z).toBeGreaterThan(30.5) // behind a player who faces -z
  expect(c.figureShown).toBe(true)
  // a full turn of yaw from every side keeps the camera in the level
  for (const yaw of [0, 1, 2, 3, -2, -1]) {
    await page.evaluate((y) => window.__plate.look(y, -0.2), yaw)
    const k = await page.evaluate(() => window.__plate.camera())
    expect(insideSolid(k.x, k.z), `yaw ${yaw}`).toBe(false)
  }
})

test('CAM-2 the boom shortens at walls and the figure is not drawn when the camera is on top of it', async ({ page }) => {
  await boot(page)
  await newDuty(page)
  // back to the south wall, looking up the corridor
  await page.evaluate(() => { const p = window.__plate; p.place(0, 1.6, 0); p.look(0, -0.15) })
  let c = await page.evaluate(() => window.__plate.camera())
  expect(c.boom).toBeLessThan(1.6)
  expect(c.z).toBeGreaterThan(0.2)
  expect(c.figureShown).toBe(true)
  await page.evaluate(() => { const p = window.__plate; p.place(0, 0.45, 0); p.look(0, -0.15) })
  c = await page.evaluate(() => window.__plate.camera())
  expect(c.boom).toBeLessThan(tuning.camera.minDistance) // the wall is nearer than the usual minimum
  expect(c.z).toBeGreaterThan(0.1)
  expect(c.figureShown).toBe(false)
  await page.evaluate(() => { const p = window.__plate; p.place(0, 0.75, 0); p.look(0, -0.15) })
  c = await page.evaluate(() => window.__plate.camera())
  expect(c.boom).toBeCloseTo(tuning.camera.minDistance, 1)
  expect(c.figureShown).toBe(false)
  // wedged in a corner and looking every way, the camera stays in the room, under the ceiling and over the floor
  await page.evaluate(() => window.__plate.place(-2.05, 0.45, 0))
  for (const yaw of [0, 0.8, 1.6, 2.4, 3.1, -2.4, -1.6, -0.8]) for (const pitch of [-0.6, -0.1, 0.5]) {
    await page.evaluate(([y, p]) => window.__plate.look(y, p), [yaw, pitch])
    const k = await page.evaluate(() => window.__plate.camera())
    expect(insideSolid(k.x, k.z), `yaw ${yaw} pitch ${pitch}`).toBe(false)
    expect(k.y).toBeGreaterThan(0.2)
    expect(k.y).toBeLessThan(L.wallHeight - 0.2)
  }
})

test('CAM-3 ZONE-3 locked, the camera turns itself to the target and the reticle sits on the chosen zone', async ({ page }) => {
  await boot(page)
  await newDuty(page)
  await page.evaluate(() => { const p = window.__plate; p.place(3, 25.5, 0); p.look(0, -0.2) })
  await press(page, { lock: true })
  await page.evaluate(() => window.__plate.advance(1.5))
  const want = Math.atan2(0 - 3, 30 - 25.5)
  expect((await page.evaluate(() => window.__plate.camera())).yaw).toBeCloseTo(want, 1)
  const centre = await page.evaluate(() => window.__plate.reticle())
  const size = page.viewportSize()!
  expect(centre!.x).toBeGreaterThan(size.width * 0.3); expect(centre!.x).toBeLessThan(size.width * 0.7)
  await expect(page.locator('#reticle')).toHaveJSProperty('hidden', false)
  await expect(page.locator('#target')).toContainText('Drill dummy')
  await expect(page.locator('[data-zone-label]')).toHaveText('No zone')
  // real arrow keys pick zones while locked; they do not turn the camera
  await page.evaluate(() => window.__plate.freeze(false))
  await page.keyboard.press('ArrowUp')
  await expect(page.locator('[data-zone-label]')).toHaveText('Head')
  await expect.poll(async () => (await page.evaluate(() => window.__plate.reticle()))!.y).toBeLessThan(centre!.y - 5) // the reticle eases over a few frames
  await expect(page.locator('.zones i.on')).toHaveText('HEAD')
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('[data-zone-label]')).toHaveText('Lead arm')
  await expect(page.locator('.zones i.on')).toHaveText('LEAD')
  // the camera swings to bring the chosen arm under the reticle: one way for the lead arm, the other for the off arm
  const swing = async () => (await page.evaluate(() => window.__plate.camera())).yaw - want
  await expect.poll(async () => Math.abs(await swing())).toBeGreaterThan(0.03)
  const leadSide = Math.sign(await swing())
  await page.mouse.wheel(0, 100)
  await expect(page.locator('[data-zone-label]')).toHaveText('Off arm')
  await expect.poll(async () => { const d = await swing(); return Math.abs(d) > 0.03 ? Math.sign(d) : 0 }).toBe(-leadSide)
})

test('CAM-4 LOCK-2 a lock with nothing in view swings the camera behind the player', async ({ page }) => {
  await boot(page)
  await newDuty(page)
  await page.evaluate(() => { const p = window.__plate; p.place(0, 9, 0); p.look(2.4, -0.2) })
  await press(page, { lock: true })
  await expect(page.locator('#slip')).toHaveText('No target')
  await page.evaluate(() => window.__plate.advance(1.2))
  const c = await page.evaluate(() => window.__plate.camera())
  expect(Math.abs(c.yaw)).toBeLessThan(0.05)
  expect(await page.evaluate(() => window.__plate.state().player.lock)).toBeNull()
})

test('UI-6 IN-1 keyboard and pad both play, and the hints follow the device used last', async ({ page }) => {
  const errors = errorsOf(page)
  await fakePad(page)
  await boot(page)
  await newDuty(page)
  await page.evaluate(() => window.__plate.freeze(false))
  const st = () => page.evaluate(() => window.__plate.state())
  // keyboard: walk, roll on a tap, sprint on a hold
  await page.keyboard.down('KeyW')
  await expect.poll(async () => (await st()).player.pos.z).toBeGreaterThan(2.6)
  await expect(page.locator('#hints')).toContainText('W A S D')
  await page.keyboard.press('Space')
  await expect.poll(async () => (await st()).stats.rolls).toBe(1)
  await expect.poll(async () => (await st()).player.act).toBe('free')
  await page.keyboard.down('Space')
  await expect.poll(async () => (await st()).player.sprinting).toBe(true)
  await page.keyboard.up('Space')
  await page.keyboard.up('KeyW')
  await expect.poll(async () => (await st()).player.sprinting).toBe(false)
  expect((await st()).stats.rolls).toBe(1) // letting go of a sprint is not a roll
  // E rests at the duty station
  await page.evaluate(() => window.__plate.place(4.5, 6, 1.5708))
  await expect(page.locator('#prompt')).toContainText('Rest at B-03 Duty Station')
  await expect(page.locator('#prompt kbd')).toHaveText('E')
  await page.keyboard.press('KeyE')
  await expect.poll(async () => (await st()).stats.rests).toBe(1)
  await expect.poll(() => page.evaluate(() => window.__plate.screen())).toBe('muster') // the finished rest opens the sheet
  await leaveMuster(page)
  await expect.poll(async () => (await st()).player.act).toBe('free')
  // the pad: stick forward walks, a B tap with no stick backsteps, R3 locks, a right-stick flick picks a zone
  await page.evaluate(() => { const w = window as unknown as { __padOn: boolean; __pad: { axes: number[] } }; window.__plate.place(0, 24, 0); w.__padOn = true; w.__pad.axes[1] = -1 })
  await expect.poll(async () => (await st()).player.pos.z).toBeGreaterThan(24.6)
  expect(await page.evaluate(() => window.__plate.device())).toBe('pad')
  await expect(page.locator('#hints')).toContainText('L stick')
  await expect(page.locator('#hints')).toContainText('RB / RT')
  const pad = (fn: string) => page.evaluate(new Function('const p = window.__pad; ' + fn) as () => void)
  await pad('p.axes[1] = 0')
  await expect.poll(async () => Math.hypot((await st()).player.vel.x, (await st()).player.vel.z)).toBe(0)
  await pad('p.buttons[1].pressed = true')
  await page.waitForTimeout(60)
  await pad('p.buttons[1].pressed = false')
  await expect.poll(async () => (await st()).stats.backsteps).toBe(1)
  await pad('p.buttons[11].pressed = true')
  await expect.poll(async () => (await st()).player.lock?.id).toBe('dummy-1')
  await pad('p.buttons[11].pressed = false')
  await pad('p.axes[3] = 1')
  await expect.poll(async () => (await st()).player.lock?.zone).toBe('legs')
  await pad('p.axes[3] = 0')
  await expect(page.locator('#target [data-zone-label]')).toHaveText('Legs')
  // Menu pauses
  await pad('p.buttons[9].pressed = true')
  await expect.poll(() => page.evaluate(() => window.__plate.screen())).toBe('pause')
  expect(errors).toEqual([])
})

test('UI-4 a triple click or long press never selects interface text', async ({ page }) => {
  await boot(page)
  expect(await page.evaluate(() => getComputedStyle(document.body).userSelect)).toBe('none')
  await page.locator('#title .brief').click({ clickCount: 3 })
  expect(await page.evaluate(() => String(getSelection()))).toBe('')
  await newDuty(page)
  await page.evaluate(() => window.__plate.advance(0.1))
  const box = (await page.locator('#card [data-load]').boundingBox())! // the HUD lets clicks through to the view
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { clickCount: 3 })
  expect(await page.evaluate(() => String(getSelection()))).toBe('')
  const prevented = await page.evaluate(() => { const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true }); document.querySelector('#card')!.dispatchEvent(e); return e.defaultPrevented })
  expect(prevented).toBe(true)
})
