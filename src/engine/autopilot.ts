// [SIM-1] The course pilot. It plays the test corridor like a person: a reaction time before each button, a steering
// wobble, late stops. `perfect` removes the human error and is only used to compare against. The pilot's memory is its
// own plain object; it never touches the game state.
import type { GameState, Input } from './types.ts'
import { idleInput } from './types.ts'
import { rand, seedRng } from './rng.ts'
import type { RngState } from './rng.ts'
import { resolveTuning } from './tuning.ts'
import { moveDef } from './gear.ts'
import { fwdOf, rightOf, turnToward, wrapAngle, yawOf } from './geom.ts'

type Step =
  | { do: 'goto'; x: number; z: number; sprint?: boolean }
  | { do: 'rest' }
  | { do: 'face' }
  | { do: 'lock' }
  | { do: 'unlock' }
  | { do: 'flick'; x: number; y: number }
  | { do: 'zstep'; by: number }
  | { do: 'strafe'; x: number; sec: number }
  | { do: 'roll'; x: number; y: number }
  | { do: 'backstep' }
  | { do: 'duel' }

const COURSES: Record<string, Step[]> = {
  'test-corridor': [
    { do: 'goto', x: 0, z: 6 }, { do: 'goto', x: 4.5, z: 6 }, { do: 'rest' },
    { do: 'goto', x: 0.4, z: 6.6 }, { do: 'goto', x: 0.3, z: 16.6, sprint: true }, { do: 'goto', x: 0, z: 20.5 }, { do: 'goto', x: 0, z: 24.5 },
    { do: 'face' }, { do: 'lock' },
    { do: 'flick', x: 0, y: 1 }, { do: 'flick', x: 0, y: -1 }, { do: 'flick', x: 0, y: -1 }, { do: 'flick', x: 1, y: 0 }, { do: 'zstep', by: 1 }, { do: 'zstep', by: -1 },
    { do: 'strafe', x: 1, sec: 0.9 }, { do: 'roll', x: -1, y: 0 }, { do: 'backstep' }, { do: 'roll', x: 0.7, y: 0.7 },
    { do: 'unlock' },
    { do: 'goto', x: 1.7, z: 27.5 }, { do: 'goto', x: 1.2, z: 33 }, { do: 'goto', x: 0, z: 35.6 }, { do: 'goto', x: 0, z: 38.2 },
    { do: 'duel' },
  ],
}

export interface Pilot {
  skill: 'person' | 'perfect'
  rng: RngState
  /** index into the course */
  i: number
  /** ticks spent in the current step */
  t: number
  /** ticks of reaction time left before the current step's button */
  wait: number
  /** ticks the current button stays down; -1 before the press */
  hold: number
  camYaw: number
  wobble: number
  /** where the pilot stood when it last checked for being stuck */
  mark: { x: number; z: number; tick: number }
  dodgeUntil: number
  /** rolls plus backsteps when the current step began */
  base: number
  done: boolean
  /** a button the pilot has decided to press: which, the tick it goes down, ticks it stays down */
  plan: { what: string; at: number; hold: number } | null
  /** the start tick of the enemy attack already answered */
  seen: number
  /** hold guard until this tick */
  guardUntil: number
  /** the course is done and the duel has begun */
  duel: boolean
}

export function createPilot(seed: number, skill: 'person' | 'perfect' = 'person'): Pilot {
  return { skill, rng: seedRng(seed * 7919 + 17), i: 0, t: 0, wait: -1, hold: -1, camYaw: 0, wobble: 0, mark: { x: 0, z: 0, tick: 0 }, dodgeUntil: 0, base: 0, done: false, plan: null, seen: -1, guardUntil: 0, duel: false }
}

