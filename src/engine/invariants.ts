// [INV-1..4] Checked by the sim, the unit tests and the e2e run after every step.
import type { GameState } from './types.ts'
import { ZONES } from './types.ts'
import { getLevel, levelWith, resolveTuning } from './tuning.ts'
import { penetration } from './geom.ts'
import { GEAR } from './gear.ts'
import type { Fighter } from './types.ts'

const EPS = 1e-3

function nonFinite(v: unknown, path: string, out: string[]): void {
  if (typeof v === 'number') { if (!Number.isFinite(v)) out.push(`INV-1 ${path} is ${v}`) }
  else if (v === undefined) out.push(`INV-1 ${path} is undefined`)
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) nonFinite(x, `${path}.${k}`, out)
}

export function checkInvariants(prev: GameState | null, s: GameState): string[] {
  const out: string[] = []
  const T = resolveTuning(s.setup)
  const L = levelWith(getLevel(s.setup.levelId), s.doors)
  const p = s.player
  nonFinite(s, 'state', out)
  if (prev && s.tick !== prev.tick + 1) out.push(`INV-1 tick went ${prev.tick} -> ${s.tick}`)
  if (p.hp < 0 || p.hp > p.hpMax + EPS) out.push(`INV-2 hp ${p.hp}`)
  const dearest = Math.max(...Object.values(GEAR.moves).map((m) => m.stamina)) * T.exposed.leadArmCost
  const floor = -Math.max(T.dodge.rollCost, T.dodge.backstepCost, T.parry.cost, dearest)
  if (p.stamina < floor - EPS || p.stamina > p.staminaMax + EPS) out.push(`INV-2 stamina ${p.stamina}`)
  const r = T.player.radius
  if (p.pos.x < L.bounds.x0 + r - EPS || p.pos.x > L.bounds.x1 - r + EPS || p.pos.z < L.bounds.z0 + r - EPS || p.pos.z > L.bounds.z1 - r + EPS) out.push(`INV-3 outside bounds at ${p.pos.x},${p.pos.z}`)
  for (const sol of L.solids) { const d = penetration(sol, p.pos.x, p.pos.z, r); if (d > EPS) out.push(`INV-3 ${d.toFixed(4)} m inside ${sol.id}`) }
  for (const t of s.targets) { if (t.dead || p.dead) continue; const d = r + t.radius - Math.hypot(p.pos.x - t.pos.x, p.pos.z - t.pos.z); if (d > Math.min(r, t.radius)) out.push(`INV-3 ${d.toFixed(4)} m inside ${t.id}`) }
  if (p.lock) {
    if (!s.targets.some((t) => t.id === p.lock!.id)) out.push(`INV-4 lock on missing target ${p.lock.id}`)
    if (p.lock.zone !== null && !ZONES.includes(p.lock.zone)) out.push(`INV-4 unknown zone ${String(p.lock.zone)}`)
  }
  // [INV-5] every fighter's numbers stay in range
  const fighters: Fighter[] = [p, ...s.targets]
  for (const f of fighters) {
    if (f.hp < 0 || f.hp > f.hpMax + EPS) out.push(`INV-5 ${f.id} hp ${f.hp}`)
    if (f.stamina < floor - EPS || f.stamina > f.staminaMax + EPS) out.push(`INV-5 ${f.id} stamina ${f.stamina}`)
    if (f.stance < -EPS || f.stance > f.stanceMax + EPS) out.push(`INV-5 ${f.id} stance ${f.stance}`)
    for (const z of ZONES) { const pl = f.plates[z]; if (pl && (pl.integrity <= 0 || pl.integrity > pl.max + EPS)) out.push(`INV-5 ${f.id} ${z} integrity ${pl.integrity}`) }
    // [INV-6] what a fighter is doing and the record of it agree
    if ((f.act === 'attack') !== (f.atk !== null)) out.push(`INV-6 ${f.id} act ${f.act} with${f.atk ? '' : 'out'} an attack`)
    if ((f.act === 'stun') !== (f.stun !== null)) out.push(`INV-6 ${f.id} act ${f.act} with${f.stun ? '' : 'out'} a stun`)
    if ((f.act === 'dead') !== f.dead) out.push(`INV-6 ${f.id} act ${f.act} but dead is ${f.dead}`)
    if (f.dead && f.hp !== 0) out.push(`INV-6 ${f.id} is dead with ${f.hp} hp`)
  }
  // [INV-7] the player's stores never go below nothing, and nothing is both worn and carried as the same field-fit
  for (const [k, v] of Object.entries({ tally: p.tally, rivets: p.rivets, barStock: p.barStock, stims: p.stims, welds: p.welds })) if (v < 0 || !Number.isInteger(v)) out.push(`INV-7 ${k} is ${v}`)
  for (const f of p.fitted) if (!p.plates[f.zone]) out.push(`INV-7 ${f.zone} is marked field-fitted but bare`)
  if ((p.act === 'fit') !== (p.fitting !== null)) out.push(`INV-7 act ${p.act} with${p.fitting ? '' : 'out'} a plate being fitted`)
  if (s.boss === 'fight' && L.arena && s.doors.includes(L.arena.gate)) out.push('INV-7 the gate is open during the fight')
  for (const t of s.targets) {
    if (t.ai.mode === 'post' && !t.stun && t.act === 'free') continue // it has not left the place it was put
    if (t.pos.x < L.bounds.x0 + t.radius - EPS || t.pos.x > L.bounds.x1 - t.radius + EPS || t.pos.z < L.bounds.z0 + t.radius - EPS || t.pos.z > L.bounds.z1 - t.radius + EPS) out.push(`INV-3 ${t.id} outside bounds`)
    for (const sol of L.solids) { const d = penetration(sol, t.pos.x, t.pos.z, t.radius); if (d > EPS) out.push(`INV-3 ${t.id} ${d.toFixed(4)} m inside ${sol.id}`) }
  }
  // [INV-3] a plate on the floor can be walked to: it lies inside the level and outside every solid
  for (const d of s.drops) {
    if (d.x < L.bounds.x0 - EPS || d.x > L.bounds.x1 + EPS || d.z < L.bounds.z0 - EPS || d.z > L.bounds.z1 + EPS) out.push(`INV-3 ${d.id} lies outside the level`)
    for (const sol of L.solids) if (penetration(sol, d.x, d.z, 0.25) > EPS) out.push(`INV-3 ${d.id} lies inside ${sol.id}`)
  }
  return out
}
