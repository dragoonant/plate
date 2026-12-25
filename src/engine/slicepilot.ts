// [SIM-4] The slice pilot: it plays the whole cut of the district like a person. It walks the level by its own
// path-finding, fights whatever notices it with late reactions and mistimed rolls, takes what it finds, opens the
// shortcuts, rests, spends Tally and fights the boss. It reads only what a player sees, and never writes the state.
import { plateDef } from './gear.ts'
import type { Command, Enemy, GameState, Input, LevelDef, Vec2 } from './types.ts'
import { ZONES, idleInput } from './types.ts'
import { rand, seedRng } from './rng.ts'
import type { RngState } from './rng.ts'
import { getLevel, levelWith, resolveTuning } from './tuning.ts'
import { moveDef } from './gear.ts'
import { fwdOf, rightOf, sightClear, turnToward, wrapAngle, yawOf } from './geom.ts'
import { contextAt } from './context.ts'
import { commandRefusal } from './command.ts'

type Goal = { x: number; z: number; do?: 'rest' | 'take' | 'use' | 'hit' | 'arena'; id?: string; spend?: boolean }
const GOALS: Record<string, Goal[]> = {
  'test-corridor': [
    { x: 4.5, z: 6, do: 'rest' }, { x: 0, z: 39 }, { x: 0, z: 50 },
    { x: -2.6, z: 57.6, do: 'rest', spend: true }, { x: 0, z: 84 }, { x: -6.5, z: 74 }, { x: -8.0, z: 77.0, do: 'take' },
    { x: 1.9, z: 68.8, do: 'hit', id: 'panel-store' }, { x: 6.2, z: 69.4, do: 'take' }, { x: 4.4, z: 66.2, do: 'take' }, { x: 6.4, z: 66.4, do: 'take' },
    { x: 0, z: 102 }, { x: -7, z: 102.8, do: 'take' }, { x: 0, z: 112 }, { x: -7, z: 119, do: 'take' }, { x: 11.3, z: 115.2 },
    { x: 10.5, z: 95, do: 'use', id: 'door-hall' }, { x: 10.5, z: 81.2, do: 'use', id: 'shutter-row' }, { x: 12.3, z: 78.2, do: 'take' },
    { x: 14.6, z: 70.3, do: 'rest', spend: true }, { x: 11.3, z: 128, do: 'arena' },
  ],
}

export interface SlicePilot {
  rng: RngState
  camYaw: number
  goal: number
  /** rests counted when the current goal began */
  base: number
  path: Vec2[]
  pathKey: string
  pathAt: number
  plan: { what: string; at: number; hold: number } | null
  seen: number
  guardUntil: number
  mark: { x: number; z: number; tick: number }
  stuckUntil: number
  wobble: number
  /** a menu choice for the harness to make with command() */
  cmd: Command | null
  done: boolean
}
export function createSlicePilot(seed: number): SlicePilot {
  return { rng: seedRng(seed * 104729 + 5), camYaw: 0, goal: 0, base: 0, path: [], pathKey: '', pathAt: -999, plan: null, seen: -1, guardUntil: 0, mark: { x: 0, z: 0, tick: 0 }, stuckUntil: 0, wobble: 0, cmd: null, done: false }
}

