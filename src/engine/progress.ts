// What the player's attributes, level and upgrades do [LVL-1..5, UPG-1..3]. Every number comes from tuning.
import type { AttrId, Plate, Player, Tuning } from './types.ts'
import { ATTRS } from './types.ts'
import { plateDef, weaponDef } from './gear.ts'

export const startAttrs = (T: Tuning): Record<AttrId, number> => Object.fromEntries(ATTRS.map((a) => [a, T.level.base])) as Record<AttrId, number>
const over = (T: Tuning, p: Player, a: AttrId): number => (p.attrs[a] ?? T.level.base) - T.level.base

/** [LVL-2] Vigor. */
export const hpMaxOf = (T: Tuning, p: Player): number => T.player.hpMax + over(T, p, 'vigor') * T.level.vigorHp
/** [LVL-2] Wind. */
export const staminaMaxOf = (T: Tuning, p: Player): number => T.stamina.max + over(T, p, 'wind') * T.level.windStamina
export const staminaRegenOf = (T: Tuning, p: Player): number => T.stamina.regenPerSec + over(T, p, 'wind') * T.level.windRegen
/** [LVL-3] Frame. */
export const capacityOf = (T: Tuning, p: Player): number => T.player.capacity + over(T, p, 'frame') * T.level.frameCapacity
export const poiseBaseOf = (T: Tuning, p: Player): number => T.poise.base + over(T, p, 'frame') * T.level.framePoise
/** [LVL-5] Grit: the share of flesh damage that still lands. */
export const fleshScaleOf = (T: Tuning, p: Player): number => Math.max(0.2, 1 - over(T, p, 'grit') * T.level.gritFlesh)
/** [LVL-5] Instinct. */
export const critScaleOf = (T: Tuning, p: Player): number => 1 + over(T, p, 'instinct') * T.level.instinctCrit
/** [LVL-5] Finesse shortens a field-fit. */
export const fitSecOf = (T: Tuning, p: Player): number => T.salvage.fitSec * Math.max(0.4, 1 - over(T, p, 'finesse') * T.salvage.finesseFit)

export const tierOf = (p: Player, id: string): number => p.tiers[id] ?? 0
/** [LVL-4, UPG-2] What a weapon's damage is multiplied by in this player's hands. */
export function weaponScaleOf(T: Tuning, p: Player, weaponId: string): number {
  const def = weaponDef(weaponId)
  let m = 1
  for (const a of ATTRS) {
    const grade = def.scale?.[a]
    if (grade) m += (T.level.grades[grade] ?? 0) * over(T, p, a) * T.level.scale
  }
  return m * Math.pow(T.upgrade.weaponMult, tierOf(p, weaponId))
}
/** [LVL-1] */
export const levelCost = (T: Tuning, level: number): number => Math.round(T.level.costBase * Math.pow(T.level.costGrowth, Math.max(0, level - 1)))

/** [UPG-3] A plate as this player wears it: an upgraded plate has more Integrity. `share` is how much of it is left. */
export function playerPlate(T: Tuning, p: Player | null, id: string, share = 1): Plate {
  const max = plateDef(id).integrity * (p ? Math.pow(T.upgrade.plateMult, tierOf(p, id)) * (p.wrecked.includes(id) ? T.upgrade.wreckedMult : 1) : 1) // [DEATH-6] a Wrecked plate is half the plate it was
  return { id, integrity: Math.max(1e-6, max * share), max }
}

/** Maxima follow the attributes; what is held is kept inside them. */
export function applyDerived(T: Tuning, p: Player): void {
  p.hpMax = hpMaxOf(T, p)
  p.staminaMax = staminaMaxOf(T, p)
  if (p.hp > p.hpMax) p.hp = p.hpMax
  if (p.stamina > p.staminaMax) p.stamina = p.staminaMax
}
