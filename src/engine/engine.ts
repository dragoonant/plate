// The rules engine for the M1 slice: one fixed tick per call, pure, plain-JSON state (docs/spec/10-rules.md).
import type { GameEvent, GameState, Input, LevelDef, Setup, Target, Tuning, Vec2, Vec3, ZoneId } from './types.ts'
import { ZONES } from './types.ts'
import { seedRng } from './rng.ts'
import { defaultLevelId, getLevel, levelIds, loadTierIndex, resolveTuning, setupLoad } from './tuning.ts'
import { fwdOf, pushOut, rightOf, sightClear, turnToward, wrapAngle, yawOf } from './geom.ts'

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))
const ticksOf = (sec: number, hz: number): number => Math.max(1, Math.round(sec * hz))

/** [ARCH-1] A new game at the level's start. A bad setup is repaired, never thrown on. */
export function createGame(setup: Setup): GameState {
  const raw = (setup && typeof setup === 'object' ? setup : {}) as Partial<Setup>
  const levelId = typeof raw.levelId === 'string' && levelIds().includes(raw.levelId) ? raw.levelId : defaultLevelId()
  const clean: Setup = { levelId, seed: Math.floor(num(raw.seed)) }
  if (typeof raw.load === 'number' && Number.isFinite(raw.load) && raw.load >= 0) clean.load = raw.load
  if (raw.tuning && typeof raw.tuning === 'object') clean.tuning = structuredClone(raw.tuning)
  const T = resolveTuning(clean)
  const L = getLevel(levelId)
  return {
    v: 1,
    setup: clean,
    tick: 0,
    rng: seedRng(clean.seed),
    player: {
      pos: { x: L.start.x, z: L.start.z }, vel: { x: 0, z: 0 }, yaw: L.start.yaw,
      hp: T.player.hpMax, stamina: T.stamina.max, staminaWait: 0,
      act: 'free', actTick: 0, actTicks: 0, actDir: { x: 0, z: 1 }, actDist: 0,
      invuln: false, sprinting: false, dodgeHeld: 0, dodgeBuffer: 0, winded: false, lock: null,
      held: { dodge: false, lock: false, interact: false, zone: false, step: false },
    },
    targets: L.targets.map((t): Target => ({ id: t.id, kind: t.kind, name: t.name, pos: { x: t.x, z: t.z }, yaw: t.yaw, radius: T.dummy.radius })),
    lit: [],
    respawn: { muster: null, x: L.start.x, z: L.start.z, yaw: L.start.yaw },
    stats: { distance: 0, sprintTicks: 0, rolls: 0, backsteps: 0, refused: 0, locks: 0, zoneChanges: 0, rests: 0 },
  }
}

/** [IN-1] Any value becomes a well-formed input. */
export function sanitizeInput(raw: unknown): Input {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  let mx = clamp(num(o.moveX), -1, 1), my = clamp(num(o.moveY), -1, 1)
  const len = Math.hypot(mx, my)
  if (len > 1) { mx /= len; my /= len }
  return {
    moveX: mx, moveY: my, camYaw: wrapAngle(num(o.camYaw)),
    dodge: o.dodge === true, lock: o.lock === true, interact: o.interact === true,
    zoneX: Math.sign(num(o.zoneX)), zoneY: Math.sign(num(o.zoneY)), zoneStep: Math.sign(num(o.zoneStep)),
  }
}

/** [ARCH-2] One tick on a copy; the input state is untouched. */
export function step(state: GameState, input: unknown): { state: GameState; events: GameEvent[] } {
  const next = structuredClone(state)
  const events = stepInPlace(next, input)
  return { state: next, events }
}

/** [ZONE-4] The target's lead (right) arm is on the camera's right. */
export function leadOnRight(target: Target, camYaw: number): boolean {
  const r = rightOf(target.yaw), c = rightOf(camYaw)
  return r.x * c.x + r.z * c.z > 0
}

type Dir = 'up' | 'down' | 'left' | 'right'
const OPPOSITE: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left' }

/** [ZONE-3] One flick on the cross. */
export function flickZone(cur: ZoneId | null, dir: Dir, leadRight: boolean): ZoneId | null {
  const outer: Record<Dir, ZoneId> = { up: 'head', down: 'legs', right: leadRight ? 'leadArm' : 'offArm', left: leadRight ? 'offArm' : 'leadArm' }
  if (cur === null || cur === 'torso') return outer[dir]
  const at = (Object.keys(outer) as Dir[]).find((d) => outer[d] === cur)!
  if (dir === at) return null
  if (dir === OPPOSITE[at]) return 'torso'
  return outer[dir]
}

