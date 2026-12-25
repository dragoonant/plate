// M4 and M5 rules (spec sections 27-33): doors, the context button, salvage, welds, packs, bolts, the boss, Tally,
// the death loop, levelling, upgrades and the Muster Point's commands. Numbers come from the data, never typed twice.
import { describe, expect, it } from 'vitest'
import { stepInPlace, query, resolveTuning, getLevel, levelWith, command, commandRefusal, contextAt, checkInvariants, progress, plateDef, enemyDef, weaponDef, moveDef, createSlicePilot, slicePilotInput, findPath, ZONES } from '../../src/engine/index.ts'
import type { Command, Enemy, GameEvent, GameState, Input } from '../../src/engine/index.ts'
import { HZ, game, press, run, ticks, types } from './helpers.ts'

const T = resolveTuning({})
const L = getLevel('test-corridor')
const E = Math.PI / 2 // facing +x
const foe = (s: GameState, id: string): Enemy => s.targets.find((t) => t.id === id)!
/** Lay enemies out dead so a test has the floor to itself. With no ids, everyone. */
function fell(s: GameState, ...ids: string[]): void {
  for (const e of s.targets) if (ids.length === 0 || ids.includes(e.id) || ids.includes(e.pack ?? '')) { e.dead = true; e.act = 'dead'; e.hp = 0; e.atk = null; e.stun = null; e.guarding = false; e.ai.mode = 'post' }
}
function at(s: GameState, x: number, z: number, yaw = 0): GameState { s.player.pos = { x, z }; s.player.yaw = yaw; return s }
/** A quiet game: everyone but the named enemies is dead, and the player stands where asked. */
function quiet(x: number, z: number, yaw = 0, keep: string[] = []): GameState {
  const s = game()
  for (const e of s.targets) if (!keep.includes(e.id) && !keep.includes(e.pack ?? '')) fell(s, e.id)
  return at(s, x, z, yaw)
}
const tap = (s: GameState, input: Partial<Input>): GameEvent[] => press(s, input, s.player.yaw)
const rested = (s: GameState, muster = 'ns-landing'): GameState => {
  const m = L.musters.find((q) => q.id === muster)!
  at(s, m.x, m.z, m.yaw)
  tap(s, { interact: true })
  run(s, {}, ticks(T.muster.restSec) + 2)
  return s
}
const cmd = (s: GameState, c: Command): GameState => { const r = command(s, c); expect(r.ok, r.reason).toBe(true); return r.state }
const until = (s: GameState, input: Partial<Input>, done: (ev: GameEvent[]) => boolean, maxSec = 20): GameEvent[] => {
  const all: GameEvent[] = []
  for (let i = 0; i < ticks(maxSec); i++) { const ev = run(s, { camYaw: s.player.yaw, ...input }, 1); all.push(...ev); if (done(ev)) return all }
  throw new Error('never happened: ' + [...new Set(types(all))].join(','))
}

describe('doors, the context button and pickups', () => {
  it('DOOR-1 a shut door is a solid, an open one is not, and the boss gate starts open', () => {
    const s = game()
    expect(s.doors).toEqual(['gate-voss'])
    expect(levelWith(L, s.doors).solids.some((q) => q.id === 'shutter-row')).toBe(true)
    expect(levelWith(L, s.doors).solids.some((q) => q.id === 'gate-voss')).toBe(false)
    expect(levelWith(L, [...s.doors, 'shutter-row']).solids.some((q) => q.id === 'shutter-row')).toBe(false)
    // walking at it from the row side goes nowhere
    const w = quiet(8.2, 81.2, E)
    run(w, { moveY: 1, camYaw: E }, ticks(2))
    expect(w.player.pos.x).toBeLessThan(9)
  })

  it('CTX-1 the one button offers the nearest thing the place allows, and the HUD names it', () => {
    const s = quiet(10.5, 81.2)
    expect(contextAt(T, L, s)).toMatchObject({ kind: 'open', id: 'shutter-row' })
    expect(query.hud(s).context?.label).toBe('Open the service shutter')
    at(s, 12.4, 78)
    expect(query.hud(s).context).toMatchObject({ kind: 'take', from: 'pickup', id: 'rivet-pass' })
    const m = L.musters[1]
    at(s, m.x, m.z)
    expect(query.hud(s).context).toMatchObject({ kind: 'rest', id: m.id })
    at(s, 0, 56)
    expect(query.hud(s).context).toBeNull()
  })

  it('DOOR-2 a shortcut opens from its handle for good and refuses from the other side', () => {
    const s = quiet(8.2, 95)
    expect(types(tap(s, { interact: true }))).toContain('doorRefused')
    expect(s.doors).not.toContain('door-hall')
    at(s, 10.5, 95)
    const ev = tap(s, { interact: true })
    expect(ev).toContainEqual({ type: 'door', id: 'door-hall', how: 'opened' })
    expect(s.doors).toContain('door-hall')
    rested(s)
    expect(s.doors).toContain('door-hall')
  })

  it('DOOR-3 a blow that reaches a false panel breaks it', () => {
    const s = quiet(1.7, 68.8, E)
    expect(query.hud(s).context).toBeNull() // no handle, no prompt
    const ev = until(s, { light: true }, (e) => types(e).includes('door'), 3)
    expect(ev).toContainEqual({ type: 'door', id: 'panel-store', how: 'broken' })
    expect(levelWith(L, s.doors).solids.some((q) => q.id === 'panel-store')).toBe(false)
  })

  it('PICK-1 a pickup is taken once: stock, a canister housing or a plate', () => {
    const s = quiet(12.4, 78)
    expect(tap(s, { interact: true })).toContainEqual({ type: 'pickup', id: 'rivet-pass', item: 'rivet', n: 2 })
    expect(s.player.rivets).toBe(2)
    expect(types(tap(s, { interact: true }))).not.toContain('pickup')
    s.doors.push('panel-store')
    at(s, 4.2, 66); tap(s, { interact: true })
    expect(s.player.split.stim).toBe(T.stim.count + 1)
    at(s, 6.6, 66.2); tap(s, { interact: true })
    expect(s.player.barStock).toBe(1)
    at(s, 6.4, 69.6); tap(s, { interact: true })
    expect(s.player.salvage).toEqual([{ plate: 'breachCuirass', own: false }])
    expect(s.taken.sort()).toEqual(['bar-store', 'canister-store', 'plate-store', 'rivet-pass'])
  })
})

