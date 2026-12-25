// Enemy behaviour [AI-1..7, DUMMY-1..2]. Enemies use the same attacks, plates and hit resolution as the player.
import type { Enemy, LevelDef, Player } from './types.ts'
import { ZONES } from './types.ts'
import { rand } from './rng.ts'
import { enemyDef, kitDef, moveDef } from './gear.ts'
import { attackCost, kitPlates, poiseMax, startAttack, ticksOf } from './combat.ts'
import type { HitContext } from './combat.ts'
import { collide, tickAttack, tickStun } from './engine.ts'
import { fwdOf, rightOf, sightClear, turnToward, yawOf } from './geom.ts'

export function tickEnemy(ctx: HitContext, L: LevelDef, e: Enemy, p: Player): void {
  const { T, hz, s, events } = ctx
  if (e.dead) return
  const def = enemyDef(e.kind)
  const dt = 1 / hz
  e.ai.quiet++

  if (e.kind === 'dummy' || !def.ai) {
    // [DUMMY-2] left alone, the dummy's plates are hung back on it
    tickStun(e)
    if (e.ai.quiet === ticksOf(T.dummy.resetSec, hz) && ZONES.some((z) => !e.plates[z] || e.plates[z]!.integrity < e.plates[z]!.max)) {
      e.plates = kitPlates(kitDef(def.kit))
      e.hp = e.hpMax
      s.drops = s.drops.filter((d) => d.from !== e.id)
      events.push({ type: 'dummyReset', who: e.id })
    }
    return
  }
  const ai = def.ai
  const others = s.targets.filter((t) => t !== e && !t.dead)
  const bodies = p.dead ? others : [p, ...others]

  // recovery: stamina, poise, stance [STA-5, POISE-3, STANCE-1]
  if (e.staminaWait > 0) e.staminaWait--
  else if (e.stamina < e.staminaMax) e.stamina = Math.min(e.staminaMax, e.stamina + def.staminaRegen * (e.guarding ? T.guard.regenScale : 1) * dt)
  const pMax = poiseMax(T, e, def.poise)
  if (e.poiseWait > 0 && --e.poiseWait === 0) e.poise = pMax
  e.poise = Math.min(e.poise, pMax)
  if (e.stanceWait > 0 && --e.stanceWait === 0) e.stance = e.stanceMax

  if (tickStun(e)) return
  const dx = p.pos.x - e.pos.x, dz = p.pos.z - e.pos.z
  const dist = Math.hypot(dx, dz)
  const gap = dist - p.radius - e.radius

  if (e.act === 'attack' && e.atk) {
    tickAttack(ctx, L, e, { aim: p.dead ? null : p.pos, turnRate: def.turnRate, hold: false, foes: p.dead ? [] : [p], bodies })
    if (!e.atk && !e.stun) {
      // [AI-5] the next link of a chain follows at once if the player is still there
      const next = ai.combo[ai.combo.length - e.ai.chain]
      if (e.ai.chain > 0 && next && !p.dead && gap <= moveDef(next).reach && e.stamina > 0) {
        e.ai.chain--
        startAttack(T, hz, e, next, 'light', null, 0, null, events)
      } else { e.ai.chain = 0; e.ai.think = ticksOf(ai.restSec, hz) }
    }
    return
  }

  // ---- [AI-1, AI-2] notice, give up, go home
  const fromPost = Math.hypot(p.pos.x - e.post.x, p.pos.z - e.post.z)
  if (e.ai.mode !== 'fight' && !p.dead && dist <= ai.aggroRange && fromPost <= ai.leashRange && sightClear(L.solids, e.pos, p.pos, T.lock.eyeHeight)) {
    e.ai.mode = 'fight'; e.ai.think = ticksOf(ai.thinkSec, hz)
    events.push({ type: 'aggro', who: e.id })
  } else if (e.ai.mode === 'fight' && (p.dead || fromPost > ai.leashRange)) { e.ai.mode = 'return'; e.guarding = false }

  const walk = (wx: number, wz: number, speed: number) => {
    const len = Math.hypot(wx, wz)
    if (len < 1e-9) return
    e.pos.x += (wx / len) * speed * dt
    e.pos.z += (wz / len) * speed * dt
    collide(L, e.pos, e.radius, bodies)
  }

  if (e.ai.mode === 'post') { e.guarding = false; return }
  if (e.ai.mode === 'return') {
    const hx = e.post.x - e.pos.x, hz2 = e.post.z - e.pos.z
    if (Math.hypot(hx, hz2) < 0.15) { e.ai.mode = 'post'; e.yaw = e.post.yaw; return }
    e.yaw = turnToward(e.yaw, yawOf(hx, hz2), def.turnRate * dt)
    walk(hx, hz2, def.speed)
    return
  }

  // ---- fight [AI-3]
  e.yaw = turnToward(e.yaw, yawOf(dx, dz), def.turnRate * dt)
  if (e.guarding && e.stamina < 1) e.guarding = false
  // [AI-6] seeing a swing start, it may raise its shield
  if (!e.guarding && p.atk && p.atk.tick === 1 && e.stamina >= ai.guardMinStamina && rand(s.rng) < ai.blockReact) e.guarding = true
  // [AI-7] a player who stops to use a stim invites a lunge
  const punish = p.act === 'item' && p.actTick === 1 && gap >= ai.lungeMin && gap <= ai.lungeMax && rand(s.rng) < ai.punishHeal
  const can = (move: string) => e.stamina >= attackCost(T, e, moveDef(move)) * 0.5

  if (punish && can(ai.lunge)) { e.ai.chain = 0; startAttack(T, hz, e, ai.lunge, 'heavy', null, 0, null, events); return }
  if (e.ai.think > 0) e.ai.think--
  if (e.ai.think <= 0) {
    e.ai.think = ticksOf(ai.thinkSec, hz)
    const first = ai.combo[0]
    if (gap <= moveDef(first).reach - 0.2) { // [AI-4] in reach: a chain or the overhead
      const roll = rand(s.rng) * (ai.wCombo + ai.wHeavy)
      if (roll < ai.wCombo && can(first)) {
        e.ai.chain = rand(s.rng) < ai.chainChance ? ai.combo.length - 1 : 0
        startAttack(T, hz, e, first, 'light', null, 0, null, events)
        return
      }
      if (can(ai.heavy)) { e.ai.chain = 0; startAttack(T, hz, e, ai.heavy, 'heavy', null, 0, null, events); return }
    } else if (gap >= ai.lungeMin && gap <= ai.lungeMax && can(ai.lunge) && rand(s.rng) * (ai.wCombo + ai.wHeavy + ai.wLunge) < ai.wLunge) {
      e.ai.chain = 0
      startAttack(T, hz, e, ai.lunge, 'heavy', null, 0, null, events)
      return
    }
    e.guarding = e.shield !== null && e.stamina >= ai.guardMinStamina && rand(s.rng) < ai.guardChance
    if (rand(s.rng) < 0.3) e.ai.strafe = -e.ai.strafe
  }
  // it never circles outside its own reach: a player backed into a corner would otherwise be left alone for good
  if (gap > Math.min(ai.keepRange - p.radius - e.radius + 0.6, moveDef(ai.combo[0]).reach - 0.3)) walk(dx, dz, e.guarding ? Math.min(def.speed, T.guard.moveSpeed) : def.speed)
  else { const r = rightOf(e.yaw); walk(r.x * e.ai.strafe, r.z * e.ai.strafe, ai.strafeSpeed) }
  void fwdOf
}
