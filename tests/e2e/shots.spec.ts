// Milestone screenshots, written to test-results/shots/ and copied by hand into docs/status/ at the end of a milestone.
import { test, expect } from '@playwright/test'
import fs from 'node:fs'
import { boot, leaveMuster, newDuty, press } from './helpers.ts'

test.use({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 })

test('shots: title, corridor, sprint, roll, rest, lock and zone', async ({ page }) => {
  fs.mkdirSync('test-results/shots', { recursive: true })
  const shot = (name: string) => page.screenshot({ path: `test-results/shots/${name}.jpg`, type: 'jpeg', quality: 86 })
  await boot(page)
  await shot('m1-title')
  await newDuty(page)
  await page.evaluate(() => { const p = window.__plate; p.advance(2.5); p.drive({ moveY: 1 }); p.advance(1.2) })
  await shot('m1-corridor')
  await page.evaluate(() => { const p = window.__plate; p.drive({ moveY: 1, dodge: true }); p.advance(1.4) })
  await shot('m1-sprint')
  await page.evaluate(() => { const p = window.__plate; p.drive({ moveY: 1 }); p.advance(0.03); p.drive({ moveY: 1, dodge: true }); p.advance(0.05); p.drive({ moveY: 1 }); p.advance(0.3) })
  expect(await page.evaluate(() => window.__plate.state().player.act)).toBe('roll')
  await shot('m1-roll')
  await page.evaluate(() => { const p = window.__plate; p.drive(null); p.place(4.4, 6.2, 1.5708); p.look(1.1, -0.25); p.advance(0.2) })
  await shot('m1-duty-station')
  await press(page, { interact: true })
  await page.evaluate(() => window.__plate.advance(0.7))
  await shot('m1-rest')
  await page.evaluate(() => window.__plate.advance(1.2))
  await shot('m1-rested')
  await leaveMuster(page)
  await page.evaluate(() => { const p = window.__plate; p.advance(3); p.place(1.2, 26.2, 0); p.look(0, -0.2) })
  await press(page, { lock: true })
  await page.evaluate(() => { const p = window.__plate; p.drive({ moveX: 1 }); p.advance(0.9); p.drive(null) })
  await press(page, { zoneY: 1 })
  await page.evaluate(() => window.__plate.advance(0.4))
  await shot('m1-lock-head')
  await press(page, { zoneX: -1 })
  await page.evaluate(() => window.__plate.advance(0.4))
  await shot('m1-lock-lead-arm')
  await page.evaluate(() => window.__plate.freeze(false))
  await page.keyboard.press('Escape')
  await expect.poll(() => page.evaluate(() => window.__plate.screen())).toBe('pause')
  await shot('m1-pause')
  await page.getByRole('button', { name: 'CONTROLS' }).click()
  await shot('m1-controls')
})

test('shots: phone-size title and HUD', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  await boot(page)
  await page.screenshot({ path: 'test-results/shots/m1-title-390.jpg', type: 'jpeg', quality: 86 })
  await newDuty(page, 'tap')
  await page.evaluate(() => { const p = window.__plate; p.place(0, 25, 0); p.look(0, -0.2) })
  await press(page, { lock: true })
  await press(page, { zoneY: 1 })
  await page.evaluate(() => window.__plate.advance(3))
  await page.screenshot({ path: 'test-results/shots/m1-play-390.jpg', type: 'jpeg', quality: 86 })
  await ctx.close()
  const wide = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  const land = await wide.newPage()
  await boot(land)
  await newDuty(land, 'tap')
  await land.evaluate(() => { const p = window.__plate; p.place(4.4, 6.2, 1.5708); p.look(1.1, -0.25); p.advance(3) })
  await land.screenshot({ path: 'test-results/shots/m1-play-844.jpg', type: 'jpeg', quality: 86 })
  await wide.close()
})

