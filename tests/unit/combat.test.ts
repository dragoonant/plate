// M2 combat rules (spec sections 16-26). Numbers are worked from the tuning and gear data, never typed in twice.
import { describe, expect, it } from 'vitest'
import { stepInPlace, query, resolveTuning, checkInvariants, createPilot, pilotInput, equipLoad, plateState, poiseMax, guardStability, parryWindow, naturalZone, moveDef, weaponDef, plateDef, shieldDef, enemyDef, ZONES } from '../../src/engine/index.ts'
import type { Enemy, Fighter, GameEvent, GameState, HitReport, ZoneId } from '../../src/engine/index.ts'
import { attackCost, guardOf, resolveHit, startAttack, stun, ticksOf } from '../../src/engine/combat.ts'
import { HZ, game, press, run, tapDodge, ticks, types } from './helpers.ts'
import { getLevel } from '../../src/engine/tuning.ts'
import { penetration, sightClear } from '../../src/engine/geom.ts'

const T = resolveTuning({})
type Hit = { type: 'hit' } & HitReport
const hitsOf = (ev: GameEvent[]): Hit[] => ev.filter((e): e is Hit => e.type === 'hit')
const dummyOf = (s: GameState): Enemy => s.targets.find((t) => t.kind === 'dummy')!
const wardenOf = (s: GameState): Enemy => s.targets.find((t) => t.kind === 'warden')!

/** The player 1.4 m in front of the drill dummy, each facing the other. The Warden is far away at its post. */
function atDummy(o: Parameters<typeof game>[0] = {}): GameState {
  const s = game(o)
  s.player.pos = { x: 0, z: 28.6 }; s.player.yaw = 0
  return s
}
/** The player 1.6 m in front of the Warden in the yard, each facing the other. */
function atWarden(o: Parameters<typeof game>[0] = {}): GameState {
  const s = game(o)
  s.player.pos = { x: 0, z: 44.4 }; s.player.yaw = 0
  return s
}
/** One strike resolved on the spot: the attacker is put at the first active tick of the move and the hit is worked out. */
function strike(s: GameState, a: Fighter, d: Fighter, move: string, o: { zone?: ZoneId; kind?: 'light' | 'heavy' | 'crit'; charge?: number } = {}): { hit: Hit | undefined; events: GameEvent[] } {
  const events: GameEvent[] = []
  const was = { stamina: a.stamina, wait: a.staminaWait }
  a.atk = null; a.stun = null; a.act = 'free'
  startAttack(T, HZ, a, move, o.kind ?? 'light', o.zone ?? null, 0, null, events)
  a.atk!.tick = a.atk!.windup
  if (o.charge) a.atk!.charge = o.charge
  resolveHit({ T, hz: HZ, s, events, poiseBase: (f) => (f.id === 'player' ? T.poise.base : enemyDef((f as Enemy).kind).poise) }, a, d)
  if (a.atk) { a.atk = null; a.act = 'free' }
  a.invuln = false; a.stamina = was.stamina; a.staminaWait = was.wait
  return { hit: hitsOf(events)[0], events }
}
const bare = (f: Fighter, ...zones: ZoneId[]) => { for (const z of zones) f.plates[z] = null }
/** Step one tick at a time until `until` says so; returns every event with the tick offset it came on. */
function until(s: GameState, input: Parameters<typeof run>[1], stop: (ev: GameEvent[]) => boolean, max = 600): { n: number; events: GameEvent[] } {
  const events: GameEvent[] = []
  for (let n = 0; n < max; n++) {
    const ev = run(s, input, 1)
    events.push(...ev)
    if (stop(ev)) return { n, events }
  }
  throw new Error('until: never happened')
}

