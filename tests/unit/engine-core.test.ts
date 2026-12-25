// Rules tests, named by spec id (docs/spec/10-rules.md): contract, input, movement, stamina, load, dodging.
import { describe, expect, it } from 'vitest'
import { createGame, step, stepInPlace, sanitizeInput, query, resolveTuning, checkInvariants, createPilot, pilotInput, loadTier } from '../../src/engine/index.ts'
import type { GameEvent, GameState } from '../../src/engine/index.ts'
import { HZ, game, inHall, press, run, tapDodge, ticks, types } from './helpers.ts'

const T = resolveTuning({})
const speed = (s: GameState) => Math.hypot(s.player.vel.x, s.player.vel.z)

function course(seed: number) {
  const s = game({ seed })
  const pilot = createPilot(seed)
  const events: GameEvent[] = []
  while (!pilot.done && s.tick < T.sim.courseSec * HZ) events.push(...stepInPlace(s, pilotInput(pilot, s)))
  return { s, events }
}
/** Start a roll from a standstill: the body has not moved when it begins. */
const rollFromRest = (s: GameState, stick: { moveX?: number; moveY?: number }) => { run(s, { dodge: true }, 3); return run(s, stick, 1) }

describe('engine contract', () => {
  it('ARCH-1 createGame: the player stands at the start with full health and stamina; a bad setup is repaired', () => {
    const s = game()
    expect(s.player.pos).toEqual({ x: 0, z: 2 })
    expect(s.player.stamina).toBe(T.stamina.max)
    expect(s.player.hp).toBe(T.player.hpMax)
    const odd = createGame({ levelId: 'nowhere', seed: NaN, load: -3 } as never)
    expect(odd.setup).toEqual({ levelId: 'test-corridor', seed: 0 })
    expect(() => createGame(null as never)).not.toThrow()
    expect(game({ tuning: { move: { runSpeed: 9 } } }).setup.tuning).toEqual({ move: { runSpeed: 9 } })
  })

  it('ARCH-2 step is pure and never throws on a bad input', () => {
    const s = game()
    const before = JSON.stringify(s)
    const out = step(s, { moveY: 1 })
    expect(JSON.stringify(s)).toBe(before)
    expect(out.state.tick).toBe(1)
    let cur = s
    for (const bad of [null, undefined, 'x', 7, [], { moveX: NaN, moveY: Infinity, camYaw: -Infinity }, { dodge: 'yes', lock: 1, zoneX: 'a', zoneStep: 99 }, { moveX: 1e308, moveY: 1e308 }]) {
      expect(() => { cur = step(cur, bad).state }).not.toThrow()
      expect(checkInvariants(null, cur)).toEqual([])
    }
  })

  it('ARCH-3 the state is plain JSON and a copy steps the same way', () => {
    const { s } = course(3)
    const copy = JSON.parse(JSON.stringify(s)) as GameState
    expect(copy).toEqual(s)
    const a = step(s, { moveY: 1, camYaw: 0.3, dodge: true }).state
    const b = step(copy, { moveY: 1, camYaw: 0.3, dodge: true }).state
    expect(b).toEqual(a)
  })

  it('ARCH-4 the same seed and inputs give the same state; the RNG is four integers in the state', () => {
    expect(course(5).s).toEqual(course(5).s)
    const s = game({ seed: 9 })
    expect(s.rng).toHaveLength(4)
    expect(s.rng.every(Number.isInteger)).toBe(true)
    expect(game({ seed: 10 }).rng).not.toEqual(s.rng)
  })

  it('ARCH-5 every change a client shows arrives as an event', () => {
    const seen = new Set(types(course(2).events))
    for (const t of ['roll', 'backstep', 'lock', 'unlock', 'zone', 'rest', 'rested']) expect(seen.has(t), t).toBe(true)
  })

  it('ARCH-6 rules numbers come from tuning: an override changes the result, group by group', () => {
    const s = game({ tuning: { move: { runSpeed: 2 } } })
    run(s, { moveY: 1 }, ticks(1))
    expect(speed(s)).toBeCloseTo(2, 6)
    const R = resolveTuning(s.setup)
    expect(R.move.walkSpeed).toBe(T.move.walkSpeed) // the rest of the group keeps its defaults
    expect(R.stamina).toEqual(T.stamina)
  })

  it('ARCH-7 query.hud carries every HUD number and no undefined', () => {
    const { s } = course(4)
    const h = query.hud(s)
    expect(JSON.stringify(h)).not.toMatch(/undefined|NaN/)
    expect(h.place).toBe('Sub-basement B-03')
    expect(h.hpMax).toBe(T.player.hpMax)
    expect(h.staminaMax).toBe(T.stamina.max)
    expect(h.loadLabel).toBe('Standard load')
    expect(h.lit).toBe(1)
    s.player.stamina = -7
    expect(query.hud(s).stamina).toBe(0)
    expect(query.hud(s).spent).toBe(true)
  })
})