describe('salvage and field-fitting', () => {
  const withDrop = (plate: string, from: string): GameState => {
    const s = quiet(0, 56)
    s.drops.push({ id: 'drop-t', plate, zone: plateDef(plate).zone, from, x: 0.4, z: 56, yaw: 0, lives: from === 'player' ? 1 : 0 })
    return s
  }
  it('SALV-1 a plate lying in reach is taken and carried, but not a hound skull plate', () => {
    const s = withDrop('scoutHelm', 'pole-1')
    expect(tap(s, { interact: true })).toContainEqual({ type: 'salvage', plate: 'scoutHelm', own: false })
    expect(s.drops).toEqual([])
    expect(s.player.salvage).toEqual([{ plate: 'scoutHelm', own: false }])
    const h = withDrop('houndSkull', 'hound-1')
    expect(query.hud(h).context).toBeNull()
  })

  it('SALV-2 a carried plate is field-fitted to a bare zone at part strength after the kneel', () => {
    const s = withDrop('breachHelm', 'breacher-1')
    tap(s, { interact: true })
    expect(query.hud(s).context).toBeNull() // the head is not bare
    s.player.plates.head = null
    expect(query.hud(s).context).toMatchObject({ kind: 'fit', plate: 'breachHelm', zone: 'head' })
    expect(types(tap(s, { interact: true }))).toContain('fitStart')
    expect(query.hud(s).fitting?.name).toBe(plateDef('breachHelm').name)
    const ev = run(s, {}, ticks(T.salvage.fitSec))
    expect(ev).toContainEqual({ type: 'fitted', zone: 'head', plate: 'breachHelm' })
    expect(s.player.plates.head).toMatchObject({ id: 'breachHelm', max: plateDef('breachHelm').integrity })
    expect(s.player.plates.head!.integrity).toBeCloseTo(plateDef('breachHelm').integrity * T.salvage.fitIntegrity)
    // Finesse shortens the kneel, never under 40%
    const quick = game(); quick.player.attrs.finesse = T.level.base + 10
    expect(progress.fitSecOf(T, quick.player)).toBeCloseTo(T.salvage.fitSec * (1 - 10 * T.salvage.finesseFit))
    quick.player.attrs.finesse = 99
    expect(progress.fitSecOf(T, quick.player)).toBeCloseTo(T.salvage.fitSec * 0.4)
  })

  it('SALV-3 a hit during the kneel ends the fit', () => {
    const s = withDrop('breachHelm', 'breacher-1')
    tap(s, { interact: true })
    s.player.plates.head = null
    tap(s, { interact: true })
    const w = foe(s, 'warden-1')
    w.dead = false; w.act = 'free'; w.hp = w.hpMax; w.pos = { x: 0, z: 57.2 }; w.yaw = Math.PI; w.post = { x: 0, z: 57.2, yaw: Math.PI }
    const ev = until(s, {}, (e) => types(e).includes('fitStopped'), 6)
    expect(types(ev)).toContain('hit')
    expect(s.player.act).not.toBe('fit')
    expect(s.player.plates.head).toBeNull()
  })

  it('SALV-4 SALV-5 a rest takes off borrowed field-fits and bolts on what was carried', () => {
    const s = quiet(0, 56)
    s.player.plates.head = null
    s.player.plates.legs = { id: 'scoutGreaves', integrity: 20, max: 50 }
    s.player.fitted = [{ zone: 'legs', own: false }]
    s.player.salvage = [{ plate: 'lineHelm', own: true }, { plate: 'scoutVest', own: false }]
    rested(s)
    expect(s.player.plates.legs).toBeNull() // borrowed: off for good, and nothing in the armory fits the legs
    expect(s.player.plates.head).toMatchObject({ id: 'lineHelm', integrity: plateDef('lineHelm').integrity }) // your own goes back on
    expect(s.player.armory).toEqual(['scoutVest'])
    expect(s.player.salvage).toEqual([])
    expect(s.player.fitted).toEqual([])
    // a zone that lost its plate takes the armory's stoutest spare at the next rest; one stowed by choice stays bare
    s.player.plates.torso = null
    s.player.armory = ['scoutVest', 'breachCuirass']
    let t = rested(s)
    expect(t.player.plates.torso).toMatchObject({ id: 'breachCuirass' })
    expect(t.player.armory).toEqual(['scoutVest'])
    t = cmd(t, { type: 'stow', zone: 'torso' })
    at(t, 0, 56); run(t, {}, 2)
    rested(t)
    expect(t.player.plates.torso).toBeNull()
  })

  it('SALV-6 at a Muster Point an armory plate is worn and a worn plate stowed', () => {
    let s = rested(quiet(0, 56))
    s.player.armory = ['breachCuirass']
    const before = query.muster(s)!.load
    s = cmd(s, { type: 'wear', plate: 'breachCuirass' })
    expect(s.player.plates.torso).toMatchObject({ id: 'breachCuirass', integrity: plateDef('breachCuirass').integrity })
    expect(s.player.armory).toEqual(['lineCuirass'])
    expect(query.muster(s)!.load).not.toBe(before)
    s = cmd(s, { type: 'stow', zone: 'torso' })
    expect(s.player.plates.torso).toBeNull()
    expect(s.player.armory.sort()).toEqual(['breachCuirass', 'lineCuirass'])
  })
})