test('shots: M2 dummy sheared, the Warden duel, open, fallen', async ({ page }) => {
  test.setTimeout(240_000)
  fs.mkdirSync('test-results/shots', { recursive: true })
  const shot = (name: string) => page.screenshot({ path: `test-results/shots/${name}.jpg`, type: 'jpeg', quality: 86 })
  await boot(page)
  await shot('m2-title')
  await newDuty(page)
  await page.evaluate(() => { const p = window.__plate; p.advance(3); p.place(0.5, 28.4, -0.3); p.look(-0.5, -0.18); const d = p.state().targets[0]; d.plates.offArm!.integrity = 2; d.plates.torso!.integrity = 20 })
  await press(page, { lock: true })
  await press(page, { light: true })
  for (let i = 0; i < 8; i++) await page.evaluate(() => window.__plate.advance(0.1))
  await shot('m2-dummy-sheared')
  // the Warden: mid-swing with the player's shield up
  await page.evaluate(() => { const p = window.__plate; p.place(0.3, 43.6, 0); p.look(0.6, -0.16); p.advance(0.1) })
  await press(page, { lock: true })
  await page.evaluate(() => {
    const p = window.__plate
    p.drive({ guard: true })
    for (let i = 0; i < 120 && !p.state().targets[1].atk; i++) p.advance(0.1)
    const w = p.state().targets[1]
    if (w.atk) p.advance(Math.max(1, w.atk.windup - w.atk.tick) / 60)
  })
  await shot('m2-warden-swing')
  await page.evaluate(() => {
    const p = window.__plate, s = p.state(), w = s.targets[1]
    p.drive(null)
    w.atk = null; w.plates.leadArm = null; w.plates.torso!.integrity = 20; w.hp = 150; w.stance = w.stanceMax
    w.stun = { kind: 'floored', ticks: 170 }; w.act = 'stun'
    s.drops.push({ id: 'shot', plate: 'lineLeadBrace', zone: 'leadArm', from: w.id, x: w.pos.x + 0.9, z: w.pos.z - 0.5, yaw: 0.7, lives: 0 })
    s.player.plates.head = null; s.player.plates.offArm!.integrity = 8; s.player.hp = 62; s.player.weapon = 1
    for (let i = 0; i < 6; i++) p.advance(0.1)
  })
  await press(page, { zoneX: -1 })
  await page.evaluate(() => window.__plate.advance(0.3))
  await shot('m2-warden-open')
  await press(page, { light: true })
  await page.evaluate(() => { for (let i = 0; i < 5; i++) window.__plate.advance(0.07) })
  await shot('m2-critical')
  await page.evaluate(() => { const p = window.__plate; p.state().player.hp = 0; for (let i = 0; i < 8; i++) p.advance(0.1) })
  await shot('m2-fallen')
})

test('shots: M2 phone-size fight', async ({ browser }) => {
  for (const [w, h] of [[390, 844], [844, 390]] as const) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
    const page = await ctx.newPage()
    await boot(page)
    await newDuty(page, 'tap')
    await page.evaluate(() => { const p = window.__plate; p.advance(3); p.place(0.3, 43.6, 0); p.look(0.5, -0.16); p.advance(0.1) })
    await press(page, { lock: true })
    await page.evaluate(() => {
      const p = window.__plate, s = p.state(), wd = s.targets[1]
      wd.plates.leadArm = null; wd.hp = 150
      wd.stun = { kind: 'floored', ticks: 170 }; wd.act = 'stun'
      s.player.plates.head = null; s.player.hp = 62
      for (let i = 0; i < 6; i++) p.advance(0.1)
    })
    await page.screenshot({ path: `test-results/shots/m2-play-${w}.jpg`, type: 'jpeg', quality: 86 })
    await ctx.close()
  }
})