describe('input', () => {
  it('IN-1 inputs are repaired: long sticks are scaled to 1, bad numbers are 0, a stick inside the dead zone is still', () => {
    const i = sanitizeInput({ moveX: 3, moveY: 4, camYaw: NaN, zoneX: -7, zoneStep: 0.2 })
    expect(Math.hypot(i.moveX, i.moveY)).toBeCloseTo(1, 9)
    expect(i.camYaw).toBe(0)
    expect(i.zoneX).toBe(-1)
    expect(i.zoneStep).toBe(1)
    expect(sanitizeInput({}).dodge).toBe(false)
    const s = game()
    run(s, { moveY: T.move.deadzone - 0.01 }, 30)
    expect(s.player.pos).toEqual({ x: 0, z: 2 })
  })

  it('IN-2 a held button, flick or step counts once', () => {
    const s = inHall()
    const ev = run(s, { lock: true }, 40)
    expect(types(ev)).toEqual(['lock'])
    run(s, {}, 1)
    run(s, { zoneY: 1 }, 30)
    expect(s.player.lock!.zone).toBe('head')
    expect(s.stats.zoneChanges).toBe(1)
    run(s, {}, 1)
    run(s, { zoneStep: 1 }, 30)
    expect(s.player.lock!.zone).toBe('torso')
    expect(s.stats.zoneChanges).toBe(2)
  })

  it('IN-3 a dodge asked for near the end of a roll starts on the first free tick; one asked too early is dropped', () => {
    const rollTicks = ticks(T.load.rollSec[1])
    const late = game()
    tapDodge(late, { moveY: 1 })
    run(late, { moveY: 1 }, rollTicks - 14)
    tapDodge(late, { moveY: 1 }) // released 9 ticks before the roll ends: inside the 0.3 s buffer
    expect(late.stats.rolls).toBe(1)
    run(late, { moveY: 1 }, 10)
    expect(late.stats.rolls).toBe(2)
    expect(late.player.actTick).toBe(1)

    const early = game()
    tapDodge(early, { moveY: 1 })
    tapDodge(early, { moveY: 1 }) // 37 ticks before the end
    run(early, { moveY: 1 }, rollTicks)
    expect(early.stats.rolls).toBe(1)
  })
})

