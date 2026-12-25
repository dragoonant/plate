// [SIM-1] The course pilot. It plays the test corridor like a person: a reaction time before each button, a steering
// wobble, late stops. `perfect` removes the human error and is only used to compare against. The pilot's memory is its
// own plain object; it never touches the game state.
import type { GameState, Input } from './types.ts'
import { idleInput } from './types.ts'
import { rand, seedRng } from './rng.ts'
import type { RngState } from './rng.ts'
import { resolveTuning } from './tuning.ts'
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

const COURSES: Record<string, Step[]> = {
  'test-corridor': [
    { do: 'goto', x: 0, z: 6 }, { do: 'goto', x: 4.5, z: 6 }, { do: 'rest' },
    { do: 'goto', x: 0.4, z: 6.6 }, { do: 'goto', x: 0.3, z: 16.6, sprint: true }, { do: 'goto', x: 0, z: 20.5 }, { do: 'goto', x: 0, z: 24.5 },
    { do: 'face' }, { do: 'lock' },
    { do: 'flick', x: 0, y: 1 }, { do: 'flick', x: 0, y: -1 }, { do: 'flick', x: 0, y: -1 }, { do: 'flick', x: 1, y: 0 }, { do: 'zstep', by: 1 }, { do: 'zstep', by: -1 },
    { do: 'strafe', x: 1, sec: 0.9 }, { do: 'roll', x: -1, y: 0 }, { do: 'backstep' }, { do: 'roll', x: 0.7, y: 0.7 },
    { do: 'unlock' },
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
}

export function createPilot(seed: number, skill: 'person' | 'perfect' = 'person'): Pilot {
  return { skill, rng: seedRng(seed * 7919 + 17), i: 0, t: 0, wait: -1, hold: -1, camYaw: 0, wobble: 0, mark: { x: 0, z: 0, tick: 0 }, dodgeUntil: 0, base: 0, done: false }
}

/** The pilot's input for this tick. Mutates the pilot. */
export function pilotInput(pilot: Pilot, s: GameState): Input {
  const T = resolveTuning(s.setup)
  const hz = T.sim.hz
  const course = COURSES[s.setup.levelId] ?? []
  const p = s.player
  const person = pilot.skill === 'person'
  const target = s.targets[0]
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

  switch (st.do) {
    case 'goto': {
      const dx = st.x - p.pos.x, dz = st.z - p.pos.z
      const dist = Math.hypot(dx, dz)
      if (dist < (person ? 0.55 : 0.3)) { next(); break }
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
      out.dodge = !!st.sprint && dist > 2.2 && p.stamina > 15 && !p.winded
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
