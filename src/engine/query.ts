// [ARCH-7] Everything a client shows comes from here.
import type { Arc, AttrId, Command, Enemy, Fighter, GameState, LoadTier, PlateState, StunKind, Tuning, Vec3, ZoneId } from './types.ts'
import { ATTRS, ATTR_LABEL, ZONES, ZONE_LABEL } from './types.ts'
import { areaName, getLevel, loadTier, resolveTuning } from './tuning.ts'
import { contextAt } from './context.ts'
import type { Context } from './context.ts'
import { commandRefusal } from './command.ts'
import { capacityOf, hpMaxOf, levelCost, staminaMaxOf, tierOf, weaponScaleOf } from './progress.ts'
import { wornWeight } from './combat.ts'
import { enemyDef, weaponDef } from './gear.ts'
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
  /** what the context button does here [CTX-1] */
  context: Context | null
  tally: number
  level: number
  /** the canister the item button uses, and how many of it are left [WELD-3] */
  item: { kind: 'stim' | 'weld'; label: string; left: number; max: number }
  welds: number
  /** plates carried, not worn */
  salvage: number
  fitting: null | { name: string; progress: number }
  /** the Muster Point whose menu is open [MUS-5] */
  atMuster: string | null
  boss: null | { name: string; hp: number; hpMax: number; wall: number }
  /** Tally lying in a locker tag */
  tag: number
  /** foes that have noticed the player */
  hunted: number
}

