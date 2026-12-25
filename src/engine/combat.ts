// What the player and every enemy share: plates, poise, attacks and the resolution of a hit (spec sections 16-23).
import type { ShieldDef, Attack, DamageType, Drop, Fighter, GameEvent, GameState, HitReport, KitDef, MoveDef, Plate, PlateState, StunKind, Tuning, ZoneId } from './types.ts'
import { DAMAGE_TYPES, ZONES } from './types.ts'
import { moveDef, plateDef, shieldDef, weaponDef } from './gear.ts'
import { fwdOf, pushOut, rightOf, wrapAngle, yawOf } from './geom.ts'
import { getLevel, levelWith } from './tuning.ts'
import { critScaleOf, fleshScaleOf, weaponScaleOf } from './progress.ts'

export const ticksOf = (sec: number, hz: number): number => Math.max(1, Math.round(sec * hz))
const deg = (rad: number) => (Math.abs(rad) * 180) / Math.PI

/** [PLATE-1] A fresh set of plates from a kit. */
export function kitPlates(kit: KitDef): Record<ZoneId, Plate | null> {
  const out = {} as Record<ZoneId, Plate | null>
  for (const z of ZONES) {
    const id = kit.plates[z]
    out[z] = id ? { id, integrity: plateDef(id).integrity, max: plateDef(id).integrity } : null
  }
  return out
}

/** [PLATE-3] */
export function plateState(T: Tuning, plate: Plate | null): PlateState {
  if (!plate) return 'exposed'
  return plate.integrity <= plate.max * T.plate.crackAt ? 'cracked' : 'intact'
}

/** [LOAD-3] Worn and carried weight. */
export function wornWeight(f: Fighter): number {
  let w = 0
  for (const z of ZONES) { const p = f.plates[z]; if (p) w += plateDef(p.id).weight }
  for (const id of f.weapons) w += weaponDef(id).weight
  const sh = shieldDef(f.shield)
  if (sh) w += sh.weight
  return w
}

/** [POISE-1] The poise pool's size: a base plus worn plates, cracked plates giving part, less with the torso exposed. */
export function poiseMax(T: Tuning, f: Fighter, base: number): number {
  let v = base
  for (const z of ZONES) {
    const p = f.plates[z]
    if (p) v += plateDef(p.id).poise * (plateState(T, p) === 'cracked' ? T.plate.crackedPoise : 1)
  }
  return f.plates.torso ? v : v * T.exposed.torsoPoise
}

/** A new fighter's shared fields. */
export function newFighter(T: Tuning, id: string, kit: KitDef, o: { x: number; z: number; yaw: number; radius: number; hp: number; stamina: number; poiseBase: number; stance: number }): Fighter {
  const k = kit
  const f: Fighter = {
    id, pos: { x: o.x, z: o.z }, yaw: o.yaw, radius: o.radius,
    hp: o.hp, hpMax: o.hp, stamina: o.stamina, staminaMax: o.stamina, staminaWait: 0,
    poise: 0, poiseWait: 0, stanceMax: o.stance, stance: o.stance, stanceWait: 0,
    plates: kitPlates(k), weapons: [...k.weapons], weapon: 0, shield: k.shield,
    guarding: false, blockTick: -1, atk: null, stun: null,
    act: 'free', actTick: 0, actTicks: 0, invuln: false, dead: false,
  }
  f.poise = poiseMax(T, f, o.poiseBase)
  return f
}

export const currentWeapon = (f: Fighter) => (f.weapons.length ? weaponDef(f.weapons[f.weapon] ?? f.weapons[0]) : null)

/** [ATK-2] What an attack costs, more with the lead arm exposed [EXP-3]. */
export const attackCost = (T: Tuning, f: Fighter, move: MoveDef): number => move.stamina * (f.plates.leadArm ? 1 : T.exposed.leadArmCost)

/** [ATK-1] Begin a move. The caller has checked that the fighter is free to and can pay. */
export function startAttack(T: Tuning, hz: number, f: Fighter, moveId: string, kind: Attack['kind'], zone: ZoneId | null, chain: number, victim: string | null, events: GameEvent[]): void {
  const m = moveDef(moveId)
  const slow = zone !== null && kind !== 'crit' ? T.attack.zoneAimSlow : 1 // [ATK-5]
  f.atk = {
    move: moveId, kind, tick: 0,
    windup: ticksOf(m.windupSec * slow, hz), active: ticksOf(m.activeSec, hz), recover: ticksOf(m.recoverSec, hz), cancel: Math.round(m.cancelSec * hz),
    charge: 0, zone, struck: [], chain, victim,
  }
  f.act = 'attack'; f.actTick = 0; f.actTicks = f.atk.windup + f.atk.active + f.atk.recover
  f.guarding = false
  f.invuln = kind === 'crit' // [CRIT-4]
  f.stamina -= attackCost(T, f, m)
  f.staminaWait = ticksOf(T.stamina.regenDelaySec, hz)
  events.push({ type: 'swing', who: f.id, move: moveId, kind })
}