describe('movement', () => {
  it('MOV-1 movement is camera-relative', () => {
    const fwd = game(); run(fwd, { moveY: 1, camYaw: 0 }, 30)
    expect(fwd.player.pos.z).toBeGreaterThan(2.5); expect(fwd.player.pos.x).toBeCloseTo(0, 9)
    const turned = game(); run(turned, { moveY: 1, camYaw: Math.PI / 2 }, 20)
    expect(turned.player.pos.x).toBeGreaterThan(0.5); expect(turned.player.pos.z).toBeCloseTo(2, 6)
    const right = game(); run(right, { moveX: 1, camYaw: 0 }, 20)
    expect(right.player.pos.x).toBeLessThan(-0.5) // facing +z, screen right is -x
  })

  it('MOV-2 a short stick walks, a full stick runs, no stick stops', () => {
    const s = game()
    run(s, { moveY: 0.4 }, 30); expect(speed(s)).toBeCloseTo(T.move.walkSpeed, 6)
    run(s, { moveY: 1 }, 30); expect(speed(s)).toBeCloseTo(T.move.runSpeed, 6)
    run(s, {}, 30); expect(speed(s)).toBe(0)
  })

  it('MOV-3 speed builds at move.accel and falls at move.decel', () => {
    const s = game()
    run(s, { moveY: 1 }, 1); expect(speed(s)).toBeCloseTo(T.move.accel / HZ, 6)
    run(s, { moveY: 1 }, 3); expect(speed(s)).toBeCloseTo((4 * T.move.accel) / HZ, 6)
    run(s, { moveY: 1 }, 30)
    run(s, {}, 2); expect(speed(s)).toBeCloseTo(T.move.runSpeed - (2 * T.move.decel) / HZ, 6)
  })

  it('MOV-4 the body turns toward the stick at move.turnRate and keeps its facing with no stick', () => {
    const s = game()
    run(s, { moveX: -1 }, 1) // stick left: toward +x, a quarter turn from the start facing
    expect(s.player.yaw).toBeCloseTo(T.move.turnRate / HZ, 6)
    run(s, { moveX: -1 }, 20)
    expect(s.player.yaw).toBeCloseTo(Math.PI / 2, 6)
    run(s, {}, 30)
    expect(s.player.yaw).toBeCloseTo(Math.PI / 2, 6)
  })

  it('MOV-5 holding dodge past sprint.holdSec with the stick pushed is a sprint, and a locked sprint faces the stick', () => {
    const s = game()
    run(s, { moveY: 1, dodge: true }, ticks(T.sprint.holdSec) - 1)
    expect(s.player.sprinting).toBe(false)
    run(s, { moveY: 1, dodge: true }, 30)
    expect(s.player.sprinting).toBe(true)
    expect(speed(s)).toBeCloseTo(T.move.sprintSpeed, 6)
    expect(query.hud(s).sprinting).toBe(true)
    const still = game(); run(still, { dodge: true }, 60)
    expect(still.player.sprinting).toBe(false)

    const h = inHall(); h.player.pos = { x: 0, z: 27 }
    press(h, { lock: true })
    run(h, { moveX: -1, dodge: true }, 40)
    expect(h.player.sprinting).toBe(true)
    expect(h.player.yaw).toBeCloseTo(Math.PI / 2, 2)
  })

  it('MOV-6 locked, the body strafes at move.lockSpeed and keeps facing the target', () => {
    const s = inHall(); press(s, { lock: true })
    run(s, { moveX: 1 }, 40)
    expect(speed(s)).toBeCloseTo(T.move.lockSpeed, 6)
    const want = Math.atan2(0 - s.player.pos.x, 30 - s.player.pos.z)
    expect(s.player.yaw).toBeCloseTo(want, 1)
    expect(Math.abs(s.player.pos.x)).toBeGreaterThan(1.5)
    run(s, { moveY: 0.4 }, 30); expect(speed(s)).toBeCloseTo(T.move.walkSpeed, 6)
  })
})