describe('fighters and plates', () => {
  it('BODY-1 PLATE-1 PLATE-2 the player, the dummy and the Warden are fighters wearing the Line set, every plate intact', () => {
    const s = game()
    for (const f of [s.player, dummyOf(s), wardenOf(s)] as Fighter[]) {
      for (const z of ZONES) {
        expect(f.plates[z]!.integrity).toBe(plateDef(f.plates[z]!.id).integrity)
        expect(plateDef(f.plates[z]!.id).zone).toBe(z)
        expect(plateState(T, f.plates[z])).toBe('intact')
      }
      expect(f.atk).toBeNull(); expect(f.stun).toBeNull(); expect(f.act).toBe('free')
    }
    expect(query.hud(s).plates.map((p) => p.state)).toEqual(['intact', 'intact', 'intact', 'intact', 'intact'])
    expect(plateState(T, null)).toBe('exposed')
    expect(s.player.weapons).toEqual(['baton', 'blade', 'maul'])
  })

  it('PLATE-3 PLATE-4 a plate cracks at 30% Integrity, then absorbs half as much and gives half its Poise', () => {
    const s = atDummy(), d = dummyOf(s), p = s.player
    const def = plateDef(d.plates.torso!.id)
    const whole = strike(s, p, d, 'batonL1', { zone: 'torso' }).hit!
    expect(whole.plateAfter).toBe('intact')
    d.plates.torso!.integrity = def.integrity * T.plate.crackAt + 1
    const before = poiseMax(T, d, 0)
    const { hit, events } = strike(s, p, d, 'batonL1', { zone: 'torso' })
    expect(hit!.plateBefore).toBe('intact'); expect(hit!.plateAfter).toBe('cracked')
    expect(events).toContainEqual({ type: 'crack', who: d.id, zone: 'torso' })
    expect(poiseMax(T, d, 0)).toBeCloseTo(before - def.poise * (1 - T.plate.crackedPoise), 6)
    d.plates.torso!.integrity = def.integrity * T.plate.crackAt // still cracked, with room to take the next hit
    const cracked = strike(s, p, d, 'batonL1', { zone: 'torso' }).hit!
    const raw = weaponDef('baton').damage.blunt!
    expect(cracked.flesh).toBeCloseTo(raw * (1 - def.absorb.blunt * T.plate.crackedAbsorb) * T.dtype.bluntFlesh, 6)
    expect(cracked.flesh).toBeGreaterThan(whole.flesh)
  })

  it('PLATE-5 at 0 Integrity the plate shears: the zone is Exposed and the plate lies on the floor nearby', () => {
    const s = atDummy(), d = dummyOf(s)
    d.plates.leadArm!.integrity = 2
    const { hit, events } = strike(s, s.player, d, 'batonL1', { zone: 'leadArm' })
    expect(hit!.plateAfter).toBe('exposed'); expect(hit!.plateDamage).toBe(2)
    expect(d.plates.leadArm).toBeNull()
    expect(s.drops).toHaveLength(1)
    expect(s.drops[0]).toMatchObject({ zone: 'leadArm', from: d.id, plate: 'lineLeadBrace' })
    expect(Math.hypot(s.drops[0].x - d.pos.x, s.drops[0].z - d.pos.z)).toBeCloseTo(T.plate.dropDist, 6)
    expect(events.map((e) => e.type)).toContain('shear')
    expect(query.hud(s).lock).toBeNull()
  })

  it('PLATE-5 INV-3 a plate sheared beside a wall stops at the wall: it never lies inside a solid or beyond one', () => {
    const L = getLevel('test-corridor')
    let checked = 0
    // against every wall of the level, from both sides, a fighter standing at the wall loses a plate toward it
    for (const sol of L.solids) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const s = atDummy(), d = dummyOf(s)
      const cx = (sol.x0 + sol.x1) / 2, cz = (sol.z0 + sol.z1) / 2
      d.pos = { x: cx - dx * ((sol.x1 - sol.x0) / 2 + 0.5), z: cz - dz * ((sol.z1 - sol.z0) / 2 + 0.5) }
      s.player.pos = { x: d.pos.x - dx * 1.2, z: d.pos.z - dz * 1.2 }
      if (L.solids.some((o) => penetration(o, d.pos.x, d.pos.z, 0.3) > 0 || penetration(o, s.player.pos.x, s.player.pos.z, 0.3) > 0)) continue
      if (d.pos.x < L.bounds.x0 + 0.5 || d.pos.x > L.bounds.x1 - 0.5 || d.pos.z < L.bounds.z0 + 0.5 || d.pos.z > L.bounds.z1 - 0.5) continue
      d.plates.leadArm!.integrity = 1; d.plates.offArm!.integrity = 1
      strike(s, s.player, d, 'batonL1', { zone: 'leadArm' }); strike(s, s.player, d, 'batonL1', { zone: 'offArm' })
      expect(s.drops).toHaveLength(2)
      for (const drop of s.drops) {
        for (const o of L.solids) expect(penetration(o, drop.x, drop.z, 0.29), `${drop.id} at ${drop.x.toFixed(2)},${drop.z.toFixed(2)} in ${o.id}`).toBeLessThanOrEqual(1e-6)
        expect(sightClear(L.solids, d.pos, { x: drop.x, z: drop.z }, 0), `${drop.id} lies beyond ${sol.id}`).toBe(true)
        expect(Math.hypot(drop.x - d.pos.x, drop.z - d.pos.z)).toBeLessThanOrEqual(T.plate.dropDist + 0.5) // a corner may push it a little further along the wall
      }
      checked++
    }
    expect(checked).toBeGreaterThan(40)
  })

  it('PLATE-6 a rest makes worn plates whole, leaves a lost plate lying where it fell, and clears what enemies dropped', () => {
    const s = game()
    s.player.pos = { x: 4.5, z: 6 }
    bare(s.player, 'head'); s.player.plates.torso!.integrity = 5
    s.drops.push({ id: 'd', plate: 'lineHelm', zone: 'head', from: 'player', x: 0, z: 30, yaw: 0, lives: 1 })
    s.drops.push({ id: 'e', plate: 'lineHelm', zone: 'head', from: 'warden-1', x: 0, z: 31, yaw: 0, lives: 0 })
    press(s, { interact: true })
    expect(s.player.plates.head).toBeNull()
    expect(ZONES.filter((z) => z !== 'head').every((z) => s.player.plates[z]!.integrity === s.player.plates[z]!.max)).toBe(true)
    expect(s.drops.map((d) => d.id)).toEqual(['d'])
  })

  it('LOAD-3 equip load is worn weight over capacity, and losing plates makes the roll lighter', () => {
    const s = atDummy(), p = s.player
    const worn = ZONES.reduce((w, z) => w + plateDef(p.plates[z]!.id).weight, 0) + p.weapons.reduce((w, id) => w + weaponDef(id).weight, 0) + shieldDef('dutyShield')!.weight
    expect(equipLoad(T, s)).toBeCloseTo(worn / T.player.capacity, 9)
    expect(query.hud(s).loadTier).toBe('standard')
    bare(p, 'head', 'torso', 'leadArm', 'offArm', 'legs')
    expect(query.hud(s).loadTier).toBe('light')
    tapDodge(s, { moveX: 1 })
    expect(s.player.actDist).toBe(T.load.rollDist[0])
  })
})