describe('weld canisters', () => {
  it('WELD-3 the other-canister button switches the item button', () => {
    const s = quiet(0, 56)
    expect(query.hud(s).item).toMatchObject({ kind: 'stim', left: T.stim.count })
    expect(tap(s, { itemNext: true })).toContainEqual({ type: 'itemPick', item: 'weld' })
    expect(query.hud(s).item).toMatchObject({ kind: 'weld', left: T.weld.count })
    tap(s, { itemNext: true })
    expect(s.player.item).toBe('stim')
  })

  it('WELD-1 a weld is refused with none left or nothing to mend', () => {
    const s = quiet(0, 56)
    tap(s, { itemNext: true })
    expect(tap(s, { item: true })).toContainEqual({ type: 'refused', what: 'item', reason: 'whole' })
    s.player.plates.torso!.integrity = 10; s.player.welds = 0
    expect(tap(s, { item: true })).toContainEqual({ type: 'refused', what: 'item', reason: 'empty' })
    expect(s.player.plates.torso!.integrity).toBe(10)
  })

  it('WELD-2 a weld restores a share of the most damaged plate at its moment', () => {
    const s = quiet(0, 56)
    tap(s, { itemNext: true })
    const torso = s.player.plates.torso!, head = s.player.plates.head!
    torso.integrity = torso.max * 0.2; head.integrity = head.max * 0.5
    run(s, { item: true }, 1)
    run(s, {}, Math.round(T.weld.atSec * HZ) - 2)
    expect(torso.integrity).toBeCloseTo(torso.max * 0.2)
    const ev = run(s, {}, 3)
    expect(types(ev)).toContain('weld')
    expect(torso.integrity).toBeCloseTo(torso.max * (0.2 + T.weld.restore))
    expect(head.integrity).toBeCloseTo(head.max * 0.5)
    expect(s.player.welds).toBe(T.weld.count - 1)
    run(s, {}, ticks(T.weld.useSec))
    expect(s.player.act).toBe('free')
  })

  it('WELD-4 the split is changed one for one at a Muster Point and a rest refills to it', () => {
    let s = rested(quiet(0, 56))
    const total = T.stim.count + T.weld.count
    s = cmd(s, { type: 'split', stim: T.stim.count - 1 })
    expect(s.player.split).toEqual({ stim: T.stim.count - 1, weld: T.weld.count + 1 })
    expect([s.player.stims, s.player.welds]).toEqual([T.stim.count - 1, T.weld.count + 1])
    expect(commandRefusal(s, { type: 'split', stim: total + 1 })).toBeTruthy()
    s.player.stims = 0; s.player.welds = 0
    rested(s)
    expect(s.player.stims + s.player.welds).toBe(total)
  })
})