test('shots: M3 to M6 the figure gallery, the Night Shift slice, the Muster sheet, the boss and the tools', async ({ page }) => {
  test.setTimeout(600000)
  fs.mkdirSync('test-results/shots', { recursive: true })
  const shot = (name: string) => page.screenshot({ path: `test-results/shots/${name}.jpg`, type: 'jpeg', quality: 86 })
  const gallery = async (q: string, name: string) => {
    await page.goto('./?' + q)
    await page.waitForFunction(() => (window as unknown as { __gallery?: { ready: boolean } }).__gallery?.ready === true)
    await page.waitForTimeout(500)
    await shot(name)
  }
  await gallery('gallery&still&yaw=30', 'm3-parts')
  await gallery('gallery=figure&still&yaw=25', 'm3-figure-front')
  await gallery('gallery=figure&still&yaw=205', 'm3-figure-back')
  await gallery('gallery=figure&still&yaw=35&weapon=Maul&pose=heavy', 'm3-figure-maul')
  await gallery('gallery=figure&still&yaw=25&bare=head,leadArm&cracked=torso', 'm3-figure-plates-lost')

  await boot(page)
  await newDuty(page)
  const calm = () => page.evaluate(() => { for (const t of window.__plate.state().targets) t.ai.wait = 999999 })
  const at = (x: number, z: number, yaw: number, cy: number, pitch = -0.14) => page.evaluate(([x, z, yaw, cy, pitch]) => { const p = window.__plate; p.place(x, z, yaw); p.look(cy, pitch); p.advance(0.15) }, [x, z, yaw, cy, pitch] as const)
  await calm()
  await page.evaluate(() => window.__plate.advance(3))
  await at(0, 64.5, 0, 0)
  await shot('m4-stack-row')
  await at(-5.2, 72.5, 0, -0.5)
  await shot('m4-hound')
  await at(2.4, 87.2, 0, 0.3)
  await shot('m4-catch-pole')
  await at(-1.2, 114.2, 0, 0.3)
  await shot('m4-gallery-marksman')
  await at(11.3, 100, 0, 0)
  await shot('m4-breacher')
  await at(10.6, 81.2, -1.5708, -1.5708)
  await shot('m4-shutter-prompt')
  await press(page, { interact: true })
  await page.evaluate(() => window.__plate.advance(1.2))
  await shot('m4-shutter-open')
  await at(5.4, 68.6, 1.5708, 1.2)
  await shot('m4-hidden-store')

  // the Muster Point sheet
  await page.evaluate(() => { const p = window.__plate; p.place(4.5, 6, 1.5708); p.advance(0.1) })
  await press(page, { interact: true })
  await page.evaluate(() => window.__plate.advance(2))
  await expect.poll(() => page.evaluate(() => window.__plate.screen())).toBe('muster')
  await page.evaluate(() => window.__plate.give({ tally: 1240, rivets: 2, barStock: 1, armory: ['breachCuirass', 'scoutVest'], wrecked: ['lineHelm'] }))
  await shot('m5-muster-level')
  await page.locator('#muster button[data-tab="plates"]').click()
  await shot('m5-muster-plates')
  await page.locator('#muster button[data-tab="bench"]').click()
  await shot('m5-muster-bench')
  await leaveMuster(page)

  // the boss
  await calm()
  await at(11.3, 126.4, 0, 0, -0.1)
  await page.evaluate(() => window.__plate.advance(0.3))
  await shot('m5-boss-wall')
  await page.evaluate(() => { const p = window.__plate, s = p.state(); for (const t of s.targets) if (t.kind === 'bearer') { t.hp = 0 } p.advance(0.5); const v = s.targets.find((t) => t.id === 'voss')!; v.ai.wait = 0; v.ai.aim = 99999; p.place(11.3, 133, 0); p.look(0, -0.1); p.advance(1.1) })
  await shot('m5-boss-voss')

  // the tools
  await page.goto('./sounds.html')
  await page.waitForFunction(() => (window as unknown as { __sounds?: { ready: boolean } }).__sounds?.ready === true)
  await shot('m6-sounds-page')
  await page.goto('./?seed=7&tune')
  await page.waitForFunction(() => !!window.__plate)
  await newDuty(page)
  await page.locator('.tune-tab').click()
  await shot('m6-tuning-panel')
})

test('shots: M5 a phone in the slice', async ({ browser }) => {
  fs.mkdirSync('test-results/shots', { recursive: true })
  for (const [w, h] of [[390, 844], [844, 390]] as const) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
    const page = await ctx.newPage()
    await boot(page)
    await newDuty(page, 'tap')
    await page.evaluate(() => { const p = window.__plate; for (const t of p.state().targets) t.ai.wait = 999999; p.advance(3); p.place(0, 64.5, 0); p.look(0, -0.14); p.advance(0.2) })
    await page.screenshot({ path: `test-results/shots/m5-phone-${w}.jpg`, type: 'jpeg', quality: 86 })
    await page.evaluate(() => { const p = window.__plate; p.place(11.3, 126.4, 0); p.look(0, -0.1); for (const t of p.state().targets) t.ai.wait = 999999; p.advance(0.3) })
    await page.screenshot({ path: `test-results/shots/m5-phone-boss-${w}.jpg`, type: 'jpeg', quality: 86 })
    await ctx.close()
  }
})
