// [ARCH-7] Everything a client shows comes from here.
import type { GameState, LoadTier, Vec3, ZoneId } from './types.ts'
import { ZONES, ZONE_LABEL } from './types.ts'
import { getLevel, loadTier, resolveTuning, setupLoad } from './tuning.ts'
import { leadOnRight, zonePoint } from './engine.ts'

const TIER_LABEL: Record<LoadTier, string> = { light: 'Light load', standard: 'Standard load', heavy: 'Heavy load', over: 'Overloaded' }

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
  sprinting: boolean
  invuln: boolean
  lock: null | { id: string; name: string; dist: number; zone: ZoneId | null; zoneLabel: string; zones: { id: ZoneId; label: string; selected: boolean }[] }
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
    const tier = loadTier(T, setupLoad(T, s.setup))
    const t = p.lock ? s.targets.find((x) => x.id === p.lock!.id) ?? null : null
    const near = p.act === 'free' ? L.musters.find((m) => Math.hypot(m.x - p.pos.x, m.z - p.pos.z) <= T.muster.radius) ?? null : null
    const restAt = p.act === 'rest' ? L.musters.find((m) => m.id === s.respawn.muster) ?? null : null
    return {
      place: L.name,
      hp: Math.max(0, Math.round(p.hp)), hpMax: T.player.hpMax,
      stamina: Math.max(0, Math.round(p.stamina)), staminaMax: T.stamina.max, spent: p.stamina <= 0,
      loadTier: tier, loadLabel: TIER_LABEL[tier],
      act: p.act, sprinting: p.sprinting, invuln: p.invuln,
      lock: p.lock && t
        ? {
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

  /** [SAV-3] What the title says about a save. */
  saveSummary(s: GameState): SaveSummary {
    const T = resolveTuning(s.setup)
    const L = getLevel(s.setup.levelId)
    const m = L.musters.find((x) => x.id === s.respawn.muster)
    return { place: L.name, muster: m ? m.name : null, rests: s.stats.rests, seconds: Math.round(s.tick / T.sim.hz) }
  },
}