describe('damage types and hit resolution', () => {
  it('DT-1 DT-2 DT-3 HIT-3 HIT-4 a plate splits each type by its Absorption: blunt breaks it, slash barely marks it, pierce slips past', () => {
    const s = atDummy(), d = dummyOf(s), p = s.player
    const pl = plateDef('lineCuirass')
    const blunt = weaponDef('baton').damage.blunt! * moveDef('batonL1').mult
    const b = strike(s, p, d, 'batonL1', { zone: 'torso' }).hit!
    expect(b.raw).toEqual({ blunt })
    expect(b.plateDamage).toBeCloseTo(blunt * pl.absorb.blunt * T.dtype.bluntPlate - pl.hardness * (1 - T.dtype.bluntHardnessIgnore), 6)
    expect(b.flesh).toBeCloseTo(blunt * (1 - pl.absorb.blunt) * T.dtype.bluntFlesh, 6)
    p.weapon = 1
    const slash = weaponDef('blade').damage.slash!, pierce = weaponDef('blade').damage.pierce!
    const c = strike(s, p, d, 'bladeL1', { zone: 'torso' }).hit!
    const through = pierce * T.dtype.pierceBypass, rest = pierce - through
    expect(c.plateDamage).toBeCloseTo(slash * pl.absorb.slash * T.dtype.slashPlate + rest * pl.absorb.pierce * T.dtype.piercePlate - pl.hardness, 6)
    expect(c.flesh).toBeCloseTo(slash * (1 - pl.absorb.slash) * T.dtype.slashFlesh + (through + rest * (1 - pl.absorb.pierce)) * T.dtype.pierceFlesh, 6)
    expect(b.plateDamage).toBeGreaterThan(c.plateDamage * 5) // the baton is the plate breaker
  })

  it('HIT-5 EXP-1 an Exposed zone takes everything, and a bare head half as much again', () => {
    const s = atDummy(), d = dummyOf(s), p = s.player
    bare(d, 'torso', 'head')
    p.weapon = 1
    const slash = weaponDef('blade').damage.slash!, pierce = weaponDef('blade').damage.pierce!
    const body = strike(s, p, d, 'bladeL1', { zone: 'torso' }).hit!
    expect(body.plateDamage).toBe(0)
    expect(body.flesh).toBeCloseTo(slash * T.dtype.slashFlesh + pierce * T.dtype.pierceFlesh, 6)
    const head = strike(s, p, d, 'bladeL1', { zone: 'head' }).hit!
    expect(head.flesh).toBeCloseTo(body.flesh * T.exposed.headCrit, 6)
    p.weapon = 0
    expect(strike(s, p, d, 'batonL1', { zone: 'torso' }).hit!.flesh).toBeLessThan(body.flesh) // the blade is for what is bare
  })

  it('HIT-1 HIT-9 a swing that connects emits exactly one hit event carrying the whole sum; an invulnerable defender is not touched', () => {
    const s = atDummy()
    const all = [...press(s, { light: true }), ...until(s, {}, () => s.player.act === 'free').events]
    const hits = hitsOf(all)
    expect(hits).toHaveLength(1)
    expect(hits[0]).toMatchObject({ from: 'player', to: 'dummy-1', move: 'batonL1', blocked: false, crit: false, killed: false, plateBefore: 'intact' })
    for (const k of ['plateDamage', 'flesh', 'poise', 'stance', 'guardStamina'] as const) expect(Number.isFinite(hits[0][k])).toBe(true)
    expect(s.stats).toMatchObject({ swings: 1, hits: 1 })
    // invulnerability comes first
    const w = wardenOf(s)
    s.player.invuln = true
    const dodge = strike(s, w, s.player, 'wSwing1')
    expect(dodge.hit).toBeUndefined()
    expect(dodge.events).toContainEqual({ type: 'dodged', who: 'player', from: w.id })
  })

  it('HIT-2 the zone is the locked zone, else the move arc: overhead Head, thrust Torso, sweep Legs, horizontal the weapon-side arm', () => {
    const s = atDummy(), d = dummyOf(s), p = s.player
    expect(strike(s, p, d, 'batonL3').hit!.zone).toBe('head')
    expect(strike(s, p, d, 'batonC').hit!.zone).toBe('torso')
    expect(naturalZone(T, p, d, { ...moveDef('batonL1'), arc: 'sweep' })).toBe('legs')
    expect(strike(s, p, d, 'batonL1').hit!.zone).toBe('offArm') // face to face, the attacker's right is the defender's off side
    p.pos = { x: 0, z: 31.4 }; p.yaw = Math.PI
    expect(strike(s, p, d, 'batonL1').hit!.zone).toBe('leadArm') // from behind it is the lead arm
    expect(strike(s, p, d, 'batonL3', { zone: 'legs' }).hit!.zone).toBe('legs')
  })

  it('HIT-8 a pierce that catches an attack in its wind-up hits harder', () => {
    const s = atWarden(), w = wardenOf(s), p = s.player
    p.weapon = 1
    const calm = strike(s, p, w, 'bladeL1', { zone: 'torso' }).hit!
    startAttack(T, HZ, w, 'wOverhead', 'heavy', null, 0, null, [])
    const caught = strike(s, p, w, 'bladeL1', { zone: 'torso' }).hit!
    expect(caught.raw.pierce).toBeCloseTo(calm.raw.pierce! * T.dtype.pierceCounter, 6)
    expect(caught.raw.slash).toBe(calm.raw.slash)
  })
})

describe('exposed zones', () => {
  it('EXP-2 a bare torso shrinks the poise pool', () => {
    const s = game(), p = s.player
    const sum = (zs: ZoneId[]) => zs.reduce((v, z) => v + plateDef(p.plates[z]!.id).poise, 0)
    expect(poiseMax(T, p, T.poise.base)).toBe(T.poise.base + sum([...ZONES]))
    const rest = sum(ZONES.filter((z) => z !== 'torso'))
    bare(p, 'torso')
    expect(poiseMax(T, p, T.poise.base)).toBeCloseTo((T.poise.base + rest) * T.exposed.torsoPoise, 9)
  })

  it('EXP-3 a bare lead arm makes attacks dearer, and a hit there fumbles a charging heavy', () => {
    const s = atWarden(), p = s.player, w = wardenOf(s)
    const m = moveDef('batonL1')
    expect(attackCost(T, p, m)).toBe(m.stamina)
    bare(p, 'leadArm')
    expect(attackCost(T, p, m)).toBeCloseTo(m.stamina * T.exposed.leadArmCost, 9)
    startAttack(T, HZ, p, 'batonH', 'heavy', null, 0, null, [])
    p.atk!.charge = 4
    const { events } = strike(s, w, p, 'wSwing1', { zone: 'leadArm' })
    expect(events).toContainEqual({ type: 'stun', who: 'player', kind: 'fumble' })
    expect(p.atk).toBeNull()
    expect(p.stun!.ticks).toBe(ticksOf(T.exposed.fumbleSec, HZ))
  })

  it('EXP-4 a bare off arm weakens the guard and shortens the parry window', () => {
    const p = game().player
    const sh = shieldDef('dutyShield')!
    expect(guardStability(T, p)).toBe(sh.stability)
    expect(parryWindow(T, HZ, p)).toBe(ticksOf(sh.parryWindowSec, HZ))
    bare(p, 'offArm')
    expect(guardStability(T, p)).toBeCloseTo(sh.stability * T.exposed.offArmStability, 9)
    expect(parryWindow(T, HZ, p)).toBe(ticksOf(sh.parryWindowSec * T.exposed.offArmParry, HZ))
    expect(parryWindow(T, HZ, p)).toBeLessThan(ticksOf(sh.parryWindowSec, HZ))
  })

  it('EXP-5 bare legs shorten the roll invulnerability, slow the sprint and stumble when struck', () => {
    const iframes = (strip: boolean) => {
      const s = game(); s.player.pos = { x: 0, z: 24 }
      if (strip) bare(s.player, 'legs')
      tapDodge(s, { moveX: 1 })
      let n = s.player.invuln ? 1 : 0
      while (s.player.act === 'roll') { run(s, {}, 1); if (s.player.invuln) n++ }
      return n
    }
    const whole = iframes(false), stripped = iframes(true)
    expect(stripped).toBeLessThan(whole)
    expect(stripped).toBe(Math.round(T.load.rollIframeSec[1] * T.exposed.legsIframe * HZ))
    const s = game(); s.player.pos = { x: 0, z: 3 }
    bare(s.player, 'legs')
    run(s, { moveY: 1, dodge: true }, ticks(2))
    expect(Math.hypot(s.player.vel.x, s.player.vel.z)).toBeCloseTo(T.move.sprintSpeed * T.exposed.legsSpeed, 3)
    const d = atWarden(), w = wardenOf(d)
    bare(d.player, 'legs')
    const { events } = strike(d, w, d.player, 'wSwing1', { zone: 'legs' })
    expect(events).toContainEqual({ type: 'stun', who: 'player', kind: 'stumble' })
    expect(d.player.stun!.ticks).toBe(ticksOf(T.exposed.legsStumbleSec, HZ))
  })
})

