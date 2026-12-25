// [INV-1..4] Checked by the sim, the unit tests and the e2e run after every step.
import type { GameState } from './types.ts'
import { ZONES } from './types.ts'
import { getLevel, resolveTuning } from './tuning.ts'
import { penetration } from './geom.ts'

const EPS = 1e-3

function nonFinite(v: unknown, path: string, out: string[]): void {
  if (typeof v === 'number') { if (!Number.isFinite(v)) out.push(`INV-1 ${path} is ${v}`) }
  else if (v === undefined) out.push(`INV-1 ${path} is undefined`)
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) nonFinite(x, `${path}.${k}`, out)
}

export function checkInvariants(prev: GameState | null, s: GameState): string[] {
  const out: string[] = []
  const T = resolveTuning(s.setup)
  const L = getLevel(s.setup.levelId)
  const p = s.player
  nonFinite(s, 'state', out)
  if (prev && s.tick !== prev.tick + 1) out.push(`INV-1 tick went ${prev.tick} -> ${s.tick}`)
  if (p.hp < 0 || p.hp > T.player.hpMax) out.push(`INV-2 hp ${p.hp}`)
  const floor = -Math.max(T.dodge.rollCost, T.dodge.backstepCost)
  if (p.stamina < floor - EPS || p.stamina > T.stamina.max + EPS) out.push(`INV-2 stamina ${p.stamina}`)
  const r = T.player.radius
  if (p.pos.x < L.bounds.x0 + r - EPS || p.pos.x > L.bounds.x1 - r + EPS || p.pos.z < L.bounds.z0 + r - EPS || p.pos.z > L.bounds.z1 - r + EPS) out.push(`INV-3 outside bounds at ${p.pos.x},${p.pos.z}`)
  for (const sol of L.solids) { const d = penetration(sol, p.pos.x, p.pos.z, r); if (d > EPS) out.push(`INV-3 ${d.toFixed(4)} m inside ${sol.id}`) }
  for (const t of s.targets) { const d = r + t.radius - Math.hypot(p.pos.x - t.pos.x, p.pos.z - t.pos.z); if (d > EPS) out.push(`INV-3 ${d.toFixed(4)} m inside ${t.id}`) }
  if (p.lock) {
    if (!s.targets.some((t) => t.id === p.lock!.id)) out.push(`INV-4 lock on missing target ${p.lock.id}`)
    if (p.lock.zone !== null && !ZONES.includes(p.lock.zone)) out.push(`INV-4 unknown zone ${String(p.lock.zone)}`)
  }
  return out
}