export interface MusterMenu {
  id: string
  name: string
  tally: number
  level: number
  cost: number
  canLevel: boolean
  rivets: number
  barStock: number
  load: string
  attrs: { id: AttrId; label: string; value: number; does: string; can: boolean }[]
  travel: { id: string; name: string; here: boolean; can: boolean }[]
  worn: { zone: ZoneId; zoneLabel: string; plate: string | null; name: string; tier: number; canUpgrade: boolean; why: string }[]
  armory: { plate: string; name: string; zoneLabel: string; weight: number; integrity: number }[]
  wrecked: { plate: string; name: string; can: boolean; why: string; cost: string }[]
  weapons: { id: string; name: string; tier: number; scale: string; mult: number; can: boolean; why: string; cost: string }[]
  split: { stim: number; weld: number; total: number }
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
      place: areaName(L, p.pos.x, p.pos.z),
      hp: Math.max(0, Math.ceil(p.hp)), hpMax: Math.round(hpMaxOf(T, p)),
      stamina: Math.max(0, Math.round(p.stamina)), staminaMax: Math.round(staminaMaxOf(T, p)), spent: p.stamina <= 0,
      loadTier: tier, loadLabel: TIER_LABEL[tier],
      act: p.act, sprinting: p.sprinting, invuln: p.invuln,
      dead: p.dead, fade: p.dead && p.actTicks > 0 ? p.actTick / p.actTicks : 0, guarding: p.guarding, stun: p.stun ? STUN_LABEL[p.stun.kind] : null,
      weapon: w ? w.name : 'Unarmed', weaponClass: w ? w.cls : '', stims: p.stims, stimsMax: p.split.stim, plates: plateViews(T, p),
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
      context: contextAt(T, L, s),
      tally: p.tally, level: p.level,
      item: p.item === 'weld' ? { kind: 'weld', label: 'Weld', left: p.welds, max: p.split.weld } : { kind: 'stim', label: 'Stim', left: p.stims, max: p.split.stim },
      welds: p.welds, salvage: p.salvage.length,
      fitting: p.fitting ? { name: plateDef(p.fitting.plate).name, progress: p.actTicks > 0 ? p.actTick / p.actTicks : 0 } : null,
      atMuster: p.atMuster,
      boss: (() => {
        if (s.boss !== 'fight' || !L.arena) return null
        const b = s.targets.find((x) => x.id === L.arena!.boss)
        return b ? { name: b.name, hp: Math.max(0, Math.ceil(b.hp)), hpMax: b.hpMax, wall: s.targets.filter((x) => x !== b && !x.dead && x.pack === b.pack).length } : null
      })(),
      tag: s.tag ? s.tag.tally : 0,
      hunted: s.targets.filter((x) => !x.dead && x.ai.mode === 'fight').length,
    }
  },

  /** [MENU-1] Everything the Muster Point's menu shows, and whether each choice can be made; null away from one. */
  muster(s: GameState): MusterMenu | null {
    const T = resolveTuning(s.setup)
    const L = getLevel(s.setup.levelId)
    const p = s.player
    const m = L.musters.find((q) => q.id === p.atMuster)
    if (!m || p.dead) return null
    const can = (c: Command): string => commandRefusal(s, c) ?? ''
    const DOES: Record<AttrId, string> = {
      vigor: `Health ${Math.round(hpMaxOf(T, p))}`, wind: `Stamina ${Math.round(staminaMaxOf(T, p))}`, frame: `Carry ${Math.round(capacityOf(T, p))}`,
      might: 'Maul and baton damage', finesse: 'Blade damage, faster field-fit', circuit: 'No use in this build', grit: 'Less flesh damage', instinct: 'Critical damage',
    }
    const scaleText = (id: string): string => { const sc = weaponDef(id).scale ?? {}; return ATTRS.filter((a) => sc[a]).map((a) => `${ATTR_LABEL[a]} ${sc[a]}`).join(', ') || 'No scaling' }
    return {
      id: m.id, name: m.name, tally: p.tally, level: p.level, cost: levelCost(T, p.level), canLevel: p.tally >= levelCost(T, p.level),
      rivets: p.rivets, barStock: p.barStock,
      load: `${Math.round(wornWeight(p) * 10) / 10} of ${Math.round(capacityOf(T, p))}`,
      attrs: ATTRS.map((a) => ({ id: a, label: ATTR_LABEL[a], value: p.attrs[a], does: DOES[a], can: can({ type: 'level', attr: a }) === '' })),
      travel: L.musters.filter((q) => s.lit.includes(q.id)).map((q) => ({ id: q.id, name: q.name, here: q.id === m.id, can: can({ type: 'travel', to: q.id }) === '' })),
      worn: ZONES.map((z) => {
        const pl = p.plates[z]
        const why = pl ? can({ type: 'upgrade', id: pl.id }) : 'Bare'
        return { zone: z, zoneLabel: ZONE_LABEL[z], plate: pl ? pl.id : null, name: pl ? plateDef(pl.id).name : 'Bare', tier: pl ? tierOf(p, pl.id) : 0, canUpgrade: why === '', why }
      }),
      armory: p.armory.map((id) => ({ plate: id, name: plateDef(id).name, zoneLabel: ZONE_LABEL[plateDef(id).zone], weight: plateDef(id).weight, integrity: plateDef(id).integrity })),
      wrecked: p.wrecked.map((id) => { const why = can({ type: 'reforge', plate: id }); return { plate: id, name: plateDef(id).name, can: why === '', why, cost: `${T.upgrade.reforgeTally} Tally` } }),
      weapons: p.weapons.map((id) => { const why = can({ type: 'upgrade', id }); return { id, name: weaponDef(id).name, tier: tierOf(p, id), scale: scaleText(id), mult: Math.round(weaponScaleOf(T, p, id) * 100) / 100, can: why === '', why, cost: `${T.upgrade.weaponTally} Tally, 1 Bar stock` } }),
      split: { stim: p.split.stim, weld: p.split.weld, total: p.split.stim + p.split.weld },
    }
  },

  /** [UI-10] What the client draws that is not a fighter: doors, things to take, the tag, bolts. */
  scene(s: GameState): { open: string[]; pickups: string[]; tag: { x: number; z: number } | null; shots: { id: string; x: number; z: number; yaw: number }[]; boss: GameState['boss'] } {
    const L = getLevel(s.setup.levelId)
    return {
      open: [...s.doors], pickups: (L.pickups ?? []).filter((k) => !s.taken.includes(k.id)).map((k) => k.id),
      tag: s.tag ? { x: s.tag.x, z: s.tag.z } : null,
      shots: s.shots.map((b) => ({ id: b.id, x: b.x, z: b.z, yaw: Math.atan2(b.dx, b.dz) })), boss: s.boss,
    }
  },

  /** [UI-11] How a kind of enemy is drawn. */
  look(kind: string): { figure: string; scale: number; tint: string | null; weapon: string | null; shield: string | null } {
    const l = enemyDef(kind).look
    return { figure: l?.figure ?? 'enforcer', scale: l?.scale ?? 1, tint: l?.tint ?? null, weapon: l?.weapon ?? null, shield: l?.shield ?? null }
  },

  /** [ZONE-6] Where the reticle sits in the world, or null without a lock. */
  lockPoint(s: GameState): Vec3 | null {
    const p = s.player
    const t = p.lock ? s.targets.find((x) => x.id === p.lock!.id) : undefined
    return p.lock && t ? zonePoint(resolveTuning(s.setup), t, p.lock.zone) : null // a hound's zones sit low
  },

  /** [ZONE-4] For the HUD figure: is the locked target's lead arm on the camera's right? */
  leadOnRight(s: GameState, camYaw: number): boolean {
    const t = s.player.lock ? s.targets.find((x) => x.id === s.player.lock!.id) : undefined
    return t ? leadOnRight(t, camYaw) : false
  },

  /** [UI-8] What a figure needs to draw one fighter: its plates, what it holds, and where in its attack it is. */
  pose(s: GameState, f: Fighter): { act: Fighter['act']; actU: number; guarding: boolean; stun: StunKind | null; plates: Record<ZoneId, PlateState>; plateTints: Record<ZoneId, string | null>; shield: string | null; aiming: boolean; weapon: string; atk: null | { arc: Arc; phase: 'windup' | 'active' | 'recover'; u: number } } {
    const T = resolveTuning(s.setup)
    const a = f.atk
    const ph = a ? attackPhase(a) : 'windup'
    const w = currentWeapon(f)
    return {
      act: f.act, actU: f.actTicks > 0 ? f.actTick / f.actTicks : 0, guarding: f.guarding, stun: f.stun ? f.stun.kind : null,
      plates: Object.fromEntries(ZONES.map((z) => [z, plateState(T, f.plates[z])])) as Record<ZoneId, PlateState>,
      plateTints: Object.fromEntries(ZONES.map((z) => [z, f.plates[z] ? plateDef(f.plates[z]!.id).tint ?? null : null])) as Record<ZoneId, string | null>,
      shield: f.shield,
      aiming: 'ai' in f && (f as Enemy).ai.aim > 0,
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