describe('poise, stance and stuns', () => {
  it('HIT-6 POISE-1 POISE-2 POISE-3 poise damage empties the pool into a stagger; the pool refills at once, and after a quiet spell', () => {
    const s = atWarden(), p = s.player, w = wardenOf(s)
    const max = poiseMax(T, p, T.poise.base)
    expect(p.poise).toBe(max)
    const first = strike(s, w, p, 'wSwing1', { zone: 'torso' })
    expect(first.hit!.poise).toBe(moveDef('wSwing1').poise)
    expect(p.poise).toBe(max - moveDef('wSwing1').poise)
    expect(p.stun).toBeNull()
    w.dead = true; w.act = 'dead'; w.hp = 0 // leave the player in peace
    run(s, {}, ticksOf(T.poise.resetSec, HZ))
    expect(p.poise).toBe(max)
    p.poise = 5
    const second = strike(s, w, p, 'wSwing1', { zone: 'torso' })
    expect(second.events).toContainEqual({ type: 'stun', who: 'player', kind: 'stagger' })
    expect(p.stun!.ticks).toBe(ticksOf(T.poise.staggerSec, HZ))
    expect(p.poise).toBe(max)
  })

  it('POISE-4 hyper-armour divides poise damage while the strike is active', () => {
    const s = atWarden(), p = s.player, w = wardenOf(s)
    const plain = strike(s, p, w, 'batonH', { zone: 'torso', kind: 'heavy' }).hit!.poise
    startAttack(T, HZ, w, 'wOverhead', 'heavy', null, 0, null, [])
    w.atk!.tick = w.atk!.windup + 1
    const armoured = strike(s, p, w, 'batonH', { zone: 'torso', kind: 'heavy' }).hit!.poise
    expect(moveDef('wOverhead').hyper).toBe(2)
    expect(armoured).toBeCloseTo(plain / 2, 9)
  })

  it('STANCE-1 STANCE-2 STANCE-3 stance damage floors the Warden, counts for more on a bare zone, and the meter refills when left alone', () => {
    const s = atWarden(), p = s.player, w = wardenOf(s)
    expect(p.stanceMax).toBe(0)
    expect(w.stanceMax).toBe(enemyDef('warden').stance)
    const dmg = moveDef('batonH').stance
    expect(strike(s, p, w, 'batonH', { zone: 'torso', kind: 'heavy' }).hit!.stance).toBe(dmg)
    expect(w.stance).toBe(w.stanceMax - dmg)
    bare(w, 'legs')
    expect(strike(s, p, w, 'batonH', { zone: 'legs', kind: 'heavy' }).hit!.stance).toBeCloseTo(dmg * T.stance.exposedMult, 9)
    w.stance = 5; w.poise = 1000
    const { events } = strike(s, p, w, 'batonH', { zone: 'torso', kind: 'heavy' })
    expect(events).toContainEqual({ type: 'stun', who: w.id, kind: 'floored' })
    expect(w.stun).toEqual({ kind: 'floored', ticks: ticksOf(T.stance.flooredSec, HZ) })
    expect(w.stance).toBe(w.stanceMax)
    // refill: a far-off Warden with a dented meter
    const q = game(), far = wardenOf(q)
    far.stance = 20; far.stanceWait = 3
    run(q, {}, 3)
    expect(far.stance).toBe(far.stanceMax)
  })

  it('STUN-1 STUN-2 a stun ends the attack and nothing can be done until it is over; a shorter stun never replaces a longer', () => {
    const s = game(); s.player.pos = { x: 0, z: 22 }
    const p = s.player
    press(s, { light: true })
    expect(p.act).toBe('attack')
    const ev: GameEvent[] = []
    stun(HZ, p, 'stagger', T.poise.staggerSec, ev)
    expect(p.atk).toBeNull(); expect(p.act).toBe('stun'); expect(p.guarding).toBe(false)
    stun(HZ, p, 'stumble', 0.1, ev)
    expect(p.stun!.kind).toBe('stagger')
    const at = { ...p.pos }
    const during = run(s, { moveY: 1, light: true, guard: true, item: true }, ticksOf(T.poise.staggerSec, HZ) - 2)
    expect(p.pos).toEqual(at)
    expect(types(during)).not.toContain('swing')
    expect(p.guarding).toBe(false)
    run(s, {}, 3)
    expect(p.stun).toBeNull(); expect(p.act).toBe('free')
  })
})