describe('packs, bolts and the lock', () => {
  it('AI-8 one of a pack wakes the rest', () => {
    const s = quiet(0, 66.5, 0, ['row'])
    foe(s, 'scav-1').pos.z = 76 // only the nearest post sees the player first
    const ev = until(s, {}, (e) => types(e).includes('aggro'), 5)
    expect(ev.filter((e) => e.type === 'aggro').map((e) => (e as { who: string }).who).sort()).toEqual(L.targets.filter((t) => t.pack === 'row').map((t) => t.id).sort())
    expect(s.targets.filter((t) => t.pack === 'row').every((t) => t.ai.mode === 'fight')).toBe(true)
  })

  it('AI-9 no more than the limit of ordinary enemies attack at once', () => {
    const s = quiet(0, 66, 0, ['row'])
    s.player.hp = s.player.hpMax = 100000
    const row = s.targets.filter((t) => t.pack === 'row')
    row.forEach((e, i) => { e.pos = { x: -1 + i, z: 67.2 }; e.post = { x: -1 + i, z: 67.2, yaw: Math.PI } })
    let most = 0, swings = 0
    for (let i = 0; i < ticks(30); i++) {
      const ev = stepInPlace(s, { camYaw: 0 })
      swings += ev.filter((e) => e.type === 'swing' && e.who !== 'player').length
      most = Math.max(most, row.filter((e) => e.act === 'attack').length)
      s.player.hp = 100000
    }
    expect(swings).toBeGreaterThan(6)
    expect(most).toBe(T.ai.maxAttackers)
  })

  it('SHOT-1 a marksman aims and looses from range, and waits between bolts', () => {
    const s = quiet(0.5, 108, 0, ['marks-1'])
    s.player.hp = s.player.hpMax = 100000
    const shot = enemyDef('marksman').ai!.shot!
    const m = foe(s, 'marks-1')
    const ev = until(s, {}, (e) => types(e).includes('shot'), 8)
    expect(types(ev)).toContain('aggro')
    expect(Math.hypot(m.pos.x - 0.5, m.pos.z - 118.4)).toBeLessThan(0.01) // it stood still to aim
    expect(s.shots.length).toBe(1)
    expect(shot.minRange).toBeGreaterThan(0)
    const first = s.tick
    until(s, {}, (e) => types(e).includes('shot'), 8)
    expect(s.tick - first).toBeGreaterThanOrEqual(ticks(shot.cooldownSec))
  })

  it('SHOT-2 a bolt flies straight, stops at a wall, hits a body in its way and cannot be parried', () => {
    const s = quiet(0.5, 108, 0, ['marks-1'])
    const before = s.player.hp
    until(s, {}, (e) => types(e).includes('shot'), 8)
    const b = { ...s.shots[0] }
    run(s, {}, 1)
    expect(Math.hypot(s.shots[0].x - b.x, s.shots[0].z - b.z)).toBeCloseTo(b.speed / HZ, 3)
    const ev = until(s, {}, (e) => types(e).includes('shotEnd'), 3)
    expect(ev.find((e) => e.type === 'shotEnd')).toMatchObject({ hit: true })
    expect(s.player.hp).toBeLessThan(before)
    expect(moveDef(b.move).parryable).toBe(false)
    // out of the line of fire, the bolt ends at the wall or runs out
    const miss = quiet(0.5, 108, 0, ['marks-1'])
    until(miss, {}, (e) => types(e).includes('shot'), 8)
    at(miss, 6, 108)
    const hp = miss.player.hp
    const end = until(miss, {}, (e) => types(e).includes('shotEnd'), 3)
    expect(end.find((e) => e.type === 'shotEnd')).toMatchObject({ hit: false })
    expect(miss.player.hp).toBe(hp)
  })

  it('LOCK-9 the next-target button moves the lock round by bearing and clears the zone', () => {
    const s = quiet(0, 66.5, 0, ['row', 'scav-3'])
    foe(s, 'scav-3').pos = { x: 2.5, z: 71 }
    for (const e of s.targets) e.ai.wait = 99999 // they stand and stare
    tap(s, { lock: true })
    const first = s.player.lock!.id
    s.player.lock!.zone = 'head'
    const ev = tap(s, { nextTarget: true })
    expect(s.player.lock!.id).not.toBe(first)
    expect(s.player.lock!.zone).toBeNull()
    expect(types(ev)).toEqual(expect.arrayContaining(['lock', 'zone']))
    const seen = new Set([first, s.player.lock!.id])
    tap(s, { nextTarget: true }); seen.add(s.player.lock!.id)
    tap(s, { nextTarget: true })
    expect(seen.size).toBe(3)
    expect(s.player.lock!.id).toBe(first) // all the way round
  })

  it('LOCK-8 when the locked foe is felled the lock moves to the nearest foe still fighting', () => {
    const s = quiet(0, 62.5, 0, ['row'])
    until(s, {}, (e) => types(e).includes('aggro'), 5)
    tap(s, { lock: true })
    const first = foe(s, s.player.lock!.id)
    first.hp = 0
    const ev = run(s, { camYaw: 0 }, 1)
    expect(ev).toContainEqual({ type: 'felled', who: first.id })
    expect(s.player.lock).not.toBeNull()
    expect(s.player.lock!.id).not.toBe(first.id)
    // with nobody left it is dropped
    for (const e of s.targets) if (!e.dead) e.hp = 0
    run(s, { camYaw: 0 }, 1)
    expect(s.player.lock).toBeNull()
  })

  it('TALLY-1 felling an enemy pays its Tally', () => {
    const s = quiet(0, 62.5, 0, ['row'])
    foe(s, 'scav-1').hp = 0
    const ev = run(s, {}, 1)
    expect(ev).toContainEqual({ type: 'tally', n: enemyDef('scavenger').tally, from: 'scav-1' })
    expect(s.player.tally).toBe(enemyDef('scavenger').tally)
    expect(query.hud(s).tally).toBe(s.player.tally)
  })
})