/** [ZONE-2] One step round the ring none, Head, Torso, Lead Arm, Off Arm, Legs. */
export function stepZone(cur: ZoneId | null, by: number): ZoneId | null {
  const n = ZONES.length + 1
  const i = cur === null ? 0 : ZONES.indexOf(cur) + 1
  const j = (((i + Math.sign(by)) % n) + n) % n
  return j === 0 ? null : ZONES[j - 1]
}

/** [ZONE-6] A zone's point on a target; centre mass for no zone. */
export function zonePoint(T: Tuning, target: Target, zone: ZoneId | null): Vec3 {
  const r = rightOf(target.yaw), ax = T.dummy.armX
  switch (zone) {
    case 'head': return { x: target.pos.x, y: T.dummy.headY, z: target.pos.z }
    case 'legs': return { x: target.pos.x, y: T.dummy.legsY, z: target.pos.z }
    case 'leadArm': return { x: target.pos.x + r.x * ax, y: T.dummy.armY, z: target.pos.z + r.z * ax }
    case 'offArm': return { x: target.pos.x - r.x * ax, y: T.dummy.armY, z: target.pos.z - r.z * ax }
    default: return { x: target.pos.x, y: T.dummy.torsoY, z: target.pos.z }
  }
}

/** [LOCK-1] The best target for a new lock, or null. */
export function pickLockTarget(T: Tuning, L: LevelDef, s: GameState, camYaw: number): Target | null {
  let best: Target | null = null
  let bestScore = Infinity
  for (const t of s.targets) {
    const dx = t.pos.x - s.player.pos.x, dz = t.pos.z - s.player.pos.z
    const dist = Math.hypot(dx, dz)
    if (dist > T.lock.range) continue
    const angle = (Math.abs(wrapAngle(yawOf(dx, dz) - camYaw)) * 180) / Math.PI
    if (dist > 1e-6 && angle > T.lock.coneDeg) continue
    if (!sightClear(L.solids, s.player.pos, t.pos, T.lock.eyeHeight)) continue
    const score = angle + dist * T.lock.distWeight
    if (score < bestScore) { bestScore = score; best = t }
  }
  return best
}

/** [COL-1, COL-2] Push the player out of solids and targets, then keep them inside the level's bounds. */
function collide(T: Tuning, L: LevelDef, s: GameState): void {
  const p = s.player.pos, r = T.player.radius
  for (let i = 0; i < 4; i++) {
    let moved = false
    for (const sol of L.solids) if (pushOut(sol, p, r)) moved = true
    for (const t of s.targets) {
      const dx = p.x - t.pos.x, dz = p.z - t.pos.z, min = r + t.radius
      const d2 = dx * dx + dz * dz
      if (d2 >= min * min) continue
      const d = Math.sqrt(d2)
      if (d > 1e-9) { p.x = t.pos.x + (dx / d) * min; p.z = t.pos.z + (dz / d) * min } else p.z = t.pos.z - min
      moved = true
    }
    if (!moved) break
  }
  p.x = clamp(p.x, L.bounds.x0 + r, L.bounds.x1 - r)
  p.z = clamp(p.z, L.bounds.z0 + r, L.bounds.z1 - r)
}