describe('attacks', () => {
  it('ATK-1 ATK-7 a light attack winds up, strikes once in its active window and recovers', () => {
    const s = atDummy(), p = s.player
    const m = moveDef('batonL1')
    const wind = ticksOf(m.windupSec, HZ), act = ticksOf(m.activeSec, HZ), rec = ticksOf(m.recoverSec, HZ)
    const first = run(s, { light: true }, 1)
    expect(first).toContainEqual({ type: 'swing', who: 'player', move: 'batonL1', kind: 'light' })
    expect(p.atk).toMatchObject({ windup: wind, active: act, recover: rec })
    const hit = until(s, {}, (ev) => hitsOf(ev).length > 0)
    expect(hit.n).toBe(wind - 1) // the first active tick
    const end = until(s, {}, () => p.act === 'free')
    expect(hit.n + 1 + end.n + 1).toBe(wind + act + rec - 1)
    expect(hitsOf(end.events)).toEqual([]) // once per swing
    // out of reach or behind the arc, nothing is struck
    const far = atDummy(); far.player.pos.z = 26
    expect(hitsOf([...press(far, { light: true }), ...until(far, {}, () => far.player.act === 'free').events])).toEqual([])
    const back = atDummy(); back.player.yaw = Math.PI
    expect(hitsOf([...press(back, { light: true }), ...until(back, {}, () => back.player.act === 'free').events])).toEqual([])
  })

  it('ATK-2 an attack needs stamina above zero and may take it below', () => {
    const s = game(); s.player.pos = { x: 0, z: 22 }
    s.player.stamina = 5
    expect(types(press(s, { light: true }))).toContain('swing')
    expect(s.player.stamina).toBe(5 - moveDef('batonL1').stamina)
    until(s, {}, () => s.player.act === 'free')
    s.player.stamina = 0; s.player.staminaWait = 1000
    expect(press(s, { light: true })).toContainEqual({ type: 'refused', what: 'attack', reason: 'stamina' })
    expect(s.player.act).toBe('free')
  })

  it('ATK-3 ATK-4 a light pressed during the recovery is kept, cuts the recovery short and walks the chain, which starts over once the recovery has ended', () => {
    const s = game(); s.player.pos = { x: 0, z: 22 }
    const p = s.player
    const moves: string[] = []
    const note = (ev: GameEvent[]) => { for (const e of ev) if (e.type === 'swing') moves.push(e.move) }
    note(press(s, { light: true }))
    let cut = 0
    for (let i = 0; i < 3; i++) {
      until(s, {}, () => !!p.atk && p.atk.tick === p.atk.windup + p.atk.active) // recovery begins
      const full = p.atk!.recover
      note(run(s, { light: true }, 2))
      const next = until(s, {}, (ev) => types(ev).includes('swing'))
      note(next.events)
      if (next.n + 2 < full) cut++
    }
    expect(moves).toEqual(['batonL1', 'batonL2', 'batonL3', 'batonL1'])
    expect(cut).toBe(3)
    until(s, {}, () => p.act === 'free')
    p.stamina = 100
    run(s, { light: true }, 2); run(s, {}, 1)
    until(s, {}, () => !!p.atk && p.atk.tick === p.atk.windup + p.atk.active)
    until(s, {}, () => p.act === 'free') // let it end
    const again: string[] = []
    for (const e of press(s, { light: true })) if (e.type === 'swing') again.push(e.move)
    expect(again).toEqual(['batonL1'])
  })

  it('ATK-5 aiming with a zone lock lengthens the wind-up', () => {
    const s = atDummy()
    press(s, { lock: true })
    press(s, { zoneY: 1 })
    expect(s.player.lock!.zone).toBe('head')
    press(s, { light: true })
    const m = moveDef('batonL1')
    expect(s.player.atk!.windup).toBe(ticksOf(m.windupSec * T.attack.zoneAimSlow, HZ))
    expect(s.player.atk!.windup).toBeGreaterThan(ticksOf(m.windupSec, HZ))
    const hit = hitsOf(until(s, {}, () => s.player.act === 'free').events)[0]
    expect(hit.zone).toBe('head')
  })

  it('ATK-6 a held heavy charges up to the cap and hits harder; a tapped one does not', () => {
    const base = weaponDef('baton').damage.blunt! * moveDef('batonH').mult
    const tap = atDummy()
    const tapped = hitsOf([...press(tap, { heavy: true }), ...until(tap, {}, () => tap.player.act === 'free').events])[0]
    expect(tapped.raw.blunt).toBeCloseTo(base, 6)
    const hold = atDummy()
    const held = hitsOf(until(hold, { heavy: true }, (ev) => hitsOf(ev).length > 0).events)[0]
    expect(hold.player.atk!.charge).toBe(ticksOf(T.attack.chargeSec, HZ))
    expect(held.raw.blunt).toBeCloseTo(base * T.attack.chargeMult, 6)
    expect(held.poise).toBeCloseTo(moveDef('batonH').poise * T.attack.chargeMult, 6)
  })

  it('SWAP-1 the swap button changes to the next weapon when free, and not mid-swing', () => {
    const s = game(); s.player.pos = { x: 0, z: 22 }
    expect(query.hud(s).weapon).toBe('Duty baton')
    expect(press(s, { swap: true })).toContainEqual({ type: 'swap', weapon: 'blade' })
    expect(query.hud(s).weapon).toBe("Proctor's blade")
    press(s, { light: true })
    expect(s.player.atk!.move).toBe('bladeL1')
    expect(types(press(s, { swap: true }))).not.toContain('swap')
    until(s, {}, () => s.player.act === 'free')
    expect(press(s, { swap: true })).toContainEqual({ type: 'swap', weapon: 'maul' })
    press(s, { swap: true })
    expect(s.player.weapon).toBe(0)
  })

  it('GUARD-6 a two-handed weapon guards with its own haft: less stability and a shorter parry than the shield', () => {
    const s = game()
    const shield = guardStability(T, s.player), win = parryWindow(T, HZ, s.player)
    s.player.weapon = s.player.weapons.indexOf('maul')
    expect(guardOf(s.player)!.name).toBe('Maul haft')
    expect(guardStability(T, s.player)).toBe(38)
    expect(guardStability(T, s.player)).toBeLessThan(shield)
    expect(parryWindow(T, HZ, s.player)).toBeLessThan(win)
    press(s, { light: true })
    expect(s.player.atk!.move).toBe('maulL1')
  })
})