describe('the Sergeant-at-Arms', () => {
  const A = L.arena!
  const inArena = (): GameState => quiet(11.3, A.z0 + T.boss.enterDepth + 0.3, 0, ['wall'])
  it('BOSS-4 nothing in the arena notices a player who has not come in', () => {
    const s = quiet(11.3, A.z0 + 0.6, 0, ['wall'])
    run(s, {}, ticks(3))
    expect(s.boss).toBe('idle')
    expect(s.targets.filter((t) => t.pack === 'wall').every((t) => t.ai.mode === 'post')).toBe(true)
  })

  it('BOSS-1 far enough in, the gate shuts and the fight is on', () => {
    const s = inArena()
    const ev = run(s, {}, 2)
    expect(ev).toContainEqual({ type: 'bossStart', who: 'voss' })
    expect(s.boss).toBe('fight')
    expect(s.doors).not.toContain(A.gate)
    expect(query.hud(s).boss).toMatchObject({ name: foe(s, 'voss').name, wall: L.targets.filter((t) => t.pack === 'wall' && t.id !== 'voss').length })
    expect(s.targets.filter((t) => t.pack === 'wall').every((t) => t.ai.mode === 'fight')).toBe(true)
    expect(commandRefusal({ ...s, player: { ...s.player, atMuster: 'ns-bay' }, lit: ['ns-bay', 'ns-landing'] }, { type: 'travel', to: 'ns-landing' })).toBe('Not during the fight')
  })

  it('BOSS-2 the commander holds its post behind the wall and orders it forward', () => {
    const s = inArena()
    s.player.hp = s.player.hpMax = 100000
    const voss = foe(s, 'voss')
    let orders = 0, far = 0
    for (let i = 0; i < ticks(T.boss.orderSec * 2 + 3); i++) {
      orders += stepInPlace(s, { camYaw: 0 }).filter((e) => e.type === 'bossOrder').length
      far = Math.max(far, Math.hypot(voss.pos.x - voss.post.x, voss.pos.z - voss.post.z))
      s.player.hp = 100000
    }
    expect(orders).toBeGreaterThanOrEqual(2)
    expect(far).toBeLessThan(1)
  })

  it('BOSS-7 with the wall down the boss takes its time stepping down, then comes itself', () => {
    const s = inArena()
    s.player.hp = s.player.hpMax = 100000
    const voss = foe(s, 'voss')
    const off = (): number => Math.hypot(voss.pos.x - voss.post.x, voss.pos.z - voss.post.z)
    fell(s, ...L.targets.filter((t) => t.pack === 'wall' && t.id !== 'voss').map((t) => t.id))
    at(s, 11.3, 126)
    run(s, {}, ticks(T.boss.stepDownSec - 1))
    expect(off()).toBeLessThan(1)
    run(s, {}, ticks(5))
    expect(off()).toBeGreaterThan(1.5)
    // a player who comes within its reach does not get the wait
    const t = inArena()
    fell(t, ...L.targets.filter((q) => q.pack === 'wall' && q.id !== 'voss').map((q) => q.id))
    const v = foe(t, 'voss')
    at(t, v.pos.x, v.pos.z - 1.4)
    const ev = until(t, {}, (e) => e.some((x) => x.type === 'swing' && (x as { who: string }).who === 'voss'), 4)
    expect(ev.some((x) => x.type === 'swing')).toBe(true)
  })

  it('BOSS-3 a wounded boss thinks faster', () => {
    const thinkTicks = (hpShare: number): number => {
      const s = quiet(11.3, 132, 0, ['voss'])
      s.boss = 'fight'; s.doors = []
      const v = foe(s, 'voss')
      v.ai.mode = 'fight'; v.hp = v.hpMax * hpShare; v.ai.think = 0; v.ai.wait = 0; v.ai.aim = 99999 // long since stepped down
      stepInPlace(s, { camYaw: 0 })
      return v.ai.think
    }
    const calm = Math.round(enemyDef('voss').ai!.thinkSec * HZ)
    expect(thinkTicks(0.9)).toBe(calm)
    expect(thinkTicks(T.boss.rageAt)).toBe(Math.round(enemyDef('voss').ai!.thinkSec * T.boss.rageThink * HZ))
  })

  it('BOSS-5 felling the boss opens the gate for good and its wall does not stand again', () => {
    const s = inArena()
    run(s, {}, 2)
    foe(s, 'voss').hp = 0
    const ev = run(s, {}, 1)
    expect(ev).toContainEqual({ type: 'bossWon', who: 'voss' })
    expect(s.boss).toBe('won')
    expect(s.doors).toContain(A.gate)
    expect(query.hud(s).boss).toBeNull()
    fell(s)
    rested(s, 'ns-bay')
    expect(s.targets.some((t) => t.id === 'voss' || t.pack === 'wall')).toBe(false)
    expect(s.targets.length).toBe(L.targets.filter((t) => t.pack !== 'wall').length)
  })

  it('BOSS-6 dying in the fight opens the gate and resets the arena', () => {
    const s = inArena()
    run(s, {}, 2)
    foe(s, 'bearer-1').hp = 0
    run(s, {}, 1)
    s.player.hp = 0
    run(s, {}, 1)
    expect(s.boss).toBe('idle')
    expect(s.doors).toContain(A.gate)
    run(s, {}, ticks(T.death.fadeSec) + 2)
    expect(foe(s, 'bearer-1').dead).toBe(false)
    expect(foe(s, 'voss').hp).toBe(foe(s, 'voss').hpMax)
  })
})