describe('stamina and load', () => {
  it('STA-1 stamina starts full and never passes its max', () => {
    const s = game()
    run(s, { moveY: 1 }, 120)
    expect(s.player.stamina).toBe(T.stamina.max)
    s.player.stamina = T.stamina.max - 0.2
    run(s, {}, 5)
    expect(s.player.stamina).toBe(T.stamina.max)
  })

  it('STA-2 recovery waits stamina.regenDelaySec after a spend, then adds stamina.regenPerSec', () => {
    const s = game()
    tapDodge(s, { moveY: 1 })
    const after = T.stamina.max - T.dodge.rollCost
    expect(s.player.stamina).toBe(after)
    run(s, {}, ticks(T.stamina.regenDelaySec))
    expect(s.player.stamina).toBe(after)
    run(s, {}, 12)
    expect(s.player.stamina).toBeCloseTo(after + (12 * T.stamina.regenPerSec) / HZ, 6)
  })

  it('STA-3 an action may take stamina below 0, and nothing starts at 0 or below', () => {
    const s = game(); s.player.stamina = 5; s.player.staminaWait = 600
    expect(types(tapDodge(s, { moveY: 1 }))).toContain('roll')
    expect(s.player.stamina).toBe(5 - T.dodge.rollCost)
    run(s, { moveY: 1 }, ticks(T.load.rollSec[1]))
    s.player.stamina = -1; s.player.staminaWait = 600
    expect(tapDodge(s, { moveY: 1 })).toEqual([{ type: 'dodgeRefused', reason: 'stamina' }])
    run(s, { moveY: 1, dodge: true }, 40)
    expect(s.player.sprinting).toBe(false)
  })

  it('STA-4 sprinting drains stamina; at 0 the sprint ends, winded, until dodge is released', () => {
    const s = game(); s.player.pos = { x: 0, z: 20 }
    run(s, { moveX: 1, dodge: true }, ticks(T.sprint.holdSec) - 1)
    run(s, { moveX: 1, dodge: true }, 60)
    expect(s.player.stamina).toBeCloseTo(T.stamina.max - T.stamina.sprintPerSec, 6)
    s.player.stamina = 0.3
    const ev = run(s, { moveX: 1, dodge: true }, 3)
    expect(types(ev)).toEqual(['winded'])
    expect(s.player.sprinting).toBe(false)
    s.player.stamina = 50
    run(s, { moveX: -1, dodge: true }, 30)
    expect(s.player.sprinting).toBe(false)
    run(s, { moveX: -1 }, 1) // let go: no roll, the hold was long
    expect(s.stats.rolls).toBe(0)
    run(s, { moveX: -1, dodge: true }, 30)
    expect(s.player.sprinting).toBe(true)
  })

  it('LOAD-1 load picks the tier; rolls and recovery follow it', () => {
    expect([0.1, 0.3, 0.69, 0.7, 1.0, 1.01].map((l) => loadTier(T, l))).toEqual(['light', 'standard', 'standard', 'heavy', 'heavy', 'over'])
    ;[0.2, 0.5, 0.9].forEach((load, tier) => {
      const s = game({ load })
      rollFromRest(s, { moveY: 1 })
      expect(s.player.actTicks).toBe(ticks(T.load.rollSec[tier]))
      run(s, {}, s.player.actTicks)
      expect(s.player.act).toBe('free')
      expect(s.player.pos.z - 2).toBeCloseTo(T.load.rollDist[tier], 6)
      s.player.stamina = 50; s.player.staminaWait = 0
      run(s, {}, 6)
      expect(s.player.stamina - 50).toBeCloseTo((6 * T.stamina.regenPerSec * T.load.regenScale[tier]) / HZ, 6)
    })
    expect(query.hud(game({ load: 0.9 })).loadLabel).toBe('Heavy load')
    expect(query.hud(game({ load: 0.1 })).loadTier).toBe('light')
  })

  it('LOAD-2 over the limit there is no roll, no backstep and no sprint', () => {
    const s = game({ load: 1.2 })
    expect(tapDodge(s, { moveY: 1 })).toEqual([{ type: 'dodgeRefused', reason: 'load' }])
    expect(tapDodge(s)).toEqual([{ type: 'dodgeRefused', reason: 'load' }])
    run(s, { moveY: 1, dodge: true }, 60)
    expect(s.player.sprinting).toBe(false)
    expect(s.stats).toMatchObject({ rolls: 0, backsteps: 0, refused: 2 })
    expect(query.hud(s).loadLabel).toBe('Overloaded')
  })
})