describe('guard, parry and criticals', () => {
  it('GUARD-1 guard is held, slows the walk and the stamina recovery', () => {
    const s = game(); s.player.pos = { x: 0, z: 3 }
    run(s, { guard: true, moveY: 1 }, ticks(1.5))
    expect(s.player.guarding).toBe(true)
    expect(query.hud(s).guarding).toBe(true)
    expect(Math.hypot(s.player.vel.x, s.player.vel.z)).toBeCloseTo(T.guard.moveSpeed, 3)
    const regen = (guard: boolean) => { const q = game(); q.player.stamina = 10; run(q, { guard }, ticks(1)); return q.player.stamina - 10 }
    expect(regen(true)).toBeCloseTo(regen(false) * T.guard.regenScale, 3)
    run(s, {}, 1)
    expect(s.player.guarding).toBe(false)
  })

  it('GUARD-2 GUARD-3 a block from the front spares the plates and costs stamina by Guard Stability; from behind there is no block', () => {
    const s = atWarden(), p = s.player, w = wardenOf(s)
    const sh = shieldDef('dutyShield')!, m = moveDef('wSwing1')
    const raw = weaponDef('wardenBaton').damage.blunt! * m.mult
    p.guarding = true
    const { hit } = strike(s, w, p, 'wSwing1')
    expect(hit).toMatchObject({ blocked: true, plateDamage: 0 })
    expect(hit!.flesh).toBeCloseTo(raw * (1 - sh.absorb.blunt), 6)
    expect(hit!.guardStamina).toBeCloseTo(m.guardStamina * (1 - sh.stability / 100), 6)
    expect(p.stamina).toBeCloseTo(T.stamina.max - hit!.guardStamina, 6)
    expect(ZONES.every((z) => p.plates[z]!.integrity === p.plates[z]!.max)).toBe(true)
    p.yaw = Math.PI; p.guarding = true
    const behind = strike(s, w, p, 'wSwing1').hit!
    expect(behind.blocked).toBe(false)
    expect(behind.plateDamage).toBeGreaterThan(0)
  })

  it('GUARD-4 a block that empties stamina breaks the guard and leaves the fighter open', () => {
    const s = atWarden(), p = s.player, w = wardenOf(s)
    p.guarding = true; p.stamina = 4
    const { events } = strike(s, w, p, 'wOverhead', { kind: 'heavy' })
    expect(events).toContainEqual({ type: 'guardBreak', who: 'player' })
    expect(p.stamina).toBe(0)
    expect(p.stun).toEqual({ kind: 'guardBreak', ticks: ticksOf(T.guard.breakSec, HZ) })
    expect(p.guarding).toBe(false)
  })

  it('GUARD-5 a heavy right after a block is the guard counter; later it is the plain heavy', () => {
    const s = game(); s.player.pos = { x: 0, z: 22 }
    s.player.blockTick = s.tick
    expect(press(s, { heavy: true })).toContainEqual({ type: 'swing', who: 'player', move: 'batonC', kind: 'counter' })
    const late = game(); late.player.pos = { x: 0, z: 22 }
    late.player.blockTick = 0
    run(late, {}, ticksOf(T.guard.counterWindowSec, HZ) + 2)
    expect(press(late, { heavy: true })).toContainEqual({ type: 'swing', who: 'player', move: 'batonH', kind: 'heavy' })
  })

  it('PARRY-1 PARRY-2 a parry costs stamina, opens a short window, then leaves the fighter open; with no stamina it is refused', () => {
    const s = game(); s.player.pos = { x: 0, z: 22 }
    const p = s.player
    run(s, { parry: true }, 1)
    expect(p.act).toBe('parry')
    expect(p.stamina).toBe(T.stamina.max - T.parry.cost)
    const total = Math.round(T.parry.startSec * HZ) + parryWindow(T, HZ, p) + ticksOf(T.parry.recoverSec, HZ)
    expect(p.actTicks).toBe(total)
    const rest = until(s, {}, () => p.act === 'free')
    expect(rest.n + 2).toBe(total)
    expect(rest.events).toContainEqual({ type: 'parryMiss', who: 'player' })
    p.stamina = 0; p.staminaWait = 1000
    expect(press(s, { parry: true })).toContainEqual({ type: 'refused', what: 'parry', reason: 'stamina' })
  })

  it('PARRY-3 a strike that lands inside the window does nothing and stuns the attacker; early or late it lands', () => {
    const open = Math.round(T.parry.startSec * HZ)
    const tryAt = (actTick: number) => {
      const s = atWarden(), p = s.player, w = wardenOf(s)
      p.act = 'parry'; p.actTick = actTick; p.actTicks = 60
      const r = strike(s, w, p, 'wSwing1')
      return { ...r, p, w }
    }
    const good = tryAt(open + 1)
    expect(good.hit).toBeUndefined()
    expect(good.events).toContainEqual({ type: 'parry', who: 'player', from: good.w.id })
    expect(good.w.stun).toEqual({ kind: 'parried', ticks: ticksOf(T.parry.stunSec, HZ) })
    expect(good.p.hp).toBe(T.player.hpMax)
    expect(good.p.act).toBe('free')
    expect(tryAt(open - 1).hit).toBeDefined()
    expect(tryAt(open + parryWindow(T, HZ, good.p)).hit).toBeDefined()
  })

  it('CRIT-1 CRIT-2 CRIT-3 CRIT-4 a light on an open foe is a critical: free, unmissable, aimed at the torso, three times as hard on plate, and the attacker is safe', () => {
    const s = atWarden(), p = s.player, w = wardenOf(s)
    w.stun = { kind: 'parried', ticks: ticksOf(T.parry.stunSec, HZ) }; w.act = 'stun'
    const first = run(s, { light: true }, 1)
    expect(first).toContainEqual({ type: 'swing', who: 'player', move: 'batonCrit', kind: 'crit' })
    expect(p.stamina).toBe(T.stamina.max)
    expect(p.invuln).toBe(true)
    const hit = hitsOf(until(s, {}, (ev) => hitsOf(ev).length > 0).events)[0]
    const raw = weaponDef('baton').damage.blunt! * weaponDef('baton').crit * T.crit.mult
    expect(hit).toMatchObject({ crit: true, zone: 'torso', blocked: false })
    expect(hit.raw.blunt).toBeCloseTo(raw, 6)
    const pl = plateDef('lineCuirass')
    const plain = raw * pl.absorb.blunt * T.dtype.bluntPlate - pl.hardness * (1 - T.dtype.bluntHardnessIgnore)
    expect(hit.plateDamage).toBeCloseTo(Math.min(pl.integrity, plain * T.plate.critIntegrity), 6)
    expect(s.stats.crits).toBe(1)
    until(s, {}, () => p.act !== 'attack')
    expect(p.invuln).toBe(false)
    // a foe who is not open, face to face, gets a plain light
    const q = atDummy()
    expect(press(q, { light: true })).toContainEqual({ type: 'swing', who: 'player', move: 'batonL1', kind: 'light' })
  })

  it('CRIT-1 a Warden with its back turned can be backstabbed; the dummy cannot', () => {
    const s = atWarden(), w = wardenOf(s)
    w.yaw = 0 // looking away from the player
    const ev = run(s, { light: true }, 1)
    expect(ev).toContainEqual({ type: 'swing', who: 'player', move: 'batonCrit', kind: 'crit' })
    expect(w.stun!.kind).toBe('held')
    const q = atDummy(); q.player.pos = { x: 0, z: 31.4 }; q.player.yaw = Math.PI
    expect(run(q, { light: true }, 1)).toContainEqual({ type: 'swing', who: 'player', move: 'batonL1', kind: 'light' })
  })
})

