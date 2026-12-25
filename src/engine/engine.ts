// The rules engine: one fixed tick per call, pure, plain-JSON state (docs/spec/10-rules.md).
import type { Enemy, Fighter, GameEvent, GameState, Input, LevelDef, Player, Setup, Target, Tuning, Vec2, Vec3, ZoneId } from './types.ts'
import { ZONES } from './types.ts'
import { seedRng } from './rng.ts'
import { defaultLevelId, getLevel, levelIds, levelWith, loadTierIndex, resolveTuning } from './tuning.ts'
import { applyDerived, capacityOf, fitSecOf, playerPlate, poiseBaseOf, startAttrs, staminaRegenOf } from './progress.ts'
import { contextAt } from './context.ts'
import { segmentHit } from './geom.ts'
import { plateDef } from './gear.ts'
import type { Shot } from './types.ts'
import { fwdOf, pushOut, rightOf, sightClear, turnToward, wrapAngle, yawOf } from './geom.ts'
import { enemyDef, moveDef, playerKit, kitDef } from './gear.ts'
import { attackCost, attackPhase, canCancel, currentWeapon, facing, inStrike, kitPlates, newFighter, parryWindow, poiseMax, resolveHit, startAttack, stun, ticksOf, wornWeight, guardOf } from './combat.ts'
import type { HitContext } from './combat.ts'
import { tickEnemy } from './enemy.ts'

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

function newEnemy(T: Tuning, t: LevelDef['targets'][number]): Enemy {
  const def = enemyDef(t.kind)
  const f = newFighter(T, t.id, kitDef(def.kit), { x: t.x, z: t.z, yaw: t.yaw, radius: def.radius ?? T.dummy.radius, hp: def.hp, stamina: def.stamina, poiseBase: def.poise, stance: def.stance })
  return { ...f, kind: t.kind, name: t.name, post: { x: t.x, z: t.z, yaw: t.yaw }, ai: { mode: 'post', think: 0, strafe: 1, chain: 0, quiet: 0, wait: 0, aim: 0 }, pack: t.pack ?? null }
}

/** [ARCH-1] A new game at the level's start. A bad setup is repaired, never thrown on. */
export function createGame(setup: Setup): GameState {
  const raw = (setup && typeof setup === 'object' ? setup : {}) as Partial<Setup>
  const levelId = typeof raw.levelId === 'string' && levelIds().includes(raw.levelId) ? raw.levelId : defaultLevelId()
  const clean: Setup = { levelId, seed: Math.floor(num(raw.seed)) }
  if (typeof raw.load === 'number' && Number.isFinite(raw.load) && raw.load >= 0) clean.load = raw.load
  if (raw.tuning && typeof raw.tuning === 'object') clean.tuning = structuredClone(raw.tuning)
  const T = resolveTuning(clean)
  const L = getLevel(levelId)
  const body = newFighter(T, 'player', playerKit(), { x: L.start.x, z: L.start.z, yaw: L.start.yaw, radius: T.player.radius, hp: T.player.hpMax, stamina: T.stamina.max, poiseBase: T.poise.base, stance: 0 })
  const player: Player = {
    ...body,
    vel: { x: 0, z: 0 }, actDir: { x: 0, z: 1 }, actDist: 0,
    sprinting: false, dodgeHeld: 0, dodgeBuffer: 0, atkBuffer: 0, atkWant: null, winded: false, stims: T.stim.count, lock: null,
    welds: T.weld.count, item: 'stim', split: { stim: T.stim.count, weld: T.weld.count },
    salvage: [], fitted: [], fitting: null, armory: [], wrecked: [], rivets: 0, barStock: 0, tally: 0, level: 1, attrs: startAttrs(T), tiers: {}, atMuster: null, stowed: [],
    held: { dodge: false, lock: false, interact: false, zone: false, step: false, light: false, heavy: false, parry: false, item: false, swap: false, itemNext: false, nextTarget: false },
  }
  return {
    v: 3,
    setup: clean,
    tick: 0,
    rng: seedRng(clean.seed),
    player,
    targets: L.targets.map((t) => newEnemy(T, t)),
    drops: [],
    lit: [],
    respawn: { muster: null, x: L.start.x, z: L.start.z, yaw: L.start.yaw },
    doors: (L.doors ?? []).filter((d) => d.kind === 'gate').map((d) => d.id), // [BOSS-1] the gate stands open until the fight
    gone: [],
    taken: [], shots: [], tag: null, boss: 'idle',
    stats: {
      distance: 0, sprintTicks: 0, rolls: 0, backsteps: 0, refused: 0, locks: 0, zoneChanges: 0, rests: 0,
      swings: 0, hits: 0, hitsTaken: 0, blocks: 0, parries: 0, crits: 0, sheared: 0, platesLost: 0, stims: 0, deaths: 0, felled: 0,
      pickups: 0, fits: 0, welds: 0, doors: 0, levels: 0, travels: 0, tallyLost: 0,
    },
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
    light: o.light === true, heavy: o.heavy === true, guard: o.guard === true, parry: o.parry === true, item: o.item === true, swap: o.swap === true,
    itemNext: o.itemNext === true, nextTarget: o.nextTarget === true,
  }
}

/** [ARCH-2] One tick on a copy; the input state is untouched. */
export function step(state: GameState, input: unknown): { state: GameState; events: GameEvent[] } {
  const next = structuredClone(state)
  const events = stepInPlace(next, input)
  return { state: next, events }
}