describe('dodging', () => {
  it('DOD-1 a short press rolls on release; a long hold does not', () => {
    const s = game()
    run(s, { moveY: 1, dodge: true }, 3)
    expect(s.player.act).toBe('free')
    expect(types(run(s, { moveY: 1 }, 1))).toEqual(['roll'])
    const long = game()
    run(long, { moveY: 1, dodge: true }, ticks(T.sprint.holdSec))
    expect(run(long, { moveY: 1 }, 5)).toEqual([])
    expect(long.stats.rolls).toBe(0)
  })

  it('DOD-2 a roll costs dodge.rollCost, covers the tier distance in the tier time along the stick, slowing down', () => {
    const s = game(); s.player.pos = { x: 0, z: 22 }
    const ev = rollFromRest(s, { moveX: -0.6, moveY: 0.8 }) // the stick at the moment of release decides
    expect(ev).toHaveLength(1)
    const dir = (ev[0] as { type: 'roll'; dir: { x: number; z: number } }).dir
    expect(dir.x).toBeCloseTo(0.6, 6); expect(dir.z).toBeCloseTo(0.8, 6)
    expect(s.player.stamina).toBe(T.stamina.max - T.dodge.rollCost)
    expect(s.player.yaw).toBeCloseTo(Math.atan2(0.6, 0.8), 6)
    const first = Math.hypot(s.player.pos.x, s.player.pos.z - 22)
    const total = ticks(T.load.rollSec[1])
    run(s, {}, total - 2)
    expect(s.player.act).toBe('roll')
    const before = { ...s.player.pos }
    run(s, {}, 1)
    expect(s.player.act).toBe('free')
    const last = Math.hypot(s.player.pos.x - before.x, s.player.pos.z - before.z)
    expect(first).toBeGreaterThan(last * 10)
    expect(Math.hypot(s.player.pos.x, s.player.pos.z - 22)).toBeCloseTo(T.load.rollDist[1], 6)
    expect(s.player.pos.x / (s.player.pos.z - 22)).toBeCloseTo(0.75, 6)
  })

  it('DOD-3 a roll is invulnerable for exactly the tier time after dodge.iframeStartSec', () => {
    ;[0.2, 0.5, 0.9].forEach((load, tier) => {
      const s = game({ load })
      const flags: boolean[] = []
      run(s, { moveY: 1, dodge: true }, 3)
      for (let i = 0; i < ticks(T.load.rollSec[tier]) + 2; i++) { run(s, { moveY: 1 }, 1); flags.push(s.player.invuln) }
      const start = Math.round(T.dodge.iframeStartSec * HZ)
      const n = Math.round(T.load.rollIframeSec[tier] * HZ)
      expect(flags.indexOf(true)).toBe(start)
      expect(flags.filter(Boolean)).toHaveLength(n)
      expect(flags.lastIndexOf(true)).toBe(start + n - 1)
    })
  })

  it('DOD-4 a dodge with no stick is a backstep: straight back, facing kept, a short invulnerable window', () => {
    const s = game(); s.player.pos = { x: 0, z: 10 }
    expect(tapDodge(s)).toEqual([{ type: 'backstep' }])
    expect(s.player.stamina).toBe(T.stamina.max - T.dodge.backstepCost)
    let inv = s.player.invuln ? 1 : 0
    for (let i = 1; i < ticks(T.dodge.backstepSec); i++) { run(s, { moveY: 1 }, 1); if (s.player.invuln) inv++ }
    expect(s.player.act).toBe('free')
    expect(s.player.pos.x).toBeCloseTo(0, 9)
    expect(s.player.pos.z).toBeCloseTo(10 - T.dodge.backstepDist, 6)
    expect(s.player.yaw).toBe(0)
    expect(inv).toBe(Math.round(T.dodge.backstepIframeSec * HZ))
  })

  it('DOD-5 a roll commits: the stick does not steer it and nothing else starts', () => {
    const a = game(), b = game()
    tapDodge(a, { moveY: 1 }); tapDodge(b, { moveY: 1 })
    run(a, {}, 30)
    const ev = run(b, { moveX: 1, moveY: -1, interact: true, dodge: true }, 30)
    expect(b.player.pos).toEqual(a.player.pos)
    expect(b.player.yaw).toBe(a.player.yaw)
    expect(ev).toEqual([])
    expect(b.player.act).toBe('roll')
  })

  it('DOD-6 a refused dodge says why and is dropped', () => {
    const s = game(); s.player.stamina = 0; s.player.staminaWait = 4
    expect(tapDodge(s, { moveY: 1 })).toEqual([{ type: 'dodgeRefused', reason: 'stamina' }])
    expect(s.player.dodgeBuffer).toBe(0)
    run(s, { moveY: 1 }, 60) // stamina is back, but the old request is gone
    expect(s.stats).toMatchObject({ rolls: 0, refused: 1 })
  })
})