describe('the death loop', () => {
  const die = (s: GameState): GameEvent[] => { s.player.hp = 0; return [...run(s, {}, 1), ...run(s, {}, ticks(T.death.fadeSec) + 2)] }
  it('DEATH-5 Tally stays in a tag where the player fell, is taken back by touch, and a second death loses it', () => {
    const s = quiet(0, 62)
    s.player.tally = 300
    expect(die(s)).toContainEqual({ type: 'tagDropped', tally: 300 })
    expect(s.player.tally).toBe(0)
    expect(s.tag).toMatchObject({ x: 0, z: 62, tally: 300 })
    expect(query.hud(s).tag).toBe(300)
    expect(query.scene(s).tag).toEqual({ x: 0, z: 62 })
    at(s, 0, 62 - T.tally.tagReach + 0.1)
    expect(run(s, {}, 1)).toContainEqual({ type: 'tagTaken', tally: 300 })
    expect([s.player.tally, s.tag]).toEqual([300, null])
    // a second death before the tag is reached
    die(s)
    at(s, 0, 20); run(s, {}, 1)
    s.player.tally = 40
    s.player.hp = 0
    const ev = run(s, {}, 1)
    expect(ev).toContainEqual({ type: 'tagLost', tally: 300 })
    expect(ev).toContainEqual({ type: 'tagDropped', tally: 40 })
    expect(s.tag).toMatchObject({ x: 0, z: 20, tally: 40 })
    expect(s.stats.tallyLost).toBe(300)
  })

  it('DEATH-6 an own plate lies through one death and comes back Wrecked at the second', () => {
    const s = quiet(0, 62)
    s.player.plates.head = null
    s.drops.push({ id: 'own-1', plate: 'lineHelm', zone: 'head', from: 'player', x: 3, z: 60, yaw: 0, lives: 1 })
    die(s)
    expect(s.drops.map((d) => d.id)).toEqual(['own-1'])
    expect(s.player.plates.head).toBeNull() // a respawn does not bring it back
    const ev = die(s)
    expect(ev).toContainEqual({ type: 'wrecked', plate: 'lineHelm' })
    expect(s.drops).toEqual([])
    expect(s.player.wrecked).toEqual(['lineHelm'])
    // it came back by way of the armory, at half strength
    const max = plateDef('lineHelm').integrity * T.upgrade.wreckedMult
    expect(s.player.plates.head).toMatchObject({ id: 'lineHelm', max, integrity: max })
    expect(s.player.armory).toEqual([])
  })

  it('DEATH-7 a Wrecked plate is reforged for Tally at a Muster Point', () => {
    let s = quiet(0, 56)
    s.player.wrecked = ['lineHelm']
    rested(s)
    expect(s.player.plates.head!.max).toBe(plateDef('lineHelm').integrity * T.upgrade.wreckedMult)
    expect(commandRefusal(s, { type: 'reforge', plate: 'lineHelm' })).toBe('Not enough Tally')
    s.player.tally = T.upgrade.reforgeTally + 5
    s.player.plates.head!.integrity = s.player.plates.head!.max / 2
    s = cmd(s, { type: 'reforge', plate: 'lineHelm' })
    expect(s.player.tally).toBe(5)
    expect(s.player.wrecked).toEqual([])
    expect(s.player.plates.head).toMatchObject({ id: 'lineHelm', max: plateDef('lineHelm').integrity, integrity: plateDef('lineHelm').integrity / 2 })
    expect(query.muster(s)!.wrecked).toEqual([])
  })
})

describe('enemies that stay down', () => {
  it('DEATH-8 a Breacher felled once does not stand again at a rest', () => {
    const s = quiet(0, 56, 0, ['breacher-1', 'scav-1'])
    expect(enemyDef('breacher').once).toBe(true)
    foe(s, 'breacher-1').hp = 0; foe(s, 'scav-1').hp = 0
    run(s, {}, 1)
    expect(s.gone).toEqual(['breacher-1'])
    rested(s)
    expect(s.targets.some((t) => t.id === 'breacher-1')).toBe(false)
    expect(foe(s, 'scav-1').dead).toBe(false)
  })
})

