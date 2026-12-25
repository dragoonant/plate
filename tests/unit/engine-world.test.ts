// Rules tests, named by spec id (docs/spec/10-rules.md): lock-on, zone lock, collision, Muster Points, invariants, pilots.
import { describe, expect, it } from 'vitest'
import { step, stepInPlace, query, resolveTuning, flickZone, stepZone, checkInvariants, createPilot, pilotInput } from '../../src/engine/index.ts'
import type { GameState, ZoneId } from '../../src/engine/index.ts'
import { HZ, game, inHall, press, run, tapDodge, ticks, types } from './helpers.ts'

const T = resolveTuning({})
const speed = (s: GameState) => Math.hypot(s.player.vel.x, s.player.vel.z)

function course(seed: number, skill: 'person' | 'perfect' = 'person') {
  const s = game({ seed })
  const pilot = createPilot(seed, skill)
  const bad: string[] = []
  while (!pilot.done && !pilot.duel && s.tick < T.sim.courseSec * HZ) { // the course; the duel has its own test (SIM-3)
    const prev = structuredClone(s)
    stepInPlace(s, pilotInput(pilot, s))
    bad.push(...checkInvariants(prev, s))
  }
  return { s, pilot, bad }
}

describe('lock-on', () => {
  it('LOCK-1 lock picks the target in range, in the camera cone and in sight with the lowest score', () => {
    const s = inHall()
    expect(press(s, { lock: true })).toEqual([{ type: 'lock', id: 'dummy-1' }])
    expect(query.hud(s).lock).toMatchObject({ name: 'Drill dummy', dist: 6, zoneLabel: 'No zone' })
    // a second target, closer but well off the camera's line, loses; dead ahead and nearer, it wins
    const two = inHall()
    two.targets.push({ ...structuredClone(two.targets[0]), id: 'side', name: 'Side', pos: { x: -4, z: 27 }, yaw: 0 })
    press(two, { lock: true })
    expect(two.player.lock!.id).toBe('dummy-1')
    const near = inHall()
    near.targets.push({ ...structuredClone(near.targets[0]), id: 'near', name: 'Near', pos: { x: 0.2, z: 27 }, yaw: 0 })
    press(near, { lock: true })
    expect(near.player.lock!.id).toBe('near')
    const far = game(); far.player.pos = { x: 0, z: 30 - T.lock.range - 0.5 }
    expect(types(press(far, { lock: true }))).toEqual(['lockNone'])
  })

  it('LOCK-2 with nothing to lock, lockNone is emitted and nothing else changes', () => {
    const s = inHall()
    expect(press(s, { lock: true }, Math.PI)).toEqual([{ type: 'lockNone' }]) // camera looking away
    expect(s.player.lock).toBeNull()
    expect(s.player.pos).toEqual({ x: 0, z: 24 })
    expect(query.hud(s).lock).toBeNull()
    const edge = inHall()
    expect(types(press(edge, { lock: true }, ((T.lock.coneDeg + 2) * Math.PI) / 180))).toEqual(['lockNone'])
    expect(types(press(edge, { lock: true }, ((T.lock.coneDeg - 2) * Math.PI) / 180))).toEqual(['lock'])
  })

  it('LOCK-3 pressing lock again releases it', () => {
    const s = inHall(); press(s, { lock: true })
    expect(press(s, { lock: true })).toEqual([{ type: 'unlock', reason: 'manual' }])
    expect(s.player.lock).toBeNull()
  })

  it('LOCK-4 the lock breaks past lock.breakRange', () => {
    const s = inHall(); press(s, { lock: true })
    s.targets[0].pos = { x: 0, z: 24 + T.lock.breakRange - 0.2 }
    expect(run(s, {}, 2)).toEqual([])
    s.targets[0].pos = { x: 0, z: 24 + T.lock.breakRange + 0.2 }
    expect(run(s, {}, 1)).toEqual([{ type: 'unlock', reason: 'range' }])
  })

  it('LOCK-5 the lock survives lock.losGraceSec without sight, then breaks; a low crate does not block sight', () => {
    const s = inHall(); press(s, { lock: true })
    s.player.pos = { x: -3.7, z: 22.6 } // the west pillar stands between here and the dummy
    expect(run(s, {}, ticks(T.lock.losGraceSec))).toEqual([])
    expect(run(s, {}, 1)).toEqual([{ type: 'unlock', reason: 'sight' }])
    const back = inHall(); press(back, { lock: true })
    back.player.pos = { x: -3.7, z: 22.6 }
    run(back, {}, ticks(T.lock.losGraceSec) - 5)
    back.player.pos = { x: 0, z: 24 }
    run(back, {}, 2)
    expect(back.player.lock!.blind).toBe(0)
    back.player.pos = { x: -3.7, z: 22.6 }
    expect(run(back, {}, ticks(T.lock.losGraceSec))).toEqual([])
    // the 1.1 m crate in the corridor is lower than lock.eyeHeight
    const low = game(); low.player.pos = { x: -1.9, z: 9.5 }
    low.targets[0].pos = { x: -1.9, z: 13 }
    expect(types(press(low, { lock: true }))).toEqual(['lock'])
  })

  it('LOCK-6 a lock on a target that is gone is dropped, and resting ends a lock', () => {
    const s = inHall(); press(s, { lock: true })
    s.targets = []
    expect(types(run(s, {}, 1))).toEqual(['unlock'])
    const r = game(); r.player.pos = { x: 4.5, z: 6 }
    r.targets[0].pos = { x: 1, z: 6 }
    press(r, { lock: true }, -Math.PI / 2)
    expect(r.player.lock).not.toBeNull()
    expect(run(r, { interact: true, camYaw: -Math.PI / 2 }, 1)).toEqual([{ type: 'unlock', reason: 'rest' }, { type: 'rest', muster: 'b03-duty-station' }])
    expect(run(r, { lock: true, camYaw: -Math.PI / 2 }, 3)).toEqual([]) // no locking while resting
  })
})