describe('stims and death', () => {
  it('STIM-1 STIM-2 STIM-3 a stim heals part-way through its use, at guard speed; none left or full health is refused', () => {
    const s = game(); s.player.pos = { x: 0, z: 3 }
    const p = s.player
    expect(query.hud(s)).toMatchObject({ stims: T.stim.count, stimsMax: T.stim.count })
    expect(press(s, { item: true })).toContainEqual({ type: 'refused', what: 'item', reason: 'full' })
    p.hp = 30
    run(s, { item: true, moveY: 1 }, 1)
    expect(p.act).toBe('item')
    const healed = until(s, { moveY: 1 }, (ev) => types(ev).includes('stim'))
    expect(healed.n + 2).toBe(Math.round(T.stim.healAtSec * HZ))
    expect(p.hp).toBe(30 + T.stim.heal)
    expect(p.stims).toBe(T.stim.count - 1)
    expect(Math.hypot(p.vel.x, p.vel.z)).toBeLessThanOrEqual(T.guard.moveSpeed + 1e-6)
    until(s, {}, () => p.act === 'free')
    expect(s.tick).toBe(ticksOf(T.stim.useSec, HZ) + 3)
    p.stims = 0
    expect(press(s, { item: true })).toContainEqual({ type: 'refused', what: 'item', reason: 'empty' })
    // a rest refills them
    const r = game(); r.player.pos = { x: 4.5, z: 6 }; r.player.stims = 0
    press(r, { interact: true })
    expect(r.player.stims).toBe(T.stim.count)
  })

  it('DEATH-1 DEATH-2 DEATH-3 at 0 health the player goes down, then stands at the last rest with worn plates, stims and enemies put back', () => {
    const s = game()
    s.player.pos = { x: 4.5, z: 6 }
    press(s, { interact: true })
    until(s, {}, () => s.player.act === 'free')
    const p = s.player, w = wardenOf(s)
    p.pos = { x: 0, z: 44.4 }
    press(s, { lock: true })
    expect(p.lock!.id).toBe(w.id)
    bare(p, 'head'); p.stims = 1
    wardenOf(s).hp = 50
    p.hp = 0
    const ev = run(s, { moveY: 1, light: true }, 1)
    expect(types(ev)).toEqual(expect.arrayContaining(['death', 'unlock']))
    expect(p.dead).toBe(true); expect(p.lock).toBeNull()
    expect(query.hud(s).dead).toBe(true)
    const at = { ...p.pos }
    const down = run(s, { moveY: 1, light: true, dodge: true }, ticksOf(T.death.fadeSec, HZ) - 1)
    expect(p.pos).toEqual(at)
    expect(types(down)).not.toContain('swing')
    expect(types(run(s, {}, 1))).toContain('respawn')
    expect(p.dead).toBe(false)
    expect(p.pos).toEqual({ x: s.respawn.x, z: s.respawn.z })
    expect(s.respawn.muster).toBe('b03-duty-station')
    expect(p.hp).toBe(T.player.hpMax); expect(p.stims).toBe(T.stim.count); expect(p.plates.head).toBeNull(); expect(p.plates.torso!.integrity).toBe(p.plates.torso!.max)
    expect(wardenOf(s).hp).toBe(enemyDef('warden').hp)
    expect(wardenOf(s).ai.mode).toBe('post')
    expect(s.stats.deaths).toBe(1)
    // with no rest yet, the level start
    const fresh = game(); fresh.player.pos = { x: 0, z: 10 }; fresh.player.hp = 0
    run(fresh, {}, ticksOf(T.death.fadeSec, HZ) + 1)
    expect(fresh.player.pos).toEqual({ x: 0, z: 2 })
  })

  it('HIT-7 DEATH-4 LOCK-7 a Warden at 0 health is felled: the lock drops, it cannot be locked or struck, and it blocks nobody', () => {
    const s = atWarden(), p = s.player, w = wardenOf(s)
    press(s, { lock: true })
    expect(p.lock!.id).toBe(w.id)
    w.hp = 3; w.poise = 1
    const killing = strike(s, p, w, 'batonH', { zone: 'head', kind: 'heavy' })
    expect(killing.hit!.killed).toBe(true)
    expect(types(killing.events)).not.toContain('stun') // nothing staggers the dead
    const ev = run(s, {}, 1)
    expect(ev).toContainEqual({ type: 'felled', who: w.id })
    expect(ev).toContainEqual({ type: 'unlock', reason: 'dead' })
    expect(w.dead).toBe(true); expect(s.stats.felled).toBe(1)
    expect(types(press(s, { lock: true }))).toEqual(['lockNone'])
    expect(hitsOf([...press(s, { light: true }), ...until(s, {}, () => p.act === 'free').events])).toEqual([])
    run(s, { moveY: 1 }, ticks(1.5))
    expect(p.pos.z).toBeGreaterThan(w.pos.z) // walked over where it lies
    // it stands again at the next rest
    p.pos = { x: 4.5, z: 6 }
    press(s, { interact: true })
    expect(wardenOf(s).dead).toBe(false)
  })
})

