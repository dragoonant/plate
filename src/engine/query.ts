// [ARCH-7] Everything a client shows comes from here.
import type { Arc, Fighter, GameState, LoadTier, PlateState, StunKind, Tuning, Vec3, ZoneId } from './types.ts'
import { ZONES, ZONE_LABEL } from './types.ts'
import { getLevel, loadTier, resolveTuning } from './tuning.ts'
import { equipLoad, leadOnRight, zonePoint } from './engine.ts'
import { attackPhase, currentWeapon, plateState } from './combat.ts'
import { moveDef, plateDef } from './gear.ts'

const TIER_LABEL: Record<LoadTier, string> = { light: 'Light load', standard: 'Standard load', heavy: 'Heavy load', over: 'Overloaded' }

export interface PlateView { id: ZoneId; label: string; state: PlateState; name: string; pct: number }
const STUN_LABEL: Record<StunKind, string> = { stagger: 'Staggered', stumble: 'Stumbling', fumble: 'Fumbled', parried: 'Parried', guardBreak: 'Guard broken', floored: 'Floored', held: 'Held' }
/** [UI-7] One row per zone: what is worn there and how much of it is left. */
function plateViews(T: Tuning, f: Fighter): PlateView[] {
  return ZONES.map((z) => {
    const p = f.plates[z]
    return { id: z, label: ZONE_LABEL[z], state: plateState(T, p), name: p ? plateDef(p.id).name : 'Bare', pct: p ? Math.max(0, Math.min(1, p.integrity / p.max)) : 0 }
  })
}

export interface Hud {
  place: string
  hp: number
  hpMax: number
  /** never below 0: the bar's fill */
  stamina: number
  staminaMax: number
  /** stamina is at 0 or below, so no stamina action can start [STA-3] */
  spent: boolean
  loadTier: LoadTier
  loadLabel: string
  act: GameState['player']['act']
  dead: boolean
  /** seconds into the death fade, 0..1 */
  fade: number
  guarding: boolean
  stun: string | null
  weapon: string
  weaponClass: string
  stims: number
  stimsMax: number
  plates: PlateView[]
  sprinting: boolean
  invuln: boolean
  lock: null | { id: string; name: string; dist: number; kind: string; hp: number; hpMax: number; stance: number | null; stun: string | null; open: boolean; plates: PlateView[]; zone: ZoneId | null; zoneLabel: string; zones: { id: ZoneId; label: string; selected: boolean }[] }
  /** a Muster Point close enough to rest at [MUS-1] */
  prompt: null | { muster: string; name: string; lit: boolean }
  resting: null | { name: string; progress: number }
  lit: number
}

export interface SaveSummary { place: string; muster: string | null; rests: number; seconds: number }

export const query = {
  hud(s: GameState): Hud {
    const T = resolveTuning(s.setup)
    const L = getLevel(s.setup.levelId)
    const p = s.player
    const tier = loadTier(T, equipLoad(T, s))
    const w = currentWeapon(p)
    const t = p.lock ? s.targets.find((x) => x.id === p.lock!.id) ?? null : null
    const near = p.act === 'free' ? L.musters.find((m) => Math.hypot(m.x - p.pos.x, m.z - p.pos.z) <= T.muster.radius) ?? null : null
    const restAt = p.act === 'rest' ? L.musters.find((m) => m.id === s.respawn.muster) ?? null : null
    return {
      place: L.name,
      hp: Math.max(0, Math.ceil(p.hp)), hpMax: T.player.hpMax,
      stamina: Math.max(0, Math.round(p.stamina)), staminaMax: T.stamina.max, spent: p.stamina <= 0,
      loadTier: tier, loadLabel: TIER_LABEL[tier],
      act: p.act, sprinting: p.sprinting, invuln: p.invuln,
      dead: p.dead, fade: p.dead && p.actTicks > 0 ? p.actTick / p.actTicks : 0, guarding: p.guarding, stun: p.stun ? STUN_LABEL[p.stun.kind] : null,
      weapon: w ? w.name : 'Unarmed', weaponClass: w ? w.cls : '', stims: p.stims, stimsMax: T.stim.count, plates: plateViews(T, p),
      lock: p.lock && t
        ? {
            kind: t.kind, hp: Math.max(0, Math.ceil(t.hp)), hpMax: t.hpMax, stance: t.stanceMax > 0 ? Math.max(0, t.stance / t.stanceMax) : null,
            stun: t.stun ? STUN_LABEL[t.stun.kind] : null, open: !!t.stun && (t.stun.kind === 'parried' || t.stun.kind === 'guardBreak' || t.stun.kind === 'floored'), plates: plateViews(T, t),
            id: t.id, name: t.name, dist: Math.round(Math.hypot(t.pos.x - p.pos.x, t.pos.z - p.pos.z) * 10) / 10,
            zone: p.lock.zone, zoneLabel: p.lock.zone ? ZONE_LABEL[p.lock.zone] : 'No zone',
            zones: ZONES.map((z) => ({ id: z, label: ZONE_LABEL[z], selected: p.lock!.zone === z })),
          }
        : null,
      prompt: near ? { muster: near.id, name: near.name, lit: s.lit.includes(near.id) } : null,
      resting: restAt ? { name: restAt.name, progress: p.actTicks > 0 ? p.actTick / p.actTicks : 1 } : null,
      lit: s.lit.length,
    }
  },

  /** [ZONE-6] Where the reticle sits in the world, or null without a lock. */
  lockPoint(s: GameState): Vec3 | null {
    const p = s.player
    const t = p.lock ? s.targets.find((x) => x.id === p.lock!.id) : undefined
    return p.lock && t ? zonePoint(resolveTuning(s.setup), t, p.lock.zone) : null
  },

  /** [ZONE-4] For the HUD figure: is the locked target's lead arm on the camera's right? */
  leadOnRight(s: GameState, camYaw: number): boolean {
    const t = s.player.lock ? s.targets.find((x) => x.id === s.player.lock!.id) : undefined
    return t ? leadOnRight(t, camYaw) : false
  },

  /** [UI-8] What a figure needs to draw one fighter: its plates, what it holds, and where in its attack it is. */
  pose(s: GameState, f: Fighter): { act: Fighter['act']; actU: number; guarding: boolean; stun: StunKind | null; plates: Record<ZoneId, PlateState>; weapon: string; atk: null | { arc: Arc; phase: 'windup' | 'active' | 'recover'; u: number } } {
    const T = resolveTuning(s.setup)
    const a = f.atk
    const ph = a ? attackPhase(a) : 'windup'
    const w = currentWeapon(f)
    return {
      act: f.act, actU: f.actTicks > 0 ? f.actTick / f.actTicks : 0, guarding: f.guarding, stun: f.stun ? f.stun.kind : null,
      plates: Object.fromEntries(ZONES.map((z) => [z, plateState(T, f.plates[z])])) as Record<ZoneId, PlateState>,
      weapon: w ? w.cls : '',
      atk: a ? { arc: moveDef(a.move).arc, phase: ph, u: ph === 'windup' ? a.tick / a.windup : ph === 'active' ? (a.tick - a.windup) / a.active : (a.tick - a.windup - a.active) / a.recover } : null,
    }
  },

  /** [SAV-3] What the title says about a save. */
  saveSummary(s: GameState): SaveSummary {
    const T = resolveTuning(s.setup)
    const L = getLevel(s.setup.levelId)
    const m = L.musters.find((x) => x.id === s.respawn.muster)
    return { place: L.name, muster: m ? m.name : null, rests: s.stats.rests, seconds: Math.round(s.tick / T.sim.hz) }
  },
}