describe('zone lock', () => {
  const flicks = (s: GameState, seq: [number, number][]): (ZoneId | null)[] => seq.map(([x, y]) => { press(s, { zoneX: x, zoneY: y }); return s.player.lock!.zone })

  it('ZONE-1 a new lock has no zone', () => {
    const s = inHall(); press(s, { lock: true })
    expect(s.player.lock!.zone).toBeNull()
    expect(query.hud(s).lock!.zones.map((z) => z.id)).toEqual(['head', 'torso', 'leadArm', 'offArm', 'legs'])
    expect(query.hud(s).lock!.zones.some((z) => z.selected)).toBe(false)
  })

  it('ZONE-2 a zone step walks the ring none, Head, Torso, Lead Arm, Off Arm, Legs, none in both directions', () => {
    const s = inHall(); press(s, { lock: true })
    const fwd: (ZoneId | null)[] = []
    for (let i = 0; i < 6; i++) { press(s, { zoneStep: 1 }); fwd.push(s.player.lock!.zone) }
    expect(fwd).toEqual(['head', 'torso', 'leadArm', 'offArm', 'legs', null])
    const back: (ZoneId | null)[] = []
    for (let i = 0; i < 6; i++) { press(s, { zoneStep: -1 }); back.push(s.player.lock!.zone) }
    expect(back).toEqual(['legs', 'offArm', 'leadArm', 'torso', 'head', null])
    expect(stepZone('legs', 1)).toBeNull()
    expect(query.hud(s).lock!.zoneLabel).toBe('No zone')
  })

  it('ZONE-3 a flick moves the reticle on the cross; off the edge clears it; vertical wins a diagonal', () => {
    const s = inHall(); press(s, { lock: true }) // the dummy faces the camera: its lead arm is on the left
    expect(flicks(s, [[0, 1], [0, -1], [0, -1], [0, -1]])).toEqual(['head', 'torso', 'legs', null])
    expect(flicks(s, [[-1, 0], [1, 0], [1, 0], [1, 0]])).toEqual(['leadArm', 'torso', 'offArm', null])
    expect(flicks(s, [[0, 1], [1, 0], [0, -1], [-1, 0], [0, 1], [0, 1]])).toEqual(['head', 'offArm', 'legs', 'leadArm', 'head', null])
    expect(flicks(s, [[1, 1]])).toEqual(['head'])
    expect(flickZone('torso', 'down', false)).toBe('legs')
    expect(flickZone(null, 'left', true)).toBe('offArm')
  })

  it('ZONE-4 left and right are as the camera sees the target', () => {
    const facing = inHall(); press(facing, { lock: true }) // dummy yaw pi: it looks back at the camera
    expect(query.leadOnRight(facing, 0)).toBe(false)
    press(facing, { zoneX: 1 })
    expect(facing.player.lock!.zone).toBe('offArm')
    const behind = inHall(); behind.targets[0].yaw = 0 // now we see its back
    press(behind, { lock: true })
    expect(query.leadOnRight(behind, 0)).toBe(true)
    press(behind, { zoneX: 1 })
    expect(behind.player.lock!.zone).toBe('leadArm')
    // the picked arm's point really is on that side of the screen: camera right at yaw 0 is -x
    expect(query.lockPoint(behind)!.x).toBeLessThan(0)
    expect(query.lockPoint(facing)!.x).toBeLessThan(0)
  })

  it('ZONE-5 losing the lock clears the zone, and every change is an event', () => {
    const s = inHall(); press(s, { lock: true })
    expect(press(s, { zoneY: 1 })).toEqual([{ type: 'zone', zone: 'head' }])
    expect(press(s, { lock: true })).toEqual([{ type: 'unlock', reason: 'manual' }, { type: 'zone', zone: null }])
    press(s, { lock: true })
    expect(s.player.lock!.zone).toBeNull()
    expect(run(game(), { zoneY: 1 }, 3)).toEqual([]) // no lock, no zone
  })

  it('ZONE-6 lockPoint is the chosen zone on the target, centre mass with none', () => {
    const s = inHall(); press(s, { lock: true })
    expect(query.lockPoint(game())).toBeNull()
    expect(query.lockPoint(s)).toEqual({ x: 0, y: T.dummy.torsoY, z: 30 })
    const at = (z: ZoneId) => { s.player.lock!.zone = z; return query.lockPoint(s)! }
    expect(at('head').y).toBe(T.dummy.headY)
    expect(at('legs').y).toBe(T.dummy.legsY)
    expect(at('torso')).toEqual({ x: 0, y: T.dummy.torsoY, z: 30 })
    expect(at('leadArm').x).toBeCloseTo(T.dummy.armX, 4) // the dummy faces -z, so its right arm is at +x
    expect(at('offArm').x).toBeCloseTo(-T.dummy.armX, 4)
    expect(at('leadArm').y).toBe(T.dummy.armY)
  })
})