/** [ARCH-2] One tick, mutating `s`. Never throws: every input is repaired first. */
export function stepInPlace(s: GameState, raw: unknown): GameEvent[] {
  const events: GameEvent[] = []
  const input = sanitizeInput(raw)
  const T = resolveTuning(s.setup)
  const L = getLevel(s.setup.levelId)
  const hz = T.sim.hz, dt = 1 / hz
  const p = s.player
  const tier = loadTierIndex(T, setupLoad(T, s.setup))
  s.tick++

  // ---- edges [IN-2]
  const lockPress = input.lock && !p.held.lock
  const interactPress = input.interact && !p.held.interact
  const zoneNow = input.zoneX !== 0 || input.zoneY !== 0
  const flick: Dir | null = zoneNow && !p.held.zone ? (input.zoneY > 0 ? 'up' : input.zoneY < 0 ? 'down' : input.zoneX > 0 ? 'right' : 'left') : null
  const stepBy = input.zoneStep !== 0 && !p.held.step ? input.zoneStep : 0

  // ---- dodge button: a short press is a dodge request, a long one is a sprint [DOD-1]
  const holdTicks = ticksOf(T.sprint.holdSec, hz)
  if (input.dodge) p.dodgeHeld++
  else {
    if (p.held.dodge && p.dodgeHeld > 0 && p.dodgeHeld < holdTicks) p.dodgeBuffer = ticksOf(T.dodge.bufferSec, hz)
    p.dodgeHeld = 0
    p.winded = false
  }

  // ---- stick
  let mag = Math.hypot(input.moveX, input.moveY)
  if (mag < T.move.deadzone) mag = 0
  const f = fwdOf(input.camYaw), r = rightOf(input.camYaw)
  const dir: Vec2 = mag > 0
    ? { x: (f.x * input.moveY + r.x * input.moveX) / mag, z: (f.z * input.moveY + r.z * input.moveX) / mag } // [MOV-1]
    : { x: 0, z: 0 }

  // ---- lock upkeep [LOCK-4, LOCK-5, LOCK-6]
  const unlock = (reason: 'manual' | 'range' | 'sight' | 'rest') => {
    if (!p.lock) return
    const hadZone = p.lock.zone !== null
    p.lock = null
    events.push({ type: 'unlock', reason })
    if (hadZone) events.push({ type: 'zone', zone: null }) // [ZONE-5]
  }
  let target = p.lock ? s.targets.find((t) => t.id === p.lock!.id) ?? null : null
  if (p.lock && !target) unlock('manual')
  if (p.lock && target) {
    const dist = Math.hypot(target.pos.x - p.pos.x, target.pos.z - p.pos.z)
    if (dist > T.lock.breakRange) unlock('range')
    else if (sightClear(L.solids, p.pos, target.pos, T.lock.eyeHeight)) p.lock.blind = 0
    else if (++p.lock.blind > ticksOf(T.lock.losGraceSec, hz)) unlock('sight')
  }
  if (lockPress && p.act !== 'rest') {
    if (p.lock) unlock('manual') // [LOCK-3]
    else {
      const t = pickLockTarget(T, L, s, input.camYaw)
      if (t) { p.lock = { id: t.id, zone: null, blind: 0 }; s.stats.locks++; events.push({ type: 'lock', id: t.id }) } // [LOCK-1, ZONE-1]
      else events.push({ type: 'lockNone' }) // [LOCK-2]
    }
  }
  target = p.lock ? s.targets.find((t) => t.id === p.lock!.id) ?? null : null
  if (p.lock && target && (flick || stepBy !== 0)) {
    const before = p.lock.zone
    const after = flick ? flickZone(before, flick, leadOnRight(target, input.camYaw)) : stepZone(before, stepBy)
    if (after !== before) { p.lock.zone = after; s.stats.zoneChanges++; events.push({ type: 'zone', zone: after }) }
  }

  // ---- starts: rest, roll, backstep
  let spent = false
  if (p.act === 'free') {
    const here = interactPress ? L.musters.find((m) => Math.hypot(m.x - p.pos.x, m.z - p.pos.z) <= T.muster.radius) : undefined
    if (here) { // [MUS-2]
      unlock('rest')
      p.act = 'rest'; p.actTick = 0; p.actTicks = ticksOf(T.muster.restSec, hz)
      p.vel.x = 0; p.vel.z = 0; p.sprinting = false; p.dodgeBuffer = 0
      p.hp = T.player.hpMax; p.stamina = T.stamina.max; p.staminaWait = 0
      if (!s.lit.includes(here.id)) s.lit.push(here.id)
      s.respawn = { muster: here.id, x: here.x, z: here.z, yaw: here.yaw }
      s.stats.rests++
      events.push({ type: 'rest', muster: here.id })
    } else if (p.dodgeBuffer > 0) {
      p.dodgeBuffer = 0
      if (tier === 3) { s.stats.refused++; events.push({ type: 'dodgeRefused', reason: 'load' }) } // [LOAD-2]
      else if (p.stamina <= 0) { s.stats.refused++; events.push({ type: 'dodgeRefused', reason: 'stamina' }) } // [STA-3, DOD-6]
      else if (mag > 0) { // [DOD-2]
        p.act = 'roll'; p.actTick = 0; p.actTicks = ticksOf(T.load.rollSec[tier], hz)
        p.actDir = { x: dir.x, z: dir.z }; p.actDist = T.load.rollDist[tier]
        p.yaw = yawOf(dir.x, dir.z); p.sprinting = false
        p.stamina -= T.dodge.rollCost; spent = true
        s.stats.rolls++
        events.push({ type: 'roll', dir: { x: dir.x, z: dir.z } })
      } else { // [DOD-4]
        const back = fwdOf(p.yaw)
        p.act = 'backstep'; p.actTick = 0; p.actTicks = ticksOf(T.dodge.backstepSec, hz)
        p.actDir = { x: -back.x, z: -back.z }; p.actDist = T.dodge.backstepDist
        p.sprinting = false
        p.stamina -= T.dodge.backstepCost; spent = true
        s.stats.backsteps++
        events.push({ type: 'backstep' })
      }
    }
  } else if (p.dodgeBuffer > 0) p.dodgeBuffer-- // [IN-3] the request waits for the move under way to end

  // ---- the tick's motion
  const from = { x: p.pos.x, z: p.pos.z }
  if (p.act === 'rest') { // [MUS-3]
    p.vel.x = 0; p.vel.z = 0; p.sprinting = false; p.invuln = false
    if (++p.actTick >= p.actTicks) { p.act = 'free'; p.actTick = 0; p.actTicks = 0; events.push({ type: 'rested', muster: s.respawn.muster ?? '' }) }
  } else if (p.act === 'roll' || p.act === 'backstep') { // [DOD-5] committed: the stick is ignored
    const start = Math.round(T.dodge.iframeStartSec * hz)
    const iframes = Math.round((p.act === 'roll' ? T.load.rollIframeSec[Math.min(tier, 2)] : T.dodge.backstepIframeSec) * hz)
    p.invuln = p.actTick >= start && p.actTick < start + iframes // [DOD-3]
    const u0 = p.actTick / p.actTicks, u1 = (p.actTick + 1) / p.actTicks
    const travel = p.actDist * (2 * u1 - u1 * u1 - (2 * u0 - u0 * u0)) // fastest first, easing to rest
    p.pos.x += p.actDir.x * travel
    p.pos.z += p.actDir.z * travel
    collide(T, L, s)
    if (++p.actTick >= p.actTicks) { p.act = 'free'; p.actTick = 0; p.actTicks = 0; p.invuln = false }
  } else {
    p.invuln = false
    const sprint = input.dodge && p.dodgeHeld >= holdTicks && mag > 0 && p.stamina > 0 && !p.winded && tier < 3 // [MOV-5, LOAD-2]
    p.sprinting = sprint
    if (sprint) {
      p.stamina -= T.stamina.sprintPerSec * dt
      spent = true
      s.stats.sprintTicks++
      if (p.stamina <= 0) { p.stamina = 0; p.winded = true; events.push({ type: 'winded' }) } // [STA-4]
    }
    const locked = !!p.lock && !!target
    const walk = mag < T.move.walkStick
    const speed = mag === 0 ? 0 : sprint ? T.move.sprintSpeed : walk ? T.move.walkSpeed : locked ? T.move.lockSpeed : T.move.runSpeed // [MOV-2, MOV-6]
    const wantX = dir.x * speed, wantZ = dir.z * speed
    const dvx = wantX - p.vel.x, dvz = wantZ - p.vel.z
    const dv = Math.hypot(dvx, dvz)
    const maxDv = (mag === 0 ? T.move.decel : T.move.accel) * dt // [MOV-3]
    if (dv <= maxDv) { p.vel.x = wantX; p.vel.z = wantZ } else { p.vel.x += (dvx / dv) * maxDv; p.vel.z += (dvz / dv) * maxDv }
    const turn = T.move.turnRate * dt
    if (locked && !sprint) p.yaw = turnToward(p.yaw, yawOf(target!.pos.x - p.pos.x, target!.pos.z - p.pos.z), turn) // [MOV-6]
    else if (mag > 0) p.yaw = turnToward(p.yaw, yawOf(dir.x, dir.z), turn) // [MOV-4]
    p.pos.x += p.vel.x * dt
    p.pos.z += p.vel.z * dt
    collide(T, L, s)
    p.vel.x = (p.pos.x - from.x) * hz // what the walls left of it
    p.vel.z = (p.pos.z - from.z) * hz
  }
  s.stats.distance += Math.hypot(p.pos.x - from.x, p.pos.z - from.z)

  // ---- stamina recovery [STA-1, STA-2]
  if (spent) p.staminaWait = ticksOf(T.stamina.regenDelaySec, hz)
  else if (p.staminaWait > 0) p.staminaWait--
  else if (p.stamina < T.stamina.max) p.stamina = Math.min(T.stamina.max, p.stamina + T.stamina.regenPerSec * T.load.regenScale[tier] * dt)

  p.held = { dodge: input.dodge, lock: input.lock, interact: input.interact, zone: zoneNow, step: input.zoneStep !== 0 }
  return events
}