// ---- a walkable grid per set of open doors, and A* over it
const CELL = 0.5
interface Grid { x0: number; z0: number; w: number; h: number; free: Uint8Array }
const grids = new Map<string, Grid>()
function gridOf(L: LevelDef, key: string): Grid {
  let g = grids.get(key)
  if (g) return g
  const pad = 0.46
  const w = Math.ceil((L.bounds.x1 - L.bounds.x0) / CELL), h = Math.ceil((L.bounds.z1 - L.bounds.z0) / CELL)
  const free = new Uint8Array(w * h).fill(1)
  for (const s of L.solids) {
    const i0 = Math.max(0, Math.floor((s.x0 - pad - L.bounds.x0) / CELL)), i1 = Math.min(w - 1, Math.floor((s.x1 + pad - L.bounds.x0) / CELL))
    const j0 = Math.max(0, Math.floor((s.z0 - pad - L.bounds.z0) / CELL)), j1 = Math.min(h - 1, Math.floor((s.z1 + pad - L.bounds.z0) / CELL))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = L.bounds.x0 + (i + 0.5) * CELL, z = L.bounds.z0 + (j + 0.5) * CELL
      if (x > s.x0 - pad && x < s.x1 + pad && z > s.z0 - pad && z < s.z1 + pad) free[j * w + i] = 0
    }
  }
  g = { x0: L.bounds.x0, z0: L.bounds.z0, w, h, free }
  grids.set(key, g)
  return g
}
function nearestFree(g: Grid, x: number, z: number): number {
  const ci = Math.min(g.w - 1, Math.max(0, Math.floor((x - g.x0) / CELL))), cj = Math.min(g.h - 1, Math.max(0, Math.floor((z - g.z0) / CELL)))
  for (let r = 0; r < 8; r++) for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
    if (i < 0 || j < 0 || i >= g.w || j >= g.h || Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r) continue
    if (g.free[j * g.w + i]) return j * g.w + i
  }
  return -1
}
/** Cell centres from `a` to `b`, or [] when there is no way. */
export function findPath(L: LevelDef, key: string, a: Vec2, b: Vec2): Vec2[] {
  const g = gridOf(L, key)
  const start = nearestFree(g, a.x, a.z), goal = nearestFree(g, b.x, b.z)
  if (start < 0 || goal < 0) return []
  const n = g.w * g.h
  const cost = new Float32Array(n).fill(Infinity), from = new Int32Array(n).fill(-1)
  const open: number[] = [start]; const f = new Float32Array(n).fill(Infinity)
  const hx = (c: number) => Math.hypot((c % g.w) - (goal % g.w), Math.floor(c / g.w) - Math.floor(goal / g.w))
  cost[start] = 0; f[start] = hx(start)
  while (open.length) {
    let bi = 0
    for (let k = 1; k < open.length; k++) if (f[open[k]] < f[open[bi]]) bi = k
    const c = open[bi]; open[bi] = open[open.length - 1]; open.pop()
    if (c === goal) break
    const ci = c % g.w, cj = Math.floor(c / g.w)
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue
      const i = ci + di, j = cj + dj
      if (i < 0 || j < 0 || i >= g.w || j >= g.h) continue
      const nb = j * g.w + i
      if (!g.free[nb] || (di && dj && (!g.free[cj * g.w + i] || !g.free[j * g.w + ci]))) continue
      const nc = cost[c] + (di && dj ? 1.4142 : 1)
      if (nc < cost[nb]) { if (cost[nb] === Infinity) open.push(nb); cost[nb] = nc; f[nb] = nc + hx(nb); from[nb] = c }
    }
  }
  if (from[goal] < 0 && goal !== start) return []
  const out: Vec2[] = []
  for (let c = goal; c >= 0 && c !== start; c = from[c]) out.push({ x: g.x0 + ((c % g.w) + 0.5) * CELL, z: g.z0 + (Math.floor(c / g.w) + 0.5) * CELL })
  out.reverse()
  if (out.length) out[out.length - 1] = { x: b.x, z: b.z }
  return out
}

const fats = new Map<string, LevelDef['solids']>()
function fatOf(L: LevelDef, key: string): LevelDef['solids'] {
  let f = fats.get(key)
  if (!f) { f = L.solids.map((q) => ({ ...q, x0: q.x0 - 0.45, x1: q.x1 + 0.45, z0: q.z0 - 0.45, z1: q.z1 + 0.45 })); fats.set(key, f) }
  return f
}