describe('collision', () => {
  it('COL-1 walls stop the body and it slides along them', () => {
    const s = game()
    run(s, { moveX: 1, moveY: 0.5, camYaw: 0 }, 180) // into the west wall at an angle
    expect(s.player.pos.x).toBeCloseTo(-2.5 + T.player.radius, 6)
    expect(s.player.pos.z).toBeGreaterThan(5)
    expect(speed(s)).toBeLessThan(T.move.runSpeed)
  })

  it('COL-2 a target is solid', () => {
    const s = inHall()
    run(s, { moveY: 1 }, 240)
    expect(Math.hypot(s.player.pos.x, s.player.pos.z - 30)).toBeGreaterThanOrEqual(T.player.radius + T.dummy.radius - 1e-9)
    expect(s.player.pos.z).toBeLessThan(30)
  })

  it('COL-3 no sprint or roll passes through a wall', () => {
    const s = game({ load: 0.1 }); s.player.pos = { x: 0, z: 16 }
    for (let i = 0; i < 6; i++) { tapDodge(s, { moveX: 1 }); run(s, { moveX: 1, dodge: true }, 50); run(s, { moveX: 1 }, 1) }
    expect(s.player.pos.x).toBeCloseTo(-2.5 + T.player.radius, 6)
    const door = game(); door.player.pos = { x: -2, z: 17 }
    run(door, { moveY: 1, dodge: true }, 200) // sprinting at the wall beside the doorway
    expect(door.player.pos.z).toBeCloseTo(18 - T.player.radius, 6)
  })
})

describe('Muster Points', () => {
  const atMuster = () => { const s = game(); s.player.pos = { x: 4.5, z: 6 }; return s }

  it('MUS-1 the rest prompt shows inside muster.radius while free to act', () => {
    expect(query.hud(game()).prompt).toBeNull()
    const s = atMuster()
    expect(query.hud(s).prompt).toEqual({ muster: 'b03-duty-station', name: 'B-03 Duty Station', lit: false })
    s.player.pos = { x: 4.9 - T.muster.radius - 0.05, z: 6 }
    expect(query.hud(s).prompt).toBeNull()
    s.player.pos = { x: 4.5, z: 6 }
    tapDodge(s, { moveX: 1 })
    expect(query.hud(s).prompt).toBeNull()
  })

  it('MUS-2 resting refills health and stamina, lights the point and sets the respawn', () => {
    const s = atMuster(); s.player.hp = 40; s.player.stamina = 10
    expect(run(s, { interact: true }, 1)).toEqual([{ type: 'rest', muster: 'b03-duty-station' }])
    expect(s.player).toMatchObject({ hp: T.player.hpMax, stamina: T.stamina.max, act: 'rest' })
    expect(s.lit).toEqual(['b03-duty-station'])
    expect(s.respawn).toEqual({ muster: 'b03-duty-station', x: 4.9, z: 6, yaw: 1.5708 })
    expect(query.hud(s).resting!.name).toBe('B-03 Duty Station')
    run(s, {}, 200); run(s, { interact: true }, 1)
    expect(s.lit).toHaveLength(1)
    expect(s.stats.rests).toBe(2)
  })

  it('MUS-3 a rest lasts muster.restSec, holds the body still and ends with rested', () => {
    const s = atMuster()
    run(s, { interact: true }, 1)
    const n = ticks(T.muster.restSec)
    expect(run(s, { moveY: 1, dodge: true }, n - 2)).toEqual([])
    expect(s.player.pos).toEqual({ x: 4.5, z: 6 })
    expect(s.player.act).toBe('rest')
    expect(run(s, {}, 1)).toEqual([{ type: 'rested', muster: 'b03-duty-station' }])
    expect(s.player.act).toBe('free')
    expect(query.hud(s).prompt!.lit).toBe(true)
  })

  it('MUS-4 interact does nothing away from a Muster Point or in the middle of a roll', () => {
    const s = game()
    expect(run(s, { interact: true }, 3)).toEqual([])
    const r = atMuster(); r.player.pos = { x: 3.6, z: 6 }
    tapDodge(r, { moveX: -1 })
    expect(run(r, { moveX: -1, interact: true }, 10)).toEqual([])
    expect(r.player.act).toBe('roll')
    expect(r.stats.rests).toBe(0)
  })
})

