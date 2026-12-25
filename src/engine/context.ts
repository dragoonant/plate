// What the one context button does where the player stands [CTX-1]. The engine acts on it; query.hud shows it.
import type { DoorDef, GameState, LevelDef, Tuning, ZoneId } from './types.ts'
import { ZONE_LABEL } from './types.ts'
import { plateDef } from './gear.ts'

export type Context =
  | { kind: 'open'; id: string; label: string }
  | { kind: 'shut'; id: string; label: string }
  | { kind: 'take'; from: 'pickup' | 'drop'; id: string; label: string }
  | { kind: 'rest'; id: string; label: string }
  | { kind: 'fit'; plate: string; zone: ZoneId; index: number; label: string }

const PICKUP_LABEL: Record<string, string> = { rivet: 'Rivet stock', barStock: 'Bar stock', canister: 'Canister housing' }
const distToRect = (d: DoorDef, x: number, z: number): number => Math.hypot(x - Math.min(Math.max(x, d.x0), d.x1), z - Math.min(Math.max(z, d.z0), d.z1))

/** `L` is the level as authored (doors are read from it; `s.doors` says which are open). */
export function contextAt(T: Tuning, L: LevelDef, s: GameState): Context | null {
  const p = s.player
  if (p.dead || p.act !== 'free') return null
  const { x, z } = p.pos
  // [DOOR-2] a shortcut opens from its handle; from the other side it says so
  for (const d of L.doors ?? []) {
    if (s.doors.includes(d.id) || d.kind === 'panel') continue
    if (d.kind === 'shortcut' && Math.hypot(d.handle.x - x, d.handle.z - z) <= T.door.reach) return { kind: 'open', id: d.id, label: `Open the ${d.name.toLowerCase()}` }
    if (distToRect(d, x, z) <= T.door.reach - p.radius) return { kind: 'shut', id: d.id, label: d.kind === 'gate' ? 'Sealed' : 'Does not open from this side' }
  }
  // [PICK-1, SALV-1] the nearest thing to take
  let best: Context | null = null, bestD = T.salvage.reach
  for (const k of L.pickups ?? []) {
    if (s.taken.includes(k.id)) continue
    const d = Math.hypot(k.x - x, k.z - z)
    if (d <= bestD) { bestD = d; best = { kind: 'take', from: 'pickup', id: k.id, label: `Take ${k.item === 'plate' ? plateDef(k.plate ?? '').name : PICKUP_LABEL[k.item] ?? k.item}` } }
  }
  for (const k of s.drops) {
    const def = plateDef(k.plate)
    if (def.unwearable) continue
    const d = Math.hypot(k.x - x, k.z - z)
    if (d <= bestD) { bestD = d; best = { kind: 'take', from: 'drop', id: k.id, label: `Take ${def.name}` } }
  }
  if (best) return best
  // [MUS-1]
  const m = L.musters.find((q) => Math.hypot(q.x - x, q.z - z) <= T.muster.radius)
  if (m) return { kind: 'rest', id: m.id, label: `Rest at ${m.name}` }
  // [SALV-2] something carried that a bare zone can take
  const i = p.salvage.findIndex((c) => !p.plates[plateDef(c.plate).zone])
  if (i >= 0) { const def = plateDef(p.salvage[i].plate); return { kind: 'fit', plate: p.salvage[i].plate, zone: def.zone, index: i, label: `Field-fit ${def.name} (${ZONE_LABEL[def.zone]})` } }
  return null
}