describe('the dummy and the Warden', () => {
  it('DUMMY-1 the dummy takes hits like any fighter but never acts, staggers or dies', () => {
    const s = atDummy(), d = dummyOf(s)
    d.hp = 1
    const { hit, events } = strike(s, s.player, d, 'batonH', { zone: 'head', kind: 'heavy' })
    expect(hit!.plateDamage).toBeGreaterThan(0)
    expect(types(events)).not.toContain('stun')
    const ev = run(s, {}, ticks(2))
    expect(types(ev)).not.toContain('felled'); expect(types(ev)).not.toContain('swing')
    expect(d.dead).toBe(false); expect(d.hp).toBe(d.hpMax)
    expect(d.pos).toEqual({ x: 0, z: 30 })
  })

  it('DUMMY-2 left alone, a damaged dummy is re-plated', () => {
    const s = atDummy(), d = dummyOf(s)
    press(s, { light: true })
    until(s, {}, () => s.player.act === 'free')
    expect(d.plates.offArm!.integrity).toBeLessThan(d.plates.offArm!.max)
    d.plates.head = null
    const ev = run(s, {}, ticksOf(T.dummy.resetSec, HZ))
    expect(ev).toContainEqual({ type: 'dummyReset', who: d.id })
    expect(ZONES.every((z) => d.plates[z]!.integrity === d.plates[z]!.max)).toBe(true)
  })

  it('AI-1 AI-2 the Warden stays at its post until the player comes close and in sight, and walks home past its leash or when the player dies', () => {
    const ai = enemyDef('warden').ai!
    const s = game(), w = wardenOf(s)
    s.player.pos = { x: 0, z: 34.5 } // in the hall, beyond its range
    expect(types(run(s, {}, ticks(1)))).not.toContain('aggro')
    expect(w.ai.mode).toBe('post'); expect(w.pos).toEqual({ x: 0, z: 46 })
    s.player.pos = { x: 0, z: 46 - ai.aggroRange + 0.5 }
    expect(run(s, {}, 1)).toContainEqual({ type: 'aggro', who: w.id })
    run(s, {}, ticks(1))
    expect(w.pos.z).toBeLessThan(46) // it comes
    s.player.pos = { x: 2, z: 46 - ai.leashRange - 0.5 }
    run(s, {}, 1)
    expect(w.ai.mode).toBe('return')
    run(s, {}, ticks(8))
    expect(w.ai.mode).toBe('post')
    expect(Math.hypot(w.pos.x, w.pos.z - 46)).toBeLessThan(0.2)
    const d = atWarden()
    run(d, {}, 2)
    expect(wardenOf(d).ai.mode).toBe('fight')
    d.player.hp = 0
    run(d, {}, 2)
    expect(wardenOf(d).ai.mode).not.toBe('fight')
  })

  it('AI-3 AI-4 AI-5 in a long fight the Warden closes, circles, chains its two swings, brings the overhead down and lunges from range', () => {
    const count: Record<string, number> = {}
    let chained = 0, second = 0, near = 0
    for (let seed = 1; seed <= 6; seed++) {
      const s = game({ seed, tuning: { player: { hpMax: 1e6 } } })
      s.player.pos = { x: 0, z: 38.2 }
      const w = wardenOf(s)
      let last: { move: string; tick: number } | null = null
      for (let i = 0; i < ticks(30); i++) {
        for (const e of run(s, {}, 1)) {
          if (e.type !== 'swing' || e.who !== w.id) continue
          count[e.move] = (count[e.move] ?? 0) + 1
          if (e.move === 'wSwing2') { second++; if (last && last.move === 'wSwing1' && s.tick - last.tick <= ticks(1.2)) chained++ }
          last = { move: e.move, tick: s.tick }
        }
      }
      if (Math.hypot(w.pos.x - s.player.pos.x, w.pos.z - s.player.pos.z) < 3) near++
    }
    expect(count.wSwing1).toBeGreaterThan(20)
    expect(count.wOverhead).toBeGreaterThan(5)
    expect(count.wLunge).toBeGreaterThan(0)
    expect(second).toBeGreaterThan(8)
    expect(chained).toBe(second) // the second swing only ever follows the first
    expect(near).toBe(6)
  })

  it('AI-6 seeing a swing start, the Warden often raises its shield', () => {
    let raised = 0
    for (let seed = 1; seed <= 20; seed++) {
      const s = atWarden({ seed }), w = wardenOf(s)
      s.player.pos.z = 41.5 // out of its reach
      w.ai.mode = 'fight'; w.ai.think = 10000; w.guarding = false
      run(s, { light: true }, 2)
      if (w.guarding) raised++
    }
    expect(raised).toBeGreaterThanOrEqual(8)
    expect(raised).toBeLessThan(20)
  })

  it('AI-7 a stim started inside lunge range usually draws a lunge', () => {
    let lunges = 0
    for (let seed = 1; seed <= 20; seed++) {
      const s = atWarden({ seed }), w = wardenOf(s)
      s.player.pos.z = 41.2; s.player.hp = 40
      w.ai.mode = 'fight'; w.ai.think = 10000
      if (run(s, { item: true }, 2).some((e) => e.type === 'swing' && e.who === w.id && e.move === 'wLunge')) lunges++
    }
    expect(lunges).toBeGreaterThanOrEqual(12)
    expect(lunges).toBeLessThan(20)
  })

  it('STA-5 a Warden with no stamina does not swing and drops its guard', () => {
    const s = atWarden(), w = wardenOf(s)
    w.stamina = 0; w.staminaWait = 100000; w.guarding = true; w.ai.mode = 'fight'
    const ev = run(s, {}, ticks(3))
    expect(ev.some((e) => e.type === 'swing' && e.who === w.id)).toBe(false)
    expect(w.guarding).toBe(false)
  })
})

describe('invariants and the duel pilot', () => {
  it('INV-5 INV-6 the invariant check catches a plate out of range and a record that disagrees with the act', () => {
    const s = game()
    expect(checkInvariants(null, s)).toEqual([])
    s.player.plates.head!.integrity = -1
    expect(checkInvariants(null, s).join(' ')).toContain('INV-5')
    const q = game()
    q.targets[1].stun = { kind: 'stagger', ticks: 5 }
    expect(checkInvariants(null, q).join(' ')).toContain('INV-6')
    const r = game()
    r.player.dead = true
    expect(checkInvariants(null, r).join(' ')).toContain('INV-6')
  })

  it('SIM-3 the pilot fights the Warden like a person: it is hit, blocks, parries, shears plate, and wins most duels', () => {
    const tot = { felled: 0, hitsTaken: 0, blocks: 0, parries: 0, sheared: 0, crits: 0, stims: 0, deaths: 0 }
    const bad: string[] = []
    for (let seed = 1; seed <= 10; seed++) {
      const s = game({ seed })
      const pilot = createPilot(seed)
      while (!pilot.done && s.tick < (T.sim.courseSec + T.sim.duelSec) * HZ) {
        const prev = s.tick % 7 === 0 ? structuredClone(s) : null
        stepInPlace(s, pilotInput(pilot, s))
        if (prev) bad.push(...checkInvariants(prev, s))
      }
      for (const k of Object.keys(tot) as (keyof typeof tot)[]) tot[k] += s.stats[k]
    }
    expect(bad).toEqual([])
    expect(tot.felled).toBeGreaterThanOrEqual(7)
    expect(tot.hitsTaken).toBeGreaterThan(5)
    expect(tot.blocks + tot.parries).toBeGreaterThan(3)
    expect(tot.sheared).toBeGreaterThanOrEqual(7)
    expect(tot.crits).toBeGreaterThan(0)
  })
})