/** [ZONE-4] The target's lead (right) arm is on the camera's right. */
export function leadOnRight(target: { yaw: number }, camYaw: number): boolean {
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
export function zonePoint(T: Tuning, target: { pos: Vec2; yaw: number; kind?: string }, zone: ZoneId | null): Vec3 {
  const B = (target.kind ? enemyDef(target.kind).body : undefined) ?? T.dummy // a hound's zones sit low; everyone else uses dummy.headY, dummy.torsoY, dummy.armY and dummy.legsY
  const r = rightOf(target.yaw), ax = B.armX
  switch (zone) {
    case 'head': return { x: target.pos.x, y: B.headY, z: target.pos.z }
    case 'legs': return { x: target.pos.x, y: B.legsY, z: target.pos.z }
    case 'leadArm': return { x: target.pos.x + r.x * ax, y: B.armY, z: target.pos.z + r.z * ax }
    case 'offArm': return { x: target.pos.x - r.x * ax, y: B.armY, z: target.pos.z - r.z * ax }
    default: return { x: target.pos.x, y: B.torsoY, z: target.pos.z }
  }
}

/** [LOCK-1] The best target for a new lock, or null. The dead are not targets. */
export function pickLockTarget(T: Tuning, L: LevelDef, s: GameState, camYaw: number): Target | null {
  let best: Target | null = null
  let bestScore = Infinity
  for (const t of s.targets) {
    if (t.dead) continue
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

/** [LOAD-3] Worn weight over capacity, unless the setup fixes it. */
export function equipLoad(T: Tuning, s: GameState): number {
  const o = s.setup.load
  return typeof o === 'number' && Number.isFinite(o) && o >= 0 ? o : wornWeight(s.player) / capacityOf(T, s.player)
}

/** [COL-1, COL-2] Push a circle out of solids and other bodies, then keep it inside the level's bounds. */
export function collide(L: LevelDef, pos: Vec2, r: number, others: { pos: Vec2; radius: number }[]): void {
  for (let i = 0; i < 4; i++) {
    let moved = false
    for (const sol of L.solids) if (pushOut(sol, pos, r)) moved = true
    for (const t of others) {
      const dx = pos.x - t.pos.x, dz = pos.z - t.pos.z, min = r + t.radius
      const d2 = dx * dx + dz * dz
      if (d2 >= min * min) continue
      const d = Math.sqrt(d2)
      if (d > 1e-9) { pos.x = t.pos.x + (dx / d) * min; pos.z = t.pos.z + (dz / d) * min } else pos.z = t.pos.z - min
      moved = true
    }
    if (!moved) break
  }
  for (const sol of L.solids) pushOut(sol, pos, r) // solids win: a body squeezed against a wall may overlap another body for a moment
  pos.x = clamp(pos.x, L.bounds.x0 + r, L.bounds.x1 - r)
  pos.z = clamp(pos.z, L.bounds.z0 + r, L.bounds.z1 - r)
}

/** [STUN-2] Count a stun down; the fighter is free again when it ends. */
export function tickStun(f: Fighter): boolean {
  if (!f.stun) return false
  if (--f.stun.ticks <= 0) { f.stun = null; if (!f.dead) { f.act = 'free'; f.actTick = 0; f.actTicks = 0 } return false }
  return true
}

/**
 * [ATK-1, ATK-6, ATK-7] One tick of a fighter's attack: turn and lunge in the wind-up, strike while active, recover.
 * `aim` is what the fighter turns toward; `hold` keeps a heavy charging at the end of its wind-up.
 */
export function tickAttack(ctx: HitContext, L: LevelDef, f: Fighter, opts: { aim: Vec2 | null; turnRate: number; hold: boolean; foes: Fighter[]; bodies: { pos: Vec2; radius: number }[] }): void {
  const a = f.atk!
  const { T, hz } = ctx
  const move = moveDef(a.move)
  const phase = attackPhase(a)
  if (phase === 'windup' && opts.aim) f.yaw = turnToward(f.yaw, yawOf(opts.aim.x - f.pos.x, opts.aim.z - f.pos.z), opts.turnRate / hz)
  const charging = phase === 'windup' && a.kind === 'heavy' && a.tick === a.windup - 1 && opts.hold && a.charge < ticksOf(T.attack.chargeSec, hz)
  if (charging) { a.charge++; return }
  if (phase !== 'recover' && move.lunge > 0) {
    const fw = fwdOf(f.yaw), stepLen = move.lunge / (a.windup + a.active)
    f.pos.x += fw.x * stepLen
    f.pos.z += fw.z * stepLen
    collide(L, f.pos, f.radius, opts.bodies)
  }
  if (phase === 'active') {
    for (const d of opts.foes) {
      if (a.kind === 'crit') { if (d.id !== a.victim || a.struck.includes(d.id)) continue } // [CRIT-2] a critical cannot miss its victim
      else if (!inStrike(f, d, move)) continue
      if (resolveHit(ctx, f, d) && f.atk) f.atk.struck.push(d.id)
      if (!f.atk) return // parried
    }
  }
  a.tick++
  f.actTick = a.tick
  if (a.tick >= a.windup + a.active + a.recover) { f.atk = null; f.act = 'free'; f.actTick = 0; f.actTicks = 0; f.invuln = false }
}

/** [MUS-2, DEATH-3] Everything a rest or a respawn puts back. `L` is the level as authored. */
export function refresh(T: Tuning, L: LevelDef, s: GameState): void {
  const p = s.player
  applyDerived(T, p)
  p.hp = p.hpMax; p.stamina = p.staminaMax; p.staminaWait = 0
  // [SALV-4] a field-fitted plate that was never yours comes off for good; your own stays on
  for (const f of p.fitted) if (!f.own) p.plates[f.zone] = null
  p.fitted = []; p.fitting = null
  // [SALV-5] what you carried in is bolted on: your own plates go back where they were if the place is free, the rest joins the armory
  for (const c of p.salvage) {
    const zone = plateDef(c.plate).zone
    if (c.own && !p.plates[zone]) p.plates[zone] = playerPlate(T, p, c.plate)
    else if (p.armory.filter((id) => id === c.plate).length < 2) p.armory.push(c.plate) // the armory keeps two of a kind; more is left behind
  }
  p.salvage = []
  // a zone that lost its plate, and was not left bare by choice, takes the stoutest spare from the armory
  for (const z of ZONES) {
    if (p.plates[z] || p.stowed.includes(z)) continue
    const spare = p.armory.filter((id) => plateDef(id).zone === z).sort((a, b) => playerPlate(T, p, b).max - playerPlate(T, p, a).max || (a < b ? -1 : 1))[0]
    if (spare) { p.armory.splice(p.armory.indexOf(spare), 1); p.plates[z] = playerPlate(T, p, spare) }
  }
  // [MUS-2] worn plates are made whole; plates left lying in the world are not brought back [PLATE-6]
  for (const z of ZONES) { const pl = p.plates[z]; if (pl) p.plates[z] = playerPlate(T, p, pl.id) }
  p.poise = poiseMax(T, p, poiseBaseOf(T, p)); p.poiseWait = 0
  p.stims = p.split.stim; p.welds = p.split.weld
  p.atk = null; p.stun = null; p.guarding = false; p.blockTick = -1; p.atkBuffer = 0; p.atkWant = null
  // [BOSS-5] a wall that has been beaten does not stand up again
  const gone = s.boss === 'won' && L.arena ? L.targets.find((t) => t.id === L.arena!.boss)?.pack ?? null : null
  s.targets = L.targets.filter((t) => !s.gone.includes(t.id) && !(gone !== null && t.pack === gone) && !(s.boss === 'won' && t.id === L.arena?.boss)).map((t) => newEnemy(T, t))
  s.drops = s.drops.filter((d) => d.from === 'player')
  s.shots = []
}

/** [LOCK-9] The foe after the locked one, going round by bearing. */
function nextLockTarget(T: Tuning, L: LevelDef, s: GameState): Target | null {
  const p = s.player
  const cur = s.targets.find((t) => t.id === p.lock?.id)
  const list = s.targets.filter((t) => !t.dead && Math.hypot(t.pos.x - p.pos.x, t.pos.z - p.pos.z) <= T.lock.range && sightClear(L.solids, p.pos, t.pos, T.lock.eyeHeight))
    .map((t) => ({ t, a: yawOf(t.pos.x - p.pos.x, t.pos.z - p.pos.z) })).sort((u, v) => u.a - v.a || (u.t.id < v.t.id ? -1 : 1))
  if (list.length === 0) return null
  const i = cur ? list.findIndex((u) => u.t === cur) : -1
  return list[(i + 1) % list.length].t
}

/** [ARCH-2] One tick, mutating `s`. Never throws: every input is repaired first. */
export function stepInPlace(s: GameState, raw: unknown): GameEvent[] {
  const events: GameEvent[] = []
  const input = sanitizeInput(raw)
  const T = resolveTuning(s.setup)
  const L0 = getLevel(s.setup.levelId)
  let L = levelWith(L0, s.doors) // [DOOR-1] closed doors are solids
  const hz = T.sim.hz, dt = 1 / hz
  const p = s.player
  const tier = loadTierIndex(T, equipLoad(T, s))
  const ctx: HitContext = { T, hz, s, events, poiseBase: (f) => (f.id === 'player' ? poiseBaseOf(T, p) : enemyDef((f as Enemy).kind).poise) }
  s.tick++

  // ---- edges [IN-2]
  const lockPress = input.lock && !p.held.lock
  const interactPress = input.interact && !p.held.interact
  const zoneNow = input.zoneX !== 0 || input.zoneY !== 0
  const flick: Dir | null = zoneNow && !p.held.zone ? (input.zoneY > 0 ? 'up' : input.zoneY < 0 ? 'down' : input.zoneX > 0 ? 'right' : 'left') : null
  const stepBy = input.zoneStep !== 0 && !p.held.step ? input.zoneStep : 0
  const parryPress = input.parry && !p.held.parry
  const itemPress = input.item && !p.held.item
  const swapPress = input.swap && !p.held.swap
  const itemNextPress = input.itemNext && !p.held.itemNext
  const nextTargetPress = input.nextTarget && !p.held.nextTarget
  // [ATK-3] an attack asked for is kept a moment, like a dodge
  if (input.light && !p.held.light) { p.atkWant = 'light'; p.atkBuffer = ticksOf(T.attack.bufferSec, hz) }
  else if (input.heavy && !p.held.heavy) { p.atkWant = 'heavy'; p.atkBuffer = ticksOf(T.attack.bufferSec, hz) }
  else if (p.atkBuffer > 0 && --p.atkBuffer === 0) p.atkWant = null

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

  const unlock = (reason: 'manual' | 'range' | 'sight' | 'rest' | 'dead') => {
    if (!p.lock) return
    const hadZone = p.lock.zone !== null
    p.lock = null
    events.push({ type: 'unlock', reason })
    if (hadZone) events.push({ type: 'zone', zone: null }) // [ZONE-5]
  }
  const live = (): Enemy[] => s.targets.filter((t) => !t.dead)
  const from = { x: p.pos.x, z: p.pos.z }
  let spent = false

  if (p.dead) {
    // ---- [DEATH-2] down, then back at the last rest
    p.vel.x = 0; p.vel.z = 0
    if (++p.actTick >= p.actTicks) {
      refresh(T, L0, s)
      p.dead = false; p.act = 'free'; p.actTick = 0; p.actTicks = 0; p.invuln = false
      p.pos = { x: s.respawn.x, z: s.respawn.z }; p.yaw = s.respawn.yaw
      p.dodgeBuffer = 0; p.sprinting = false
      events.push({ type: 'respawn' })
    }
  } else {
    tickStun(p)
    if (p.fitting && p.act !== 'fit') { p.fitting = null; events.push({ type: 'fitStopped' }) } // [SALV-3] a blow ends the fit
    if (p.act === 'fit' && (p.dodgeBuffer > 0 || p.atkBuffer > 0)) { p.act = 'free'; p.actTick = 0; p.actTicks = 0; p.fitting = null; events.push({ type: 'fitStopped' }) }

    // ---- lock upkeep [LOCK-4, LOCK-5, LOCK-6]
    let target = p.lock ? s.targets.find((t) => t.id === p.lock!.id) ?? null : null
    if (p.lock && !target) unlock('manual')
    if (p.lock && target) {
      const dist = Math.hypot(target.pos.x - p.pos.x, target.pos.z - p.pos.z)
      if (target.dead) unlock('dead') // [LOCK-7]
      else if (dist > T.lock.breakRange) unlock('range')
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
    if (nextTargetPress && p.lock && p.act !== 'rest') { // [LOCK-9]
      const t = nextLockTarget(T, L, s)
      if (t && t.id !== p.lock.id) { const had = p.lock.zone !== null; p.lock = { id: t.id, zone: null, blind: 0 }; s.stats.locks++; events.push({ type: 'lock', id: t.id }); if (had) events.push({ type: 'zone', zone: null }) }
    }
    target = p.lock ? s.targets.find((t) => t.id === p.lock!.id) ?? null : null
    if (p.lock && target && (flick || stepBy !== 0)) {
      const before = p.lock.zone
      const after = flick ? flickZone(before, flick, leadOnRight(target, input.camYaw)) : stepZone(before, stepBy)
      if (after !== before) { p.lock.zone = after; s.stats.zoneChanges++; events.push({ type: 'zone', zone: after }) }
    }

    // ---- [ATK-4] a recovering attack gives way to a dodge or the next attack
    let chain = 0
    if (p.act === 'attack' && p.atk && canCancel(p.atk) && (p.dodgeBuffer > 0 || p.atkBuffer > 0)) {
      if (p.atkBuffer > 0 && p.atkWant === 'light' && p.atk.kind === 'light') chain = p.atk.chain + 1
      p.atk = null; p.act = 'free'; p.actTick = 0; p.actTicks = 0; p.invuln = false
    }

    // ---- starts
    if (p.act === 'free') {
      const what = interactPress ? contextAt(T, L0, s) : null // [CTX-1]
      const here = what?.kind === 'rest' ? L.musters.find((m) => m.id === what.id) : undefined
      const weapon = currentWeapon(p)
      if (what?.kind === 'open') { // [DOOR-2]
        s.doors.push(what.id); s.stats.doors++
        L = levelWith(L0, s.doors)
        events.push({ type: 'door', id: what.id, how: 'opened' })
      } else if (what?.kind === 'shut') events.push({ type: 'doorRefused', id: what.id })
      else if (what?.kind === 'take') { // [PICK-1, SALV-1]
        s.stats.pickups++
        if (what.from === 'drop') {
          const d = s.drops.find((x) => x.id === what.id)!
          s.drops = s.drops.filter((x) => x !== d)
          p.salvage.push({ plate: d.plate, own: d.from === 'player' })
          events.push({ type: 'salvage', plate: d.plate, own: d.from === 'player' })
        } else {
          const k = (L0.pickups ?? []).find((x) => x.id === what.id)!
          const n = k.n ?? 1
          s.taken.push(k.id)
          if (k.item === 'rivet') p.rivets += n
          else if (k.item === 'barStock') p.barStock += n
          else if (k.item === 'canister') { p.split.stim += n; p.stims += n } // [WELD-4] a housing is one more canister
          else if (k.item === 'plate' && k.plate) p.salvage.push({ plate: k.plate, own: false })
          events.push({ type: 'pickup', id: k.id, item: k.item === 'plate' ? k.plate ?? 'plate' : k.item, n })
        }
      } else if (what?.kind === 'fit') { // [SALV-2]
        const c = p.salvage[what.index]
        p.salvage.splice(what.index, 1)
        p.fitting = c
        p.act = 'fit'; p.actTick = 0; p.actTicks = ticksOf(fitSecOf(T, p), hz)
        p.vel.x = 0; p.vel.z = 0; p.sprinting = false
        events.push({ type: 'fitStart', plate: c.plate })
      } else if (here) { // [MUS-2]
        unlock('rest')
        refresh(T, L0, s)
        p.act = 'rest'; p.actTick = 0; p.actTicks = ticksOf(T.muster.restSec, hz)
        p.vel.x = 0; p.vel.z = 0; p.sprinting = false; p.dodgeBuffer = 0
        if (!s.lit.includes(here.id)) s.lit.push(here.id)
        s.respawn = { muster: here.id, x: here.x, z: here.z, yaw: here.yaw }
        s.stats.rests++
        events.push({ type: 'rest', muster: here.id })
      } else if (itemNextPress) { // [WELD-3]
        p.item = p.item === 'stim' ? 'weld' : 'stim'
        events.push({ type: 'itemPick', item: p.item })
      } else if (itemPress && p.item === 'weld') { // [WELD-1]
        const worst = ZONES.map((z) => p.plates[z]).filter((x): x is NonNullable<typeof x> => !!x && x.integrity < x.max - 1e-6).sort((u, v) => u.integrity / u.max - v.integrity / v.max)[0]
        if (p.welds <= 0) events.push({ type: 'refused', what: 'item', reason: 'empty' })
        else if (!worst) events.push({ type: 'refused', what: 'item', reason: 'whole' })
        else { p.act = 'item'; p.actTick = 0; p.actTicks = ticksOf(T.weld.useSec, hz); p.sprinting = false }
      } else if (itemPress) { // [STIM-1]
        if (p.stims <= 0) events.push({ type: 'refused', what: 'item', reason: 'empty' })
        else if (p.hp >= p.hpMax) events.push({ type: 'refused', what: 'item', reason: 'full' })
        else { p.act = 'item'; p.actTick = 0; p.actTicks = ticksOf(T.stim.useSec, hz); p.sprinting = false }
      } else if (parryPress && guardOf(p)) { // [PARRY-1]
        if (p.stamina <= 0) events.push({ type: 'refused', what: 'parry', reason: 'stamina' })
        else {
          p.act = 'parry'; p.actTick = 0
          p.actTicks = Math.round(T.parry.startSec * hz) + parryWindow(T, hz, p) + ticksOf(T.parry.recoverSec, hz)
          p.stamina -= T.parry.cost; spent = true
          p.sprinting = false; p.vel.x = 0; p.vel.z = 0
        }
      } else if (p.atkBuffer > 0 && p.atkWant && weapon) {
        const want = p.atkWant
        p.atkBuffer = 0; p.atkWant = null
        // [CRIT-1] a light attack on a foe who is open, or whose back is turned, is a critical
        const openTo = want === 'light' ? live().filter((e) => {
          if (Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) - e.radius > T.crit.reach || !facing(p, e.pos, T.crit.frontDeg)) return false
          const open = e.stun !== null && (e.stun.kind === 'parried' || e.stun.kind === 'guardBreak' || e.stun.kind === 'floored')
          const behind = e.kind !== 'dummy' && e.act !== 'attack' && !facing(e, p.pos, 180 - T.crit.backArcDeg)
          return open || behind
        }) : []
        const victim = openTo.find((e) => e.id === p.lock?.id) ?? openTo[0] ?? null
        if (victim) {
          p.yaw = yawOf(victim.pos.x - p.pos.x, victim.pos.z - p.pos.z)
          const m = moveDef(weapon.critMove)
          startAttack(T, hz, p, weapon.critMove, 'crit', p.lock?.id === victim.id ? p.lock.zone : null, 0, victim.id, events)
          stun(hz, victim, 'held', m.windupSec + m.activeSec + 0.1, events) // it cannot turn away from the blow
          p.sprinting = false; spent = true
        } else if (p.stamina <= 0) { s.stats.refused++; events.push({ type: 'refused', what: 'attack', reason: 'stamina' }) } // [ATK-2]
        else {
          const counter = want === 'heavy' && p.blockTick >= 0 && s.tick - p.blockTick <= ticksOf(T.guard.counterWindowSec, hz) // [GUARD-5]
          const link = chain < weapon.light.length ? chain : 0
          const moveId = counter ? weapon.counter : want === 'heavy' ? weapon.heavy : weapon.light[link]
          if (target) p.yaw = yawOf(target.pos.x - p.pos.x, target.pos.z - p.pos.z)
          else if (mag > 0) p.yaw = yawOf(dir.x, dir.z)
          startAttack(T, hz, p, moveId, counter ? 'counter' : want, target ? p.lock!.zone : null, want === 'light' ? link : 0, null, events)
          if (counter) p.blockTick = -1
          p.sprinting = false; spent = true
        }
      } else if (swapPress && p.weapons.length > 1) { // [SWAP-1]
        p.weapon = (p.weapon + 1) % p.weapons.length
        events.push({ type: 'swap', weapon: p.weapons[p.weapon] })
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
    } else if (p.act !== 'attack' && p.dodgeBuffer > 0) p.dodgeBuffer-- // [IN-3] the request waits for the move under way to end
    else if (p.act === 'attack' && p.dodgeBuffer > 0 && p.atk && !canCancel(p.atk)) p.dodgeBuffer--
    p.guarding = input.guard && p.act === 'free' && guardOf(p) !== null // [GUARD-1]

    // ---- the tick's motion
    const bodies = live()
    target = p.lock ? s.targets.find((t) => t.id === p.lock!.id) ?? null : null
    if (p.act === 'rest') { // [MUS-3]
      p.vel.x = 0; p.vel.z = 0; p.sprinting = false; p.invuln = false
      if (++p.actTick >= p.actTicks) { p.act = 'free'; p.actTick = 0; p.actTicks = 0; p.atMuster = s.respawn.muster; events.push({ type: 'rested', muster: s.respawn.muster ?? '' }) } // [MUS-5]
    } else if (p.act === 'roll' || p.act === 'backstep') { // [DOD-5] committed: the stick is ignored
      const start = Math.round(T.dodge.iframeStartSec * hz)
      const iframeSec = (p.act === 'roll' ? T.load.rollIframeSec[Math.min(tier, 2)] : T.dodge.backstepIframeSec) * (p.plates.legs ? 1 : T.exposed.legsIframe) // [EXP-5]
      const iframes = Math.round(iframeSec * hz)
      p.invuln = p.actTick >= start && p.actTick < start + iframes // [DOD-3]
      const u0 = p.actTick / p.actTicks, u1 = (p.actTick + 1) / p.actTicks
      const travel = p.actDist * (2 * u1 - u1 * u1 - (2 * u0 - u0 * u0)) // fastest first, easing to rest
      p.pos.x += p.actDir.x * travel
      p.pos.z += p.actDir.z * travel
      collide(L, p.pos, p.radius, bodies)
      if (++p.actTick >= p.actTicks) { p.act = 'free'; p.actTick = 0; p.actTicks = 0; p.invuln = false }
    } else if (p.act === 'attack' && p.atk) {
      p.vel.x = 0; p.vel.z = 0; p.sprinting = false
      const victim = p.atk.victim ? s.targets.find((t) => t.id === p.atk!.victim) ?? null : null
      const aim = victim ? victim.pos : target ? target.pos : mag > 0 ? { x: p.pos.x + dir.x, z: p.pos.z + dir.z } : null
      tickAttack(ctx, L, p, { aim, turnRate: T.attack.turnRate, hold: input.heavy, foes: bodies, bodies })
      // [DOOR-3] a blow that reaches a false panel breaks it
      if (p.atk && attackPhase(p.atk) === 'active') {
        const m = moveDef(p.atk.move)
        for (const d of L0.doors ?? []) {
          if (d.kind !== 'panel' || s.doors.includes(d.id)) continue
          const cx = Math.min(Math.max(p.pos.x, d.x0), d.x1), cz = Math.min(Math.max(p.pos.z, d.z0), d.z1)
          if (Math.hypot(cx - p.pos.x, cz - p.pos.z) <= m.reach && facing(p, { x: cx, z: cz }, 90)) {
            s.doors.push(d.id); s.stats.doors++
            L = levelWith(L0, s.doors)
            events.push({ type: 'door', id: d.id, how: 'broken' })
          }
        }
      }
    } else if (p.act === 'parry') { // [PARRY-2]
      p.vel.x = 0; p.vel.z = 0
      p.actTick++
      if (p.actTick === Math.round(T.parry.startSec * hz) + parryWindow(T, hz, p)) events.push({ type: 'parryMiss', who: 'player' })
      if (p.actTick >= p.actTicks) { p.act = 'free'; p.actTick = 0; p.actTicks = 0 }
    } else if (p.act === 'stun') {
      p.vel.x = 0; p.vel.z = 0; p.sprinting = false
    } else {
      p.invuln = false
      if (p.act === 'fit') { // [SALV-2] the plate goes on at part strength when the time is served
        p.vel.x = 0; p.vel.z = 0
        if (++p.actTick >= p.actTicks && p.fitting) {
          const c = p.fitting, zone = plateDef(c.plate).zone
          p.fitting = null; p.act = 'free'; p.actTick = 0; p.actTicks = 0
          if (p.plates[zone]) p.salvage.push(c)
          else {
            p.plates[zone] = playerPlate(T, p, c.plate, T.salvage.fitIntegrity)
            p.fitted.push({ zone, own: c.own })
            s.stats.fits++
            events.push({ type: 'fitted', zone, plate: c.plate })
          }
        }
      } else if (p.act === 'item' && p.item === 'weld') { // [WELD-2] the most damaged worn plate gets it
        p.actTick++
        if (p.actTick === Math.round(T.weld.atSec * hz)) {
          const zone = ZONES.filter((z) => p.plates[z]).sort((u, v) => p.plates[u]!.integrity / p.plates[u]!.max - p.plates[v]!.integrity / p.plates[v]!.max)[0]
          const pl = zone ? p.plates[zone] : null
          if (zone && pl && p.welds > 0) {
            const restored = Math.min(pl.max - pl.integrity, pl.max * T.weld.restore)
            pl.integrity += restored; p.welds--; s.stats.welds++
            p.poise = Math.min(poiseMax(T, p, poiseBaseOf(T, p)), p.poise + 0)
            events.push({ type: 'weld', zone, restored, left: p.welds })
          }
        }
        if (p.actTick >= p.actTicks) { p.act = 'free'; p.actTick = 0; p.actTicks = 0 }
      } else if (p.act === 'item') { // [STIM-2]
        p.actTick++
        if (p.actTick === Math.round(T.stim.healAtSec * hz)) {
          const healed = Math.min(T.stim.heal, p.hpMax - p.hp)
          p.hp += healed; p.stims--
          events.push({ type: 'stim', healed, left: p.stims })
        }
        if (p.actTick >= p.actTicks) { p.act = 'free'; p.actTick = 0; p.actTicks = 0 }
      }
      const slow = p.guarding || p.act === 'item' // [GUARD-1, STIM-3]
      if (p.act === 'fit') mag = 0
      const sprint = !slow && input.dodge && p.dodgeHeld >= holdTicks && mag > 0 && p.stamina > 0 && !p.winded && tier < 3 // [MOV-5, LOAD-2]
      p.sprinting = sprint
      if (sprint) {
        p.stamina -= T.stamina.sprintPerSec * dt
        spent = true
        s.stats.sprintTicks++
        if (p.stamina <= 0) { p.stamina = 0; p.winded = true; events.push({ type: 'winded' }) } // [STA-4]
      }
      const locked = !!p.lock && !!target
      const walk = mag < T.move.walkStick
      let speed = mag === 0 ? 0 : sprint ? T.move.sprintSpeed * (p.plates.legs ? 1 : T.exposed.legsSpeed) : walk ? T.move.walkSpeed : locked ? T.move.lockSpeed : T.move.runSpeed // [MOV-2, MOV-6, EXP-5]
      if (slow) speed = Math.min(speed, T.guard.moveSpeed)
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
      collide(L, p.pos, p.radius, bodies)
      p.vel.x = (p.pos.x - from.x) * hz // what the walls left of it
      p.vel.z = (p.pos.z - from.z) * hz
    }
  }
  s.stats.distance += Math.hypot(p.pos.x - from.x, p.pos.z - from.z)

  if (!p.dead) {
    // [MUS-5] the Muster Point's menu closes when the player walks off
    if (p.atMuster) { const m = L0.musters.find((q) => q.id === p.atMuster); if (!m || Math.hypot(m.x - p.pos.x, m.z - p.pos.z) > T.muster.radius) p.atMuster = null }
    // [DEATH-5] touching the locker tag takes the Tally back
    if (s.tag && Math.hypot(s.tag.x - p.pos.x, s.tag.z - p.pos.z) <= T.tally.tagReach) {
      p.tally += s.tag.tally
      events.push({ type: 'tagTaken', tally: s.tag.tally })
      s.tag = null
    }
    // [BOSS-1] far enough into the arena, the gate shuts and the fight is on
    const A = L0.arena
    if (A && s.boss === 'idle' && p.pos.x >= A.x0 && p.pos.x <= A.x1 && p.pos.z >= A.z0 + T.boss.enterDepth && p.pos.z <= A.z1 && s.targets.some((t) => t.id === A.boss && !t.dead)) {
      s.boss = 'fight'
      s.doors = s.doors.filter((id) => id !== A.gate)
      L = levelWith(L0, s.doors)
      // whatever stands in the gateway as it shuts is put out on the near side
      const gate = (L0.doors ?? []).find((d) => d.id === A.gate)
      if (gate) for (const o of s.targets) {
        if (o.dead || o.pos.x < gate.x0 - o.radius || o.pos.x > gate.x1 + o.radius || o.pos.z < gate.z0 - o.radius || o.pos.z > gate.z1 + o.radius) continue
        o.pos.z = o.pos.z >= (gate.z0 + gate.z1) / 2 ? gate.z1 + o.radius + 0.02 : gate.z0 - o.radius - 0.02
      }
      if (gate) for (const d of s.drops) { // and a plate lying there slides out of the way
        if (d.x < gate.x0 - 0.3 || d.x > gate.x1 + 0.3 || d.z < gate.z0 - 0.3 || d.z > gate.z1 + 0.3) continue
        d.z = d.z >= (gate.z0 + gate.z1) / 2 ? gate.z1 + 0.32 : gate.z0 - 0.32
      }
      events.push({ type: 'bossStart', who: A.boss })
    }
  }

  // ---- enemies [AI-1..]
  for (const e of s.targets) tickEnemy(ctx, L, e, p)

  // ---- bolts in flight [SHOT-2]
  if (s.shots.length) {
    const keep: Shot[] = []
    for (const sh of s.shots) {
      const a = { x: sh.x, z: sh.z }, b = { x: sh.x + sh.dx * sh.speed * dt, z: sh.z + sh.dz * sh.speed * dt }
      let u = 1
      for (const sol of L.solids) if (sol.h >= T.shot.height) u = Math.min(u, segmentHit(sol, a, b))
      // the closest the bolt comes to the player on this tick's path
      const px = p.pos.x - a.x, pz = p.pos.z - a.z, len = sh.speed * dt
      const along = Math.max(0, Math.min(len * u, px * sh.dx + pz * sh.dz))
      const near = Math.hypot(px - sh.dx * along, pz - sh.dz * along)
      const src = s.targets.find((t) => t.id === sh.from)
      if (!p.dead && src && near <= p.radius + T.shot.radius) {
        const ghost: Fighter = { ...src, pos: { x: a.x, z: a.z }, yaw: yawOf(sh.dx, sh.dz), weapons: [sh.weapon], weapon: 0, dead: false, act: 'attack', stun: null,
          atk: { move: sh.move, kind: 'light', tick: 0, windup: 0, active: 1, recover: 1, cancel: 0, charge: 0, zone: null, struck: [], chain: 0, victim: null } }
        if (resolveHit(ctx, ghost, p)) { events.push({ type: 'shotEnd', x: p.pos.x, z: p.pos.z, hit: true }); continue }
      }
      if (u < 1 || --sh.ticks <= 0) { events.push({ type: 'shotEnd', x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, hit: false }); continue }
      sh.x = b.x; sh.z = b.z
      keep.push(sh)
    }
    s.shots = keep
  }

  // ---- what this tick's blows did
  for (const ev of events) {
    if (ev.type === 'swing' && ev.who === 'player') s.stats.swings++
    else if (ev.type === 'parry' && ev.who === 'player') s.stats.parries++
    else if (ev.type === 'stim') s.stats.stims++
    else if (ev.type === 'shear') { if (ev.who === 'player') s.stats.platesLost++; else s.stats.sheared++ }
    else if (ev.type === 'hit') {
      if (ev.to === 'player') { if (ev.blocked) s.stats.blocks++; else s.stats.hitsTaken++ }
      else { if (!ev.blocked) s.stats.hits++; if (ev.crit) s.stats.crits++; const t = s.targets.find((x) => x.id === ev.to); if (t) t.ai.quiet = 0 }
    }
  }
  for (const e of s.targets) {
    if (e.dead || e.hp > 0) continue
    if (e.kind === 'dummy') { e.hp = e.hpMax; continue } // [DUMMY-1] it cannot be killed
    e.dead = true; e.act = 'dead'; e.atk = null; e.stun = null; e.guarding = false; e.invuln = false
    s.stats.felled++
    events.push({ type: 'felled', who: e.id }) // [DEATH-4]
    const pay = enemyDef(e.kind).tally ?? 0
    if (enemyDef(e.kind).once && !s.gone.includes(e.id)) s.gone.push(e.id) // [DEATH-8]
    if (pay > 0) { p.tally += pay; events.push({ type: 'tally', n: pay, from: e.id }) } // [TALLY-1]
    if (L0.arena && e.id === L0.arena.boss && s.boss === 'fight') { // [BOSS-5]
      s.boss = 'won'
      if (!s.doors.includes(L0.arena.gate)) s.doors.push(L0.arena.gate)
      events.push({ type: 'bossWon', who: e.id })
    }
    if (p.lock?.id === e.id) {
      unlock('dead')
      // [LOCK-8] the lock moves to the nearest foe still fighting
      const nextFoe = s.targets.filter((t) => !t.dead && t.ai.mode === 'fight' && Math.hypot(t.pos.x - p.pos.x, t.pos.z - p.pos.z) <= T.lock.range && sightClear(L.solids, p.pos, t.pos, T.lock.eyeHeight))
        .sort((u, v) => Math.hypot(u.pos.x - p.pos.x, u.pos.z - p.pos.z) - Math.hypot(v.pos.x - p.pos.x, v.pos.z - p.pos.z))[0]
      if (nextFoe && !p.dead) { p.lock = { id: nextFoe.id, zone: null, blind: 0 }; events.push({ type: 'lock', id: nextFoe.id }) }
    }
  }
  if (!p.dead && p.hp <= 0) { // [DEATH-1]
    p.hp = 0; p.dead = true; p.act = 'dead'; p.actTick = 0; p.actTicks = ticksOf(T.death.fadeSec, hz)
    p.atk = null; p.stun = null; p.guarding = false; p.invuln = false; p.sprinting = false; p.vel.x = 0; p.vel.z = 0
    unlock('dead')
    s.stats.deaths++
    p.fitting = null; p.atMuster = null
    events.push({ type: 'death' })
    // [DEATH-5] unspent Tally stays where the player fell; a tag already lying is lost
    if (s.tag) { s.stats.tallyLost += s.tag.tally; events.push({ type: 'tagLost', tally: s.tag.tally }) }
    s.tag = p.tally > 0 ? { x: p.pos.x, z: p.pos.z, tally: p.tally } : null
    if (s.tag) events.push({ type: 'tagDropped', tally: p.tally })
    p.tally = 0
    // [DEATH-6] own plates left lying last one more life, then come back Wrecked
    const lying: typeof s.drops = []
    for (const d of s.drops) {
      if (d.from !== 'player') { lying.push(d); continue }
      if (d.lives <= 0) { if (!p.wrecked.includes(d.plate)) p.wrecked.push(d.plate); p.armory.push(d.plate); events.push({ type: 'wrecked', plate: d.plate }) }
      else { d.lives--; lying.push(d) }
    }
    s.drops = lying
    // [BOSS-6] the arena resets and its gate opens
    if (s.boss === 'fight' && L0.arena) { s.boss = 'idle'; if (!s.doors.includes(L0.arena.gate)) s.doors.push(L0.arena.gate) }
  }

  // ---- recovery [STA-1, STA-2, POISE-3]
  if (!p.dead) {
    if (spent) p.staminaWait = ticksOf(T.stamina.regenDelaySec, hz)
    else if (p.staminaWait > 0) p.staminaWait--
    else if (p.stamina < p.staminaMax) p.stamina = Math.min(p.staminaMax, p.stamina + staminaRegenOf(T, p) * T.load.regenScale[tier] * (p.guarding ? T.guard.regenScale : 1) * dt)
    const max = poiseMax(T, p, poiseBaseOf(T, p))
    if (p.poiseWait > 0) { if (--p.poiseWait === 0) p.poise = max }
    p.poise = Math.min(p.poise, max)
  }

  if (p.fitting && p.act !== 'fit') { p.fitting = null; events.push({ type: 'fitStopped' }) } // [SALV-3] a blow ends the fit
  p.held = { dodge: input.dodge, lock: input.lock, interact: input.interact, zone: zoneNow, step: input.zoneStep !== 0, light: input.light, heavy: input.heavy, parry: input.parry, item: input.item, swap: input.swap, itemNext: input.itemNext, nextTarget: input.nextTarget }
  return events
}

// re-exported for the pilot and the tests
export { attackCost }