export type Phase = 'windup' | 'active' | 'recover'
export const attackPhase = (a: Attack): Phase => (a.tick < a.windup ? 'windup' : a.tick < a.windup + a.active ? 'active' : 'recover')
/** May this attack be cut short by a dodge or the next attack? [ATK-4] */
export const canCancel = (a: Attack): boolean => a.tick >= a.windup + a.active + a.cancel

/** [STUN-1] Put a fighter out of action. A longer stun replaces a shorter one; nothing stuns the dead. */
export function stun(hz: number, f: Fighter, kind: StunKind, sec: number, events: GameEvent[]): void {
  if (f.dead) return
  const ticks = ticksOf(sec, hz)
  if (f.stun && f.stun.ticks >= ticks && f.stun.kind !== 'held') return
  f.stun = { kind, ticks }
  f.atk = null
  f.act = 'stun'; f.actTick = 0; f.actTicks = ticks
  f.guarding = false
  f.invuln = false
  events.push({ type: 'stun', who: f.id, kind })
}

/** [HIT-2] The zone an unaimed move lands on. */
export function naturalZone(T: Tuning, a: Fighter, d: Fighter, move: MoveDef): ZoneId {
  if (move.arc === 'overhead') return 'head'
  if (move.arc === 'sweep') return 'legs'
  if (move.arc === 'thrust') return 'torso'
  // a horizontal swing comes round from the attacker's weapon side and meets the arm on that side first
  const ar = rightOf(a.yaw), dr = rightOf(d.yaw)
  const lead = { x: d.pos.x + dr.x * T.dummy.armX, z: d.pos.z + dr.z * T.dummy.armX }
  const off = { x: d.pos.x - dr.x * T.dummy.armX, z: d.pos.z - dr.z * T.dummy.armX }
  return lead.x * ar.x + lead.z * ar.z >= off.x * ar.x + off.z * ar.z ? 'leadArm' : 'offArm'
}

/** Is `from` inside the arc of `halfDeg` either side of f's facing? */
export function facing(f: Fighter, from: { x: number; z: number }, halfDeg: number): boolean {
  const dx = from.x - f.pos.x, dz = from.z - f.pos.z
  if (dx * dx + dz * dz < 1e-9) return true
  return deg(wrapAngle(yawOf(dx, dz) - f.yaw)) <= halfDeg
}

/** [GUARD-6] What a fighter guards with: a two-handed weapon in hand, else the shield. */
export function guardOf(f: Fighter): ShieldDef | null {
  const w = f.weapons[f.weapon]
  return (w ? weaponDef(w).guard : undefined) ?? shieldDef(f.shield)
}
/** [GUARD-2] Guard Stability, percent, less with the off arm exposed [EXP-4]. */
export function guardStability(T: Tuning, f: Fighter): number {
  const sh = guardOf(f)
  return sh ? sh.stability * (f.plates.offArm ? 1 : T.exposed.offArmStability) : 0
}
/** [PARRY-2] The parry window in ticks, shorter with the off arm exposed [EXP-4]. */
export function parryWindow(T: Tuning, hz: number, f: Fighter): number {
  const sh = guardOf(f)
  return sh ? ticksOf(sh.parryWindowSec * (f.plates.offArm ? 1 : T.exposed.offArmParry), hz) : 0
}

export interface HitContext { T: Tuning; hz: number; s: GameState; events: GameEvent[]; poiseBase: (f: Fighter) => number }

/** [PLATE-5] A plate leaves the body and lies where it fell. */
function shear(ctx: HitContext, a: Fighter, d: Fighter, zone: ZoneId): void {
  const plate = d.plates[zone]!
  const away = fwdOf(yawOf(d.pos.x - a.pos.x, d.pos.z - a.pos.z) + (ctx.s.drops.length % 2 ? 0.6 : -0.6))
  // it slides from the body to where it lies and stops at walls: a plate never lies inside a solid or beyond one
  const L = levelWith(getLevel(ctx.s.setup.levelId), ctx.s.doors), at = { x: d.pos.x, z: d.pos.z }, steps = Math.max(1, Math.ceil(ctx.T.plate.dropDist / 0.15)), R = 0.3
  for (let i = 0; i < steps; i++) {
    at.x += (away.x * ctx.T.plate.dropDist) / steps; at.z += (away.z * ctx.T.plate.dropDist) / steps
    for (let k = 0; k < 4; k++) { let moved = false; for (const sol of L.solids) if (pushOut(sol, at, R)) moved = true; if (!moved) break } // a corner pushes twice
    at.x = Math.min(L.bounds.x1 - R, Math.max(L.bounds.x0 + R, at.x)); at.z = Math.min(L.bounds.z1 - R, Math.max(L.bounds.z0 + R, at.z))
  }
  const drop: Drop = { id: `drop-${ctx.s.tick}-${d.id}-${zone}`, plate: plate.id, zone, from: d.id, x: at.x, z: at.z, yaw: d.yaw + ctx.s.drops.length, lives: d.id === 'player' ? 1 : 0 }
  if (d.id === 'player') ctx.s.player.fitted = ctx.s.player.fitted.filter((f) => f.zone !== zone)
  ctx.s.drops.push(drop)
  d.plates[zone] = null
  d.poise = Math.min(d.poise, poiseMax(ctx.T, d, ctx.poiseBase(d)))
  ctx.events.push({ type: 'shear', who: d.id, zone, drop: drop.id })
}