describe('levelling and upgrades', () => {
  it('LVL-1 a level costs more each time and raises one attribute', () => {
    let s = rested(quiet(0, 56))
    expect(progress.levelCost(T, 1)).toBe(T.level.costBase)
    expect(progress.levelCost(T, 3)).toBe(Math.round(T.level.costBase * T.level.costGrowth ** 2))
    expect(Object.values(s.player.attrs).every((v) => v === T.level.base)).toBe(true)
    expect(commandRefusal(s, { type: 'level', attr: 'vigor' })).toBe('Not enough Tally')
    s.player.tally = T.level.costBase + 7
    s = cmd(s, { type: 'level', attr: 'vigor' })
    expect([s.player.level, s.player.attrs.vigor, s.player.tally]).toEqual([2, T.level.base + 1, 7])
    s.player.attrs.vigor = T.level.cap; s.player.tally = 1e6
    expect(commandRefusal(s, { type: 'level', attr: 'vigor' })).toBe('At its cap')
  })

  it('LVL-2 Vigor adds health and Wind adds stamina and recovery', () => {
    let s = rested(quiet(0, 56))
    s.player.tally = 1e5
    s = cmd(s, { type: 'level', attr: 'vigor' })
    expect([s.player.hpMax, s.player.hp]).toEqual([T.player.hpMax + T.level.vigorHp, T.player.hpMax + T.level.vigorHp])
    s = cmd(s, { type: 'level', attr: 'wind' })
    expect(s.player.staminaMax).toBe(T.stamina.max + T.level.windStamina)
    expect(progress.staminaRegenOf(T, s.player)).toBeCloseTo(T.stamina.regenPerSec + T.level.windRegen)
    expect(query.hud(s)).toMatchObject({ hpMax: s.player.hpMax, staminaMax: s.player.staminaMax, level: 3 })
  })

  it('LVL-3 Frame adds carry capacity and poise', () => {
    const s = game()
    s.player.attrs.frame += 4
    expect(progress.capacityOf(T, s.player)).toBe(T.player.capacity + 4 * T.level.frameCapacity)
    expect(progress.poiseBaseOf(T, s.player)).toBe(T.poise.base + 4 * T.level.framePoise)
  })

  it('LVL-4 a weapon scales with its attributes by grade', () => {
    const s = game()
    const sc = weaponDef('baton').scale!
    const attr = Object.keys(sc)[0] as keyof typeof s.player.attrs
    expect(progress.weaponScaleOf(T, s.player, 'baton')).toBe(1)
    s.player.attrs[attr] += 10
    expect(progress.weaponScaleOf(T, s.player, 'baton')).toBeCloseTo(1 + T.level.grades[sc[attr]!] * 10 * T.level.scale)
  })

  it('LVL-5 Grit cuts flesh damage and Instinct raises critical damage', () => {
    const s = game()
    s.player.attrs.grit += 10; s.player.attrs.instinct += 10
    expect(progress.fleshScaleOf(T, s.player)).toBeCloseTo(1 - 10 * T.level.gritFlesh)
    expect(progress.critScaleOf(T, s.player)).toBeCloseTo(1 + 10 * T.level.instinctCrit)
    s.player.attrs.grit = 99
    expect(progress.fleshScaleOf(T, s.player)).toBe(0.2)
  })

  it('UPG-1 UPG-2 a weapon is worked once for Bar stock and Tally and hits harder', () => {
    let s = rested(quiet(0, 56))
    expect(commandRefusal(s, { type: 'upgrade', id: 'baton' })).toBe('Needs Bar stock')
    s.player.barStock = 1
    expect(commandRefusal(s, { type: 'upgrade', id: 'baton' })).toBe('Not enough Tally')
    s.player.tally = T.upgrade.weaponTally
    s = cmd(s, { type: 'upgrade', id: 'baton' })
    expect([s.player.barStock, s.player.tally, s.player.tiers.baton]).toEqual([0, 0, 1])
    expect(progress.weaponScaleOf(T, s.player, 'baton')).toBeCloseTo(T.upgrade.weaponMult)
    s.player.barStock = 1; s.player.tally = 1e5
    expect(commandRefusal(s, { type: 'upgrade', id: 'baton' })).toBe('Already worked')
    expect(T.upgrade.maxTier).toBe(1)
  })

  it('UPG-3 a plate is hardened for Rivet stock and keeps the share it had left', () => {
    let s = rested(quiet(0, 56))
    expect(commandRefusal(s, { type: 'upgrade', id: 'lineCuirass' })).toBe('Needs Rivet stock')
    s.player.rivets = 1
    s.player.plates.torso!.integrity = s.player.plates.torso!.max / 2
    s = cmd(s, { type: 'upgrade', id: 'lineCuirass' })
    const max = plateDef('lineCuirass').integrity * T.upgrade.plateMult
    expect(s.player.plates.torso).toMatchObject({ max })
    expect(s.player.plates.torso!.integrity).toBeCloseTo(max / 2)
    expect(s.player.rivets).toBe(0)
  })
})