describe('invariants and pilots', () => {
  it('INV-1 a non-finite number or a skipped tick is reported', () => {
    const s = game(); const next = step(s, {}).state
    expect(checkInvariants(s, next)).toEqual([])
    next.player.vel.x = NaN
    expect(checkInvariants(s, next).join()).toMatch(/INV-1 state.player.vel.x/)
    const skip = step(step(s, {}).state, {}).state
    expect(checkInvariants(s, skip).join()).toMatch(/INV-1 tick/)
  })

  it('INV-2 health and stamina outside their ranges are reported', () => {
    const s = game(); s.player.hp = -1; s.player.stamina = T.stamina.max + 5
    expect(checkInvariants(null, s).filter((m) => m.startsWith('INV-2'))).toHaveLength(2)
    s.player.hp = 50; s.player.stamina = -T.dodge.rollCost
    expect(checkInvariants(null, s)).toEqual([])
  })

  it('INV-3 a body inside a wall, a target or outside the level is reported', () => {
    const wall = game(); wall.player.pos = { x: -2.4, z: 5 }
    expect(checkInvariants(null, wall).join()).toMatch(/INV-3 .* inside corridor-west/)
    const tgt = game(); tgt.player.pos = { x: 0.3, z: 30 }
    expect(checkInvariants(null, tgt).join()).toMatch(/INV-3 .* inside dummy-1/)
    const out = game(); out.player.pos = { x: 40, z: 5 }
    expect(checkInvariants(null, out).join()).toMatch(/INV-3 outside bounds/)
  })

  it('INV-4 a lock on a missing target or an unknown zone is reported', () => {
    const s = inHall(); press(s, { lock: true })
    s.player.lock!.zone = 'tail' as never
    expect(checkInvariants(null, s).join()).toMatch(/INV-4 unknown zone/)
    s.player.lock = { id: 'ghost', zone: null, blind: 0 }
    expect(checkInvariants(null, s).join()).toMatch(/INV-4 lock on missing target/)
  })

  it('SIM-1 the course pilot plays like a person: slower and less direct than the perfect one, and it does every part', () => {
    const person = course(11), perfect = course(11, 'perfect')
    expect(person.pilot.duel).toBe(true); expect(perfect.pilot.duel).toBe(true)
    expect(person.s.tick).toBeGreaterThan(perfect.s.tick + HZ) // reaction times add up
    expect(course(12).s.stats.distance).not.toBe(person.s.stats.distance) // and seeds differ
    expect(person.s.stats).toMatchObject({ rests: 1, locks: 1, backsteps: 1 })
    expect(person.s.stats.rolls).toBeGreaterThanOrEqual(2)
    expect(person.s.stats.zoneChanges).toBeGreaterThanOrEqual(5)
    expect(person.s.stats.sprintTicks).toBeGreaterThan(30)
    expect(person.s.lit).toEqual(['b03-duty-station'])
  })

  it('SIM-2 thirty seeds finish the course in time with no invariant failure', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const c = course(seed)
      expect(c.bad, `seed ${seed}`).toEqual([])
      expect(c.pilot.duel, `seed ${seed}`).toBe(true)
      expect(c.s.tick).toBeLessThan(T.sim.courseSec * HZ)
    }
  })
})
