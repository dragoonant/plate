// Choices made at a Muster Point's menu [CMD-1]. Pure: a refused command returns the state it was given.
import type { AttrId, Command, GameEvent, GameState, ZoneId } from './types.ts'
import { ATTRS, ZONES } from './types.ts'
import { getLevel, resolveTuning } from './tuning.ts'
import { plateDef, weaponDef, GEAR } from './gear.ts'
import { applyDerived, levelCost, playerPlate, poiseBaseOf, tierOf } from './progress.ts'
import { poiseMax } from './combat.ts'
import { refresh } from './engine.ts'

export interface CommandResult { state: GameState; events: GameEvent[]; ok: boolean; reason?: string }

/** Why a command cannot be done now, or null when it can [CMD-2]. */
export function commandRefusal(s: GameState, raw: unknown): string | null {
  const cmd = (raw && typeof raw === 'object' ? raw : {}) as Partial<Command> & Record<string, unknown>
  const T = resolveTuning(s.setup)
  const L = getLevel(s.setup.levelId)
  const p = s.player
  if (p.dead) return 'You are down'
  if (!p.atMuster) return 'Rest at a Muster Point first'
  switch (cmd.type) {
    case 'travel': {
      if (typeof cmd.to !== 'string' || !L.musters.some((m) => m.id === cmd.to)) return 'No such Muster Point'
      if (!s.lit.includes(cmd.to)) return 'That Muster Point is not lit'
      if (cmd.to === p.atMuster) return 'You are here'
      if (s.boss === 'fight') return 'Not during the fight'
      return null
    }
    case 'level': {
      if (!ATTRS.includes(cmd.attr as AttrId)) return 'No such attribute'
      if (p.attrs[cmd.attr as AttrId] >= T.level.cap) return 'At its cap'
      if (p.tally < levelCost(T, p.level)) return 'Not enough Tally'
      return null
    }
    case 'wear': return typeof cmd.plate === 'string' && p.armory.includes(cmd.plate) ? null : 'Not in the armory'
    case 'stow': return ZONES.includes(cmd.zone as ZoneId) && p.plates[cmd.zone as ZoneId] ? null : 'Nothing worn there'
    case 'split': {
      const total = p.split.stim + p.split.weld
      return typeof cmd.stim === 'number' && Number.isInteger(cmd.stim) && cmd.stim >= 0 && cmd.stim <= total ? null : 'Not a split of your canisters'
    }
    case 'upgrade': {
      const id = cmd.id
      if (typeof id !== 'string') return 'Nothing to work on'
      const isWeapon = p.weapons.includes(id)
      const isPlate = !isWeapon && id in GEAR.plates && (p.armory.includes(id) || ZONES.some((z) => p.plates[z]?.id === id))
      if (!isWeapon && !isPlate) return 'Nothing to work on'
      if (tierOf(p, id) >= T.upgrade.maxTier) return 'Already worked'
      if (isWeapon) { if (p.barStock < 1) return 'Needs Bar stock'; if (p.tally < T.upgrade.weaponTally) return 'Not enough Tally' }
      else if (p.rivets < 1) return 'Needs Rivet stock'
      return null
    }
    case 'reforge': {
      if (typeof cmd.plate !== 'string' || !p.wrecked.includes(cmd.plate)) return 'Not a wrecked plate'
      if (p.tally < T.upgrade.reforgeTally) return 'Not enough Tally'
      return null
    }
    default: return 'Unknown command'
  }
}

const removeOne = (list: string[], id: string): void => { const i = list.indexOf(id); if (i >= 0) list.splice(i, 1) }

/** [CMD-1] Apply one menu choice. Never throws; a refusal carries its reason. */
export function command(state: GameState, raw: unknown): CommandResult {
  const reason = commandRefusal(state, raw)
  if (reason) return { state, events: [], ok: false, reason }
  const cmd = raw as Command
  const s = structuredClone(state)
  const T = resolveTuning(s.setup)
  const L = getLevel(s.setup.levelId)
  const p = s.player
  const events: GameEvent[] = [{ type: 'command', what: cmd.type }]
  switch (cmd.type) {
    case 'travel': { // [TRAVEL-1] arriving is a rest at the other end
      const m = L.musters.find((q) => q.id === cmd.to)!
      p.pos = { x: m.x, z: m.z }; p.yaw = m.yaw; p.vel = { x: 0, z: 0 }
      p.lock = null
      s.respawn = { muster: m.id, x: m.x, z: m.z, yaw: m.yaw }
      refresh(T, L, s)
      p.atMuster = m.id
      s.stats.travels++; s.stats.rests++
      events.push({ type: 'rested', muster: m.id })
      break
    }
    case 'level': { // [LVL-1]
      p.tally -= levelCost(T, p.level)
      p.attrs[cmd.attr]++; p.level++; s.stats.levels++
      const before = p.hpMax
      applyDerived(T, p)
      p.hp += p.hpMax - before; p.stamina = p.staminaMax
      break
    }
    case 'wear': { // [SALV-6]
      const zone = plateDef(cmd.plate).zone
      removeOne(p.armory, cmd.plate)
      const was = p.plates[zone]
      if (was) p.armory.push(was.id)
      p.plates[zone] = playerPlate(T, p, cmd.plate)
      p.stowed = p.stowed.filter((z) => z !== zone)
      p.fitted = p.fitted.filter((f) => f.zone !== zone)
      break
    }
    case 'stow': {
      p.armory.push(p.plates[cmd.zone]!.id)
      p.plates[cmd.zone] = null
      if (!p.stowed.includes(cmd.zone)) p.stowed.push(cmd.zone)
      p.fitted = p.fitted.filter((f) => f.zone !== cmd.zone)
      break
    }
    case 'split': { // [WELD-4]
      const total = p.split.stim + p.split.weld
      p.split = { stim: cmd.stim, weld: total - cmd.stim }
      p.stims = p.split.stim; p.welds = p.split.weld
      if (p.item === 'weld' && p.split.weld === 0) p.item = 'stim'
      break
    }
    case 'upgrade': { // [UPG-1]
      if (p.weapons.includes(cmd.id)) { p.barStock--; p.tally -= T.upgrade.weaponTally; void weaponDef }
      else p.rivets--
      p.tiers[cmd.id] = tierOf(p, cmd.id) + 1
      for (const z of ZONES) { const pl = p.plates[z]; if (pl && pl.id === cmd.id) p.plates[z] = playerPlate(T, p, pl.id, pl.integrity / pl.max) }
      break
    }
    case 'reforge': { // [DEATH-7]
      p.tally -= T.upgrade.reforgeTally
      removeOne(p.wrecked, cmd.plate)
      for (const z of ZONES) { const pl = p.plates[z]; if (pl && pl.id === cmd.plate) p.plates[z] = playerPlate(T, p, pl.id, pl.integrity / pl.max) }
      break
    }
  }
  p.poise = poiseMax(T, p, poiseBaseOf(T, p))
  return { state: s, events, ok: true }
}