/**
 * [HIT-1..9] One strike of `a`'s current attack on `d`. Returns false when the defender was invulnerable, so the
 * swing may still catch them on a later tick.
 */
export function resolveHit(ctx: HitContext, a: Fighter, d: Fighter): boolean {
  const { T, hz, s, events } = ctx
  const atk = a.atk!
  const move = moveDef(atk.move)
  const weapon = currentWeapon(a)
  if (!weapon || d.dead) return true
  const crit = atk.kind === 'crit'
  if (d.invuln && !crit) { events.push({ type: 'dodged', who: d.id, from: a.id }); return false } // [DOD-3]
  const front = facing(d, a.pos, T.guard.arcDeg)

  // [PARRY-3] a strike that lands inside the window is turned
  if (!crit && d.act === 'parry' && front && move.parryable) {
    const start = Math.round(T.parry.startSec * hz)
    if (d.actTick >= start && d.actTick < start + parryWindow(T, hz, d)) {
      d.act = 'free'; d.actTick = 0; d.actTicks = 0
      events.push({ type: 'parry', who: d.id, from: a.id })
      stun(hz, a, 'parried', T.parry.stunSec, events)
      return true
    }
  }

  // [HIT-3] damage offered, by type
  const chargeMult = atk.kind === 'heavy' && atk.charge > 0 ? 1 + (T.attack.chargeMult - 1) * Math.min(1, atk.charge / ticksOf(T.attack.chargeSec, hz)) : 1
  const mine = a.id === 'player' ? s.player : null
  const critMult = (crit ? weapon.crit * T.crit.mult * (mine ? critScaleOf(T, mine) : 1) : 1) * (mine ? weaponScaleOf(T, mine, mine.weapons[mine.weapon] ?? '') : 1) // [LVL-4, UPG-2]
  const fleshScale = d.id === 'player' ? fleshScaleOf(T, s.player) : 1 // [LVL-5]
  const counterHit = d.act === 'attack' && d.atk !== null && d.atk.tick < d.atk.windup + d.atk.active // [HIT-8]
  const raw: Partial<Record<DamageType, number>> = {}
  let total = 0
  for (const t of DAMAGE_TYPES) {
    const base = weapon.damage[t]
    if (!base) continue
    const v = base * move.mult * chargeMult * critMult * (t === 'pierce' && counterHit ? T.dtype.pierceCounter : 1)
    raw[t] = v
    total += v
  }
  const zone: ZoneId = atk.zone ?? (crit ? 'torso' : naturalZone(T, a, d, move)) // [HIT-2]
  const report: HitReport = {
    from: a.id, to: d.id, move: atk.move, zone, blocked: false, crit, raw,
    plateBefore: plateState(T, d.plates[zone]), plateAfter: plateState(T, d.plates[zone]),
    plateDamage: 0, flesh: 0, poise: 0, stance: 0, guardStamina: 0, killed: false,
  }
  const sh = guardOf(d)

  if (!crit && d.guarding && front && sh) {
    // [GUARD-1..3] the shield takes it: plates are untouched, some damage leaks through, stamina pays
    report.blocked = true
    for (const t of DAMAGE_TYPES) report.flesh += (raw[t] ?? 0) * (1 - sh.absorb[t])
    report.flesh *= fleshScale
    report.guardStamina = move.guardStamina * (1 - guardStability(T, d) / 100)
    d.stamina -= report.guardStamina
    d.staminaWait = ticksOf(T.stamina.regenDelaySec, hz)
    d.blockTick = s.tick
    d.hp -= report.flesh
    if (d.stamina <= 0 && d.hp > 0) { // [GUARD-4]
      d.stamina = 0
      events.push({ type: 'guardBreak', who: d.id })
      stun(hz, d, 'guardBreak', T.guard.breakSec, events)
    }
  } else {
    const plate = d.plates[zone]
    if (plate) {
      // [HIT-4] split by Absorption; the absorbed part, less Hardness, comes off Integrity
      const def = plateDef(plate.id)
      const cracked = report.plateBefore === 'cracked'
      let intoPlate = 0
      for (const t of DAMAGE_TYPES) {
        const v = raw[t] ?? 0
        if (!v) continue
        const absorb = def.absorb[t] * (cracked ? T.plate.crackedAbsorb : 1)
        if (t === 'blunt') { intoPlate += v * absorb * T.dtype.bluntPlate; report.flesh += v * (1 - absorb) * T.dtype.bluntFlesh }
        else if (t === 'slash') { intoPlate += v * absorb * T.dtype.slashPlate; report.flesh += v * (1 - absorb) * T.dtype.slashFlesh }
        else { // pierce: a share always goes through [DT-3]
          const through = v * T.dtype.pierceBypass, rest = v - through
          intoPlate += rest * absorb * T.dtype.piercePlate
          report.flesh += (through + rest * (1 - absorb)) * T.dtype.pierceFlesh
        }
      }
      const hardness = def.hardness * (1 - T.dtype.bluntHardnessIgnore * (total > 0 ? (raw.blunt ?? 0) / total : 0)) // [DT-1]
      report.plateDamage = Math.min(plate.integrity, Math.max(0, intoPlate - hardness) * (crit ? T.plate.critIntegrity : 1)) // [CRIT-3]
      plate.integrity -= report.plateDamage
      if (plate.integrity <= 1e-9) { // [PLATE-5]
        shear(ctx, a, d, zone)
        report.plateAfter = 'exposed'
      } else {
        report.plateAfter = plateState(T, plate)
        if (report.plateAfter === 'cracked' && report.plateBefore === 'intact') { // [PLATE-4]
          d.poise = Math.min(d.poise, poiseMax(T, d, ctx.poiseBase(d)))
          events.push({ type: 'crack', who: d.id, zone })
        }
      }
    } else {
      // [HIT-5] bare: everything reaches flesh
      for (const t of DAMAGE_TYPES) report.flesh += (raw[t] ?? 0) * (t === 'blunt' ? T.dtype.bluntFlesh : t === 'slash' ? T.dtype.slashFlesh : T.dtype.pierceFlesh)
      if (zone === 'head') report.flesh *= T.exposed.headCrit // [EXP-1]
    }
    report.flesh *= fleshScale
    d.hp -= report.flesh

    const exposedBefore = report.plateBefore === 'exposed'
    const armoured = d.act === 'attack' && d.atk !== null && attackPhase(d.atk) === 'active' ? moveDef(d.atk.move).hyper : 1 // [POISE-4]
    // [HIT-6] poise
    report.poise = move.poise * (atk.kind === 'heavy' && atk.charge > 0 ? chargeMult : 1) / Math.max(1, armoured)
    d.poise -= report.poise
    d.poiseWait = ticksOf(T.poise.resetSec, hz)
    // [STANCE-2]
    if (d.stanceMax > 0) {
      report.stance = move.stance * (exposedBefore ? T.stance.exposedMult : 1)
      d.stance = Math.max(0, d.stance - report.stance)
      d.stanceWait = ticksOf(T.stance.resetSec, hz)
    }
    if (d.hp > 0) {
      const charging = d.act === 'attack' && d.atk !== null && d.atk.kind === 'heavy' && d.atk.charge > 0
      if (d.stanceMax > 0 && d.stance <= 0) { // [STANCE-3]
        d.stance = d.stanceMax
        stun(hz, d, 'floored', T.stance.flooredSec, events)
      } else if (d.poise <= 0) { // [POISE-2]
        d.poise = poiseMax(T, d, ctx.poiseBase(d))
        stun(hz, d, 'stagger', T.poise.staggerSec, events)
      } else if (exposedBefore && zone === 'leadArm' && charging) stun(hz, d, 'fumble', T.exposed.fumbleSec, events) // [EXP-3]
      else if (exposedBefore && zone === 'legs' && armoured <= 1 && !d.stun) stun(hz, d, 'stumble', T.exposed.legsStumbleSec, events) // [EXP-5]
    }
  }

  if (d.hp <= 0) { d.hp = 0; report.killed = true }
  events.push({ type: 'hit', ...report })
  return true
}

/** [ATK-7] Who a strike reaches this tick: inside the move's reach and arc, and not yet struck by this swing. */
export function inStrike(a: Fighter, d: Fighter, move: MoveDef): boolean {
  if (d.dead || a.atk!.struck.includes(d.id)) return false
  const dist = Math.hypot(d.pos.x - a.pos.x, d.pos.z - a.pos.z)
  if (dist - d.radius > move.reach) return false
  return facing(a, d.pos, move.arcDeg / 2)
}