/** The pilot's input for this tick. Mutates the pilot. */
export function pilotInput(pilot: Pilot, s: GameState): Input {
  const T = resolveTuning(s.setup)
  const hz = T.sim.hz
  const course = COURSES[s.setup.levelId] ?? []
  const p = s.player
  const person = pilot.skill === 'person'
  const target = (p.lock ? s.targets.find((t) => t.id === p.lock!.id) : undefined) ?? s.targets[0]
  const locked = !!p.lock
  const out = idleInput(pilot.camYaw)
  if (pilot.i >= course.length) { pilot.done = true; out.camYaw = pilot.camYaw; return out }
  const st = course[pilot.i]
  const next = () => { pilot.i++; pilot.t = 0; pilot.wait = -1; pilot.hold = -1 }
  const react = () => (person ? Math.round((0.15 + rand(pilot.rng) * 0.3) * hz) : 0)
  pilot.t++

  // the camera: a locked camera looks at the target; a free one is steered toward where the pilot is heading
  const lookAt = (x: number, z: number, rate: number) => { pilot.camYaw = turnToward(pilot.camYaw, yawOf(x - p.pos.x, z - p.pos.z), rate / hz) }
  if (locked && target) lookAt(target.pos.x, target.pos.z, 8)

  const stick = (wx: number, wz: number, mag: number) => { // a world direction as a camera-relative stick
    const len = Math.hypot(wx, wz) || 1
    const f = fwdOf(pilot.camYaw), r = rightOf(pilot.camYaw)
    out.moveY = ((wx * f.x + wz * f.z) / len) * mag
    out.moveX = ((wx * r.x + wz * r.z) / len) * mag
  }

  /** A button step: wait a reaction, hold `ticks`, then call `after` each tick until it says the step is over. */
  const press = (set: () => void, ticks: number, over: () => boolean) => {
    if (pilot.wait < 0) { pilot.wait = react(); pilot.base = s.stats.rolls + s.stats.backsteps + s.stats.refused }
    if (pilot.wait > 0) { pilot.wait--; return }
    if (pilot.hold < 0) pilot.hold = ticks
    if (pilot.hold > 0) { pilot.hold--; set(); return }
    if (over() || pilot.t > 4 * hz) next()
  }

  /** Walk toward a point with a person's wobble; returns the distance left. */
  const steer = (x: number, z: number, sprint: boolean): number => {
    const dx = x - p.pos.x, dz = z - p.pos.z
    const dist = Math.hypot(dx, dz)
    if (person) pilot.wobble = Math.max(-0.22, Math.min(0.22, pilot.wobble + (rand(pilot.rng) - 0.5) * 0.06))
    else pilot.wobble = 0
    let heading = yawOf(dx, dz) + pilot.wobble * Math.min(1, dist / 2)
    // stuck against something: back off at an angle for a moment
    if (s.tick - pilot.mark.tick > 1.5 * hz) {
      if (Math.hypot(p.pos.x - pilot.mark.x, p.pos.z - pilot.mark.z) < 0.3) pilot.dodgeUntil = s.tick + Math.round(0.5 * hz)
      pilot.mark = { x: p.pos.x, z: p.pos.z, tick: s.tick }
    }
    if (s.tick < pilot.dodgeUntil) heading += 1.4
    if (!locked) lookAt(p.pos.x + Math.sin(heading) * 4, p.pos.z + Math.cos(heading) * 4, person ? 3.2 : 12)
    stick(Math.sin(heading), Math.cos(heading), 1)
    out.dodge = sprint && dist > 2.2 && p.stamina > 15 && !p.winded
    return dist
  }

  switch (st.do) {
    case 'goto': {
      if (steer(st.x, st.z, !!st.sprint) < (person ? 0.55 : 0.3)) next()
      break
    }
    case 'duel': {
      // [SIM-3] fight the Warden like a person: late reactions, mistimed rolls and parries, greed when it is open
      pilot.duel = true
      const e = s.targets.find((t) => t.kind === 'warden')
      if (!e || e.dead) { next(); break }
      if (p.dead) { pilot.plan = null; break }
      if (p.pos.z < 37.4) { // back from the duty station after a death
        const way = [[0.4, 6.6], [0.3, 17], [0, 20.5], [1.7, 27.5], [1.2, 33], [0, 35.6], [0, 38.2]].filter((w) => w[1] > p.pos.z + 0.6)
        const w = p.pos.x > 2.4 && p.pos.z < 9 ? [0.4, 6.6] : way[0] ?? [0, 38.2]
        if (locked) { out.lock = s.tick % 8 < 3 } else steer(w[0], w[1], false)
        break
      }
      const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z
      const gap = Math.hypot(dx, dz) - p.radius - e.radius
      const jitter = (n: number) => (person ? Math.round((rand(pilot.rng) - 0.5) * 2 * n) : 0)
      const plan = (what: string, delay: number, hold: number) => { if (!pilot.plan) pilot.plan = { what, at: s.tick + Math.max(2, delay), hold } }
      if (!locked) { lookAt(e.pos.x, e.pos.z, person ? 4 : 12); if (gap < 9 && Math.abs(wrapAngle(yawOf(dx, dz) - pilot.camYaw)) < 0.4) plan('lock', react(), 3) }
      const zone = p.lock?.zone ?? null
      const eOpen = !!e.stun && (e.stun.kind === 'parried' || e.stun.kind === 'guardBreak' || e.stun.kind === 'floored')
      const threat = !!e.atk && e.atk.tick < e.atk.windup + e.atk.active && gap < moveDef(e.atk.move).reach + moveDef(e.atk.move).lunge + 0.6
      const busy = p.act !== 'free'

      if (threat && e.atk) {
        const began = s.tick - e.atk.tick - e.atk.charge
        if (pilot.seen !== began && p.act !== 'roll') {
          pilot.seen = began
          const strike = began + e.atk.windup
          const late = s.tick + react() + (person ? 3 : 0)
          const roll = person && rand(pilot.rng) < 0.12 ? 2 : rand(pilot.rng) // now and then a person is simply caught
          if (p.act === 'free' || (p.atk && s.tick + (p.atk.windup + p.atk.active + p.atk.cancel - p.atk.tick) < strike - 6)) {
            pilot.plan = null
            if (p.stamina <= 0) pilot.guardUntil = 0
            else if (roll < 0.5) pilot.plan = { what: rand(pilot.rng) < 0.5 ? 'rollL' : 'rollR', at: Math.max(late, strike - 9 + jitter(8)), hold: 3 }
            else if (roll < 0.8) pilot.guardUntil = strike + e.atk.active + 3
            else if (roll < 1) pilot.plan = { what: 'parry', at: Math.max(late, strike - 6 + jitter(6)), hold: 2 }
          }
        }
        if (!pilot.plan && s.tick >= pilot.guardUntil && !busy && gap < 2.5) out.moveY = -0.6 // nothing chosen: give ground
      } else if (p.hp < 45 && p.stims > 0 && !busy && (gap > 3.2 || !!e.stun)) plan('item', react(), 3)
      else if (p.hp < 45 && p.stims > 0 && !busy) out.moveY = -1
      else if (locked && zone !== 'leadArm' && !busy) plan(zone === 'offArm' || zone === 'legs' ? 'zprev' : 'znext', 4 + jitter(2), 2)
      else if (locked && !busy && (e.plates.leadArm ? 0 : 1) !== p.weapon) plan('swap', react(), 3)
      else if (gap > (eOpen ? 1.2 : 1.0)) { if (!busy) out.moveY = 1 }
      else if (!busy || (p.atk && p.atk.tick >= p.atk.windup)) {
        if (eOpen) plan('light', Math.round(react() / 2), 3)
        else if (p.stamina > 30) plan(e.guarding && rand(pilot.rng) < 0.5 ? 'heavy' : 'light', person ? 4 + jitter(3) : 2, 3)
      }
      if (s.tick < pilot.guardUntil) { out.guard = true; if (p.blockTick === s.tick - 1 && p.stamina > 30 && rand(pilot.rng) < 0.6) { pilot.guardUntil = 0; pilot.plan = { what: 'heavy', at: s.tick + 3, hold: 3 } } }
      if (pilot.plan && s.tick >= pilot.plan.at) {
        const w = pilot.plan.what
        if (w === 'rollL' || w === 'rollR') { out.moveX = w === 'rollL' ? -1 : 1; out.moveY = 0; out.dodge = true }
        else if (w === 'znext') out.zoneStep = 1
        else if (w === 'zprev') out.zoneStep = -1
        else if (w === 'light') out.light = true
        else if (w === 'heavy') out.heavy = true
        else if (w === 'parry') out.parry = true
        else if (w === 'item') out.item = true
        else if (w === 'swap') out.swap = true
        else if (w === 'lock') out.lock = true
        if (--pilot.plan.hold <= 0) pilot.plan = null
      } else if (pilot.plan && (pilot.plan.what === 'rollL' || pilot.plan.what === 'rollR') && s.tick === pilot.plan.at - 1) { /* stick settles before the tap */ }
      break
    }
    case 'rest':
      press(() => { out.interact = true }, 4, () => p.act === 'free' && s.stats.rests > 0)
      break
    case 'face':
      if (!target) { next(); break }
      lookAt(target.pos.x, target.pos.z, person ? 3.2 : 12)
      if (Math.abs(wrapAngle(yawOf(target.pos.x - p.pos.x, target.pos.z - p.pos.z) - pilot.camYaw)) < 0.12) next()
      break
    case 'lock':
      press(() => { out.lock = true }, 4, () => !!p.lock)
      break
    case 'unlock':
      press(() => { out.lock = true }, 4, () => !p.lock)
      break
    case 'flick':
      press(() => { out.zoneX = st.x; out.zoneY = st.y }, 5, () => true)
      break
    case 'zstep':
      press(() => { out.zoneStep = st.by }, 2, () => true)
      break
    case 'strafe':
      out.moveX = st.x
      if (pilot.t > st.sec * hz) next()
      break
    case 'roll':
      out.moveX = st.x; out.moveY = st.y
      press(() => { out.dodge = true }, 4, () => p.act === 'free' && s.stats.rolls + s.stats.backsteps + s.stats.refused > pilot.base)
      break
    case 'backstep':
      press(() => { out.dodge = true }, 4, () => p.act === 'free' && s.stats.rolls + s.stats.backsteps + s.stats.refused > pilot.base)
      break
  }
  out.camYaw = pilot.camYaw
  return out
}