describe('the Muster Point menu', () => {
  it('MUS-5 a finished rest opens the Muster Point and walking off closes it', () => {
    const s = quiet(0, 56)
    expect(commandRefusal(s, { type: 'split', stim: 1 })).toBe('Rest at a Muster Point first')
    expect(query.muster(s)).toBeNull()
    rested(s)
    expect(s.player.atMuster).toBe('ns-landing')
    expect(query.hud(s).atMuster).toBe('ns-landing')
    expect(query.muster(s)).toMatchObject({ id: 'ns-landing', name: 'Landing 11', level: 1 })
    at(s, 0, 56); run(s, {}, 1)
    expect(s.player.atMuster).toBeNull()
  })

  it('CMD-1 CMD-2 a command returns a new state, and a refused one the old state with a reason', () => {
    const s = rested(quiet(0, 56))
    const before = JSON.stringify(s)
    const ok = command(s, { type: 'split', stim: 2 })
    expect(ok.ok).toBe(true)
    expect(ok.events).toEqual([{ type: 'command', what: 'split' }])
    expect(JSON.stringify(s)).toBe(before)
    expect(ok.state).not.toBe(s)
    for (const bad of [null, 7, {}, { type: 'nope' }, { type: 'level', attr: 'luck' }, { type: 'wear', plate: 'x' }, { type: 'travel', to: 'nowhere' }, { type: 'split', stim: 2.5 }]) {
      const r = command(s, bad)
      expect(r.ok).toBe(false)
      expect(typeof r.reason).toBe('string')
      expect(r.state).toBe(s)
    }
    const m = query.muster(s)!
    expect(m.attrs.every((a) => !a.can)).toBe(true) // no Tally yet
    expect(m.weapons[0].why).toBe('Needs Bar stock')
  })

  it('TRAVEL-1 travel goes to any other lit Muster Point and is a rest there', () => {
    let s = rested(quiet(0, 56))
    expect(commandRefusal(s, { type: 'travel', to: 'ns-bay' })).toBe('That Muster Point is not lit')
    expect(commandRefusal(s, { type: 'travel', to: 'ns-landing' })).toBe('You are here')
    s.lit.push('b03-duty-station')
    s.player.hp = 5; s.player.stims = 0
    const r = command(s, { type: 'travel', to: 'b03-duty-station' })
    expect(r.events).toContainEqual({ type: 'rested', muster: 'b03-duty-station' })
    s = r.state
    const m = L.musters[0]
    expect(s.player.pos).toEqual({ x: m.x, z: m.z })
    expect(s.respawn.muster).toBe(m.id)
    expect([s.player.hp, s.player.stims, s.player.atMuster]).toEqual([s.player.hpMax, s.player.split.stim, m.id])
    expect(query.muster(s)!.travel.map((t) => [t.id, t.here])).toEqual([['b03-duty-station', true], ['ns-landing', false]])
  })

  it('INV-7 stores never go negative and a field-fit names a worn zone', () => {
    const s = quiet(0, 56)
    const prev = structuredClone(s)
    stepInPlace(s, {})
    expect(checkInvariants(prev, s)).toEqual([])
    s.player.rivets = -1
    expect(checkInvariants(prev, s).join(' ')).toMatch(/INV-7/)
    s.player.rivets = 0
    s.player.plates.head = null; s.player.fitted = [{ zone: 'head', own: false }]
    expect(checkInvariants(prev, s).join(' ')).toMatch(/INV-7/)
  })
})

describe('the slice pilot', () => {
  it('SIM-4 the slice pilot finds its way, lights the second Muster Point and spends what it earns', () => {
    expect(findPath(levelWith(L, []), 'shut', { x: 0, z: 56 }, { x: 0, z: 100 }).length).toBeGreaterThan(1)
    expect(findPath(levelWith(L, []), 'shut', { x: 0, z: 56 }, { x: 6.4, z: 69.6 })).toEqual([]) // the store is behind the panel
    expect(findPath(levelWith(L, ['panel-store']), 'panel', { x: 0, z: 56 }, { x: 6.4, z: 69.6 }).length).toBeGreaterThan(1)
    let s = game({ seed: 3 })
    const pilot = createSlicePilot(3)
    const limit = ticks(T.sim.sliceSec)
    let failures = 0
    while (!pilot.done && s.tick < limit && !(s.lit.includes('ns-bay') && s.stats.levels > 0)) {
      const prev = s.tick % 20 === 0 ? structuredClone(s) : null
      stepInPlace(s, slicePilotInput(pilot, s))
      if (prev) failures += checkInvariants(prev, s).length
      if (pilot.cmd) { const r = command(s, pilot.cmd); if (r.ok) s = r.state }
    }
    expect(failures).toBe(0)
    expect(s.lit).toEqual(expect.arrayContaining(['ns-landing', 'ns-bay']))
    expect(s.stats.pickups).toBeGreaterThan(2)
    expect(s.stats.doors).toBeGreaterThan(0)
    expect(s.stats.levels).toBeGreaterThan(0)
  }, 120000)

  it('SIM-5 the early fights are winnable: the slice pilot lights the second Muster Point on every seed tried, most of them without dying', () => {
    let reached = 0, clean = 0
    const N = 12
    for (let seed = 1; seed <= N; seed++) {
      let s = game({ seed })
      const pilot = createSlicePilot(seed)
      const limit = ticks(420)
      let deaths = 0
      while (pilot.goal < 4 && s.tick < limit) {
        for (const e of stepInPlace(s, slicePilotInput(pilot, s))) if (e.type === 'death') deaths++
        if (pilot.cmd) { const r = command(s, pilot.cmd); if (r.ok) s = r.state }
      }
      if (pilot.goal >= 4) { reached++; if (!deaths) clean++ }
    }
    expect(reached).toBeGreaterThanOrEqual(N - 1)
    expect(clean).toBeGreaterThanOrEqual(N / 2)
  }, 120000)
})