/** The pilot's input for this tick, and now and then a menu choice in `pilot.cmd`. Mutates the pilot. */
export function slicePilotInput(pilot: SlicePilot, s: GameState): Input {
  const T = resolveTuning(s.setup)
  const hz = T.sim.hz
  const L0 = getLevel(s.setup.levelId)
  const L = levelWith(L0, s.doors)
  const key = L0.id + '|' + [...s.doors].sort().join(',')
  const goals = GOALS[s.setup.levelId] ?? []
  const p = s.player
  const out = idleInput(pilot.camYaw)
  pilot.cmd = null
  if (pilot.goal >= goals.length) { pilot.done = true; return out }
  if (p.dead) { pilot.plan = null; pilot.path = []; return out }
  const react = () => Math.round((0.15 + rand(pilot.rng) * 0.3) * hz)
  const jitter = (n: number) => Math.round((rand(pilot.rng) - 0.5) * 2 * n)
  const lookAt = (x: number, z: number, rate: number) => { pilot.camYaw = turnToward(pilot.camYaw, yawOf(x - p.pos.x, z - p.pos.z), rate / hz) }
  const stick = (wx: number, wz: number, mag: number) => {
    const len = Math.hypot(wx, wz) || 1
    const f = fwdOf(pilot.camYaw), r = rightOf(pilot.camYaw)
    out.moveY = ((wx * f.x + wz * f.z) / len) * mag
    out.moveX = ((wx * r.x + wz * r.z) / len) * mag
  }
  const plan = (what: string, delay: number, hold: number) => { if (!pilot.plan) pilot.plan = { what, at: s.tick + Math.max(2, delay), hold } }
  const locked = !!p.lock
  const busy = p.act !== 'free'
  const distTo = (e: { pos: Vec2 }) => Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z)

  /** Walk to a point along the found path. */
  const walkTo = (x: number, z: number, sprint: boolean): number => {
    const dist = Math.hypot(x - p.pos.x, z - p.pos.z)
    const stale = pilot.pathKey !== `${key}|${x}|${z}` || s.tick - pilot.pathAt > 2 * hz
    if (stale) { pilot.path = findPath(L, key, p.pos, { x, z }); pilot.pathKey = `${key}|${x}|${z}`; pilot.pathAt = s.tick }
    while (pilot.path.length > 1 && Math.hypot(pilot.path[0].x - p.pos.x, pilot.path[0].z - p.pos.z) < 0.7) pilot.path.shift()
    // look ahead: the farthest of the next few points that can be walked to in a straight line
    let aim = pilot.path[0] ?? { x, z }
    for (let k = Math.min(pilot.path.length - 1, 7); k > 0; k--) if (sightClear(fatOf(L, key), p.pos, pilot.path[k], 0.9)) { aim = pilot.path[k]; break }
    pilot.wobble = Math.max(-0.15, Math.min(0.15, pilot.wobble + (rand(pilot.rng) - 0.5) * 0.05))
    let heading = yawOf(aim.x - p.pos.x, aim.z - p.pos.z) + pilot.wobble * Math.min(1, dist / 2)
    if (s.tick - pilot.mark.tick > 1.5 * hz) {
      if (Math.hypot(p.pos.x - pilot.mark.x, p.pos.z - pilot.mark.z) < 0.3) { pilot.stuckUntil = s.tick + Math.round(0.5 * hz); pilot.pathAt = -999 }
      pilot.mark = { x: p.pos.x, z: p.pos.z, tick: s.tick }
    }
    if (s.tick < pilot.stuckUntil) heading += 1.3
    if (!locked) lookAt(p.pos.x + Math.sin(heading) * 4, p.pos.z + Math.cos(heading) * 4, 3.4)
    stick(Math.sin(heading), Math.cos(heading), 1)
    out.dodge = sprint && dist > 4 && p.stamina > 30 && !p.winded
    return dist
  }

  // ---- who is there to fight
  const foes = s.targets.filter((t) => !t.dead && t.kind !== 'dummy')
  const fighting = foes.filter((t) => t.ai.mode === 'fight')
  const near = foes.filter((t) => distTo(t) < 6.5 && sightClear(L.solids, p.pos, t.pos, T.lock.eyeHeight))
  const lockedFoe = p.lock ? fighting.find((t) => t.id === p.lock!.id) : undefined
  const pool = fighting.length ? fighting : near
  const e: Enemy | undefined = lockedFoe ?? pool.sort((a, b) => distTo(a) - distTo(b))[0]
  const g = goals[pilot.goal]
  const next = () => { pilot.goal++; pilot.base = s.stats.rests; pilot.pathAt = -999 }
  const tap = (what: string) => plan(what, react(), 3)

  if (e) {
    // ---- [SIM-4] the fight
    const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z
    const gap = Math.hypot(dx, dz) - p.radius - e.radius
    if (locked && p.lock!.id !== e.id) tap('lock')
    if (locked && p.lock!.id === e.id) lookAt(e.pos.x, e.pos.z, 8)
    else { lookAt(e.pos.x, e.pos.z, 4.5); if (!locked && gap < 10 && Math.abs(wrapAngle(yawOf(dx, dz) - pilot.camYaw)) < 0.4 && sightClear(L.solids, p.pos, e.pos, T.lock.eyeHeight)) tap('lock') }
    const eOpen = !!e.stun && (e.stun.kind === 'parried' || e.stun.kind === 'guardBreak' || e.stun.kind === 'floored')
    // the most pressing attack among everything that fights
    let threat: Enemy | null = null
    for (const o of fighting) {
      if (!o.atk || o.atk.tick >= o.atk.windup + o.atk.active) continue
      const m = moveDef(o.atk.move)
      if (distTo(o) - p.radius - o.radius < m.reach + m.lunge + 0.6 && (!threat || o.atk.windup - o.atk.tick < threat.atk!.windup - threat.atk!.tick)) threat = o
    }
    const bolt = s.shots.find((b) => Math.hypot(b.x - p.pos.x, b.z - p.pos.z) < 7 && (p.pos.x - b.x) * b.dx + (p.pos.z - b.z) * b.dz > 0)
    const hurt = p.stims > 0 && p.hp < p.hpMax * (gap > 5 ? 0.8 : ZONES.some((z) => !p.plates[z]) ? 0.7 : 0.45) // with room, top up before closing
    const want = ZONES.some((z) => e.plates[z]) ? 0 : 1 // the baton for plate, the blade for flesh

    if (bolt && p.act === 'free' && !pilot.plan && p.stamina > 0 && rand(pilot.rng) < 0.5) pilot.plan = { what: rand(pilot.rng) < 0.5 ? 'rollL' : 'rollR', at: s.tick + 2, hold: 3 }
    if (threat && threat.atk) {
      const a = threat.atk
      const began = s.tick - a.tick - a.charge
      if (pilot.seen !== began * 31 + threat.id.length && p.act !== 'roll') {
        pilot.seen = began * 31 + threat.id.length
        const strike = began + a.windup
        const late = s.tick + react() + 3
        const roll = rand(pilot.rng) < 0.12 ? 2 : rand(pilot.rng) // now and then a person is simply caught
        if (p.act === 'free' || (p.atk && s.tick + (p.atk.windup + p.atk.active + p.atk.cancel - p.atk.tick) < strike - 6)) {
          pilot.plan = null
          if (p.stamina <= 0) pilot.guardUntil = 0
          else if (roll < 0.5) pilot.plan = { what: rand(pilot.rng) < 0.5 ? 'rollL' : 'rollR', at: Math.max(late, strike - 9 + jitter(8)), hold: 3 }
          else if (roll < 0.8) pilot.guardUntil = strike + a.active + 3
          else if (roll < 1 && moveDef(a.move).parryable) pilot.plan = { what: 'parry', at: Math.max(late, strike - 6 + jitter(6)), hold: 2 }
          else if (roll < 1) pilot.plan = { what: 'back', at: late, hold: 3 }
        }
      }
      if (!pilot.plan && s.tick >= pilot.guardUntil && !busy && gap < 2.5) out.moveY = -0.6
    } else if (hurt && !busy && (gap > 3.4 || !!e.stun)) { if (p.item !== 'stim') tap('itemNext'); else tap('item') }
    else if (hurt && !busy) out.moveY = -1
    else if (!busy && p.weapon !== want && gap > 1.6) tap('swap')
    else if (p.stamina < 18 && gap < 2.6 && !eOpen) out.moveY = -0.8 // out of breath: give ground
    else if (gap > (eOpen ? 1.2 : 1.0)) {
      if (!busy) {
        // straight at it when it can be seen, round the corner when it cannot
        if (sightClear(L.solids, p.pos, e.pos, 0.9)) { out.moveY = Math.abs(wrapAngle(yawOf(dx, dz) - pilot.camYaw)) < 0.8 ? 1 : 0.4 } else walkTo(e.pos.x, e.pos.z, false)
      }
    } else if (!busy || (p.atk && p.atk.tick >= p.atk.windup)) {
      if (eOpen) plan('light', Math.round(react() / 2), 3)
      else if (p.stamina > 30) plan(e.guarding && rand(pilot.rng) < 0.6 ? 'heavy' : 'light', 4 + jitter(3), 3)
    }
    if (s.tick < pilot.guardUntil) { out.guard = true; if (p.blockTick === s.tick - 1 && p.stamina > 30 && rand(pilot.rng) < 0.6) { pilot.guardUntil = 0; pilot.plan = { what: 'heavy', at: s.tick + 3, hold: 3 } } }
  } else {
    // ---- between fights: mend, pick up, then on to the goal
    if (locked) tap('lock')
    const ctx = contextAt(T, L0, s)
    const hurt = p.hp < p.hpMax * 0.6 && p.stims > 0
    const worn = ZONES.some((z) => p.plates[z] && p.plates[z]!.integrity < p.plates[z]!.max * 0.5)
    const ownDrop = s.drops.find((d) => d.from === 'player' && distTo({ pos: d }) < 14)
    // [SIM-4] at a Muster Point it spends what it has: a wrecked plate for a bare zone first, then Vigor and Wind, a weapon, a plate
    const tries: Command[] = [...p.wrecked.filter((id) => p.plates[plateDef(id).zone]?.id === id).map((id): Command => ({ type: 'reforge', plate: id })),
      ...p.armory.filter((id) => { const w = p.plates[plateDef(id).zone]; return !w || plateDef(id).integrity > plateDef(w.id).integrity * 1.2 }).map((id): Command => ({ type: 'wear', plate: id })),
      { type: 'level', attr: p.attrs.vigor <= p.attrs.wind + 2 ? 'vigor' : 'wind' }, { type: 'upgrade', id: 'baton' },
      ...p.wrecked.map((id): Command => ({ type: 'reforge', plate: id })), ...ZONES.filter((z) => p.plates[z]).map((z): Command => ({ type: 'upgrade', id: p.plates[z]!.id }))]
    const spendNow = p.atMuster ? tries.find((q) => commandRefusal(s, q) === null) : undefined
    if (p.act === 'fit' || p.act === 'item' || p.act === 'rest') { /* wait */ }
    else if (hurt) { if (p.item !== 'stim') tap('itemNext'); else tap('item') }
    else if (worn && p.welds > 0) { if (p.item !== 'weld') tap('itemNext'); else tap('item') }
    else if (ctx && (ctx.kind === 'take' || ctx.kind === 'fit' || ctx.kind === 'open')) tap('interact')
    else if (s.tag && distTo({ pos: s.tag }) < 40) walkTo(s.tag.x, s.tag.z, false)
    else if (ownDrop) walkTo(ownDrop.x, ownDrop.z, false)
    else if (spendNow) pilot.cmd = spendNow
    else if (!p.atMuster && ctx?.kind === 'rest' && tries.some((q) => commandRefusal({ ...s, player: { ...p, atMuster: ctx.id } }, q) === null)) tap('interact') // something to spend: rest first
    else if (p.atMuster && g.do === 'rest' && s.stats.rests > pilot.base) next()
    else {
      const d = walkTo(g.x, g.z, true)
      if (g.do === 'rest') { if (s.stats.rests > pilot.base && p.act === 'free' && !p.atMuster) next(); else if (d < 1.2 && ctx?.kind === 'rest') tap('interact') }
      else if (g.do === 'take') { if (d < 0.7) next() }
      else if (g.do === 'use') { if (s.doors.includes(g.id!)) next(); else if (d < 0.6 && !ctx) next() }
      else if (g.do === 'hit') {
        if (s.doors.includes(g.id!)) next()
        else if (d < 0.9) { const door = (L0.doors ?? []).find((q) => q.id === g.id)!; lookAt((door.x0 + door.x1) / 2, (door.z0 + door.z1) / 2, 6); out.moveX = 0; out.moveY = 0; stick((door.x0 + door.x1) / 2 - p.pos.x, (door.z0 + door.z1) / 2 - p.pos.z, 0.3); plan('light', 20, 3) }
      } else if (g.do === 'arena') { if (s.boss === 'won') next() }
      else if (d < 0.9) next()
    }
  }

  if (pilot.plan && s.tick >= pilot.plan.at) {
    const w = pilot.plan.what
    if (w === 'rollL' || w === 'rollR') { out.moveX = w === 'rollL' ? -1 : 1; out.moveY = 0; out.dodge = true }
    else if (w === 'back') { out.moveX = 0; out.moveY = -1; out.dodge = true }
    else if (w === 'light') out.light = true
    else if (w === 'heavy') out.heavy = true
    else if (w === 'parry') out.parry = true
    else if (w === 'item') out.item = true
    else if (w === 'itemNext') out.itemNext = true
    else if (w === 'swap') out.swap = true
    else if (w === 'lock') out.lock = true
    else if (w === 'interact') out.interact = true
    if (--pilot.plan.hold <= 0) pilot.plan = null
  }
  out.camYaw = pilot.camYaw
  return out
}
