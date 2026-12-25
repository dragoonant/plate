// The duty-card HUD [UI-2, UI-6]. It shows what query.hud says and does no rules maths. Text nodes are only touched
// when their value changes.
import type { Hud } from '../engine/query.ts'
import type { ZoneId } from '../engine/types.ts'

const HINTS: Record<'pad' | 'keys' | 'touch', [string, string][]> = {
  touch: [], // the controls are on the screen and labelled
  pad: [['L stick', 'Move'], ['RB / RT', 'Light, heavy'], ['LB / LT', 'Guard, parry'], ['B', 'Roll · hold: sprint'], ['R3', 'Lock on, let go'], ['R stick', 'Zone, when locked'], ['X', 'Use canister'], ['D-pad', 'Right: weapon · left: canister'], ['Y', 'Next target'], ['A', 'Rest, open, take, fit']],
  keys: [['W A S D', 'Move'], ['LMB / F', 'Light, heavy'], ['RMB / C', 'Guard, parry'], ['Space', 'Roll · hold: sprint'], ['Q', 'Lock on, let go'], ['Arrows', 'Zone, when locked'], ['R', 'Use canister'], ['X / T', 'Weapon, canister'], ['Z', 'Next target'], ['E', 'Rest, open, take, fit']],
}

export interface HudView {
  update(h: Hud, leadRight: boolean, device: 'pad' | 'keys' | 'touch'): void
  /** a stamped slip that stays for `sec` seconds of HUD time */
  slip(text: string, ok: boolean, sec?: number): void
  tick(dt: number): void
  /** screen position of the reticle in CSS pixels, or null to hide it */
  reticle(at: { x: number; y: number } | null, zoned: boolean): void
  show(on: boolean): void
}

export function createHud(root: HTMLElement): HudView {
  const q = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!
  const place = q('#place'), target = q('#target'), prompt = q('#prompt'), slipEl = q('#slip'), reticle = q('#reticle')
  const hpFill = q('[data-hp-fill]'), stFill = q('[data-st-fill]'), hp = q('[data-hp]'), st = q('[data-st]'), load = q('[data-load]'), act = q('[data-act]')
  const tName = q('[data-name]'), tDist = q('[data-dist]'), tZone = q('[data-zone-label]')
  const cells = { head: q('[data-zone="head"]'), torso: q('[data-zone="torso"]'), legs: q('[data-zone="legs"]'), left: q('[data-zone="left"]'), right: q('[data-zone="right"]') }
  const tHp = q('[data-t-hp-fill]'), tStanceRow = q('[data-t-stance-row]'), tStance = q('[data-t-stance-fill]'), tState = q('[data-t-state]')
  const weapon = q('[data-weapon]'), stims = q('[data-stims]'), touchStims = q('[data-touch-stims]'), fallen = q('#fallen')
  const pips = Object.fromEntries([...root.querySelectorAll<HTMLElement>('[data-p]')].map((el) => [el.dataset.p!, el])) as Record<ZoneId, HTMLElement>
  const paint = (el: HTMLElement, state: string) => { el.classList.toggle('cracked', state === 'cracked'); el.classList.toggle('bare', state === 'exposed') }
  const tally = q('[data-tally]'), carry = q('[data-carry]'), touchItem = q('[data-touch-item]'), touchOther = q('[data-touch-other]')
  const boss = q('#boss'), bossName = q('[data-boss-name]'), bossWall = q('[data-boss-wall]'), bossFill = q('[data-boss-fill]')
  const pKey = q('[data-key]'), pText = q('[data-text]'), hints = q('[data-hints]')
  const last = new Map<HTMLElement, string>()
  const text = (el: HTMLElement, v: string) => { if (last.get(el) !== v) { last.set(el, v); el.textContent = v } }
  let hintsFor = ''
  let slipLeft = 0

  return {
    show(on) { root.hidden = !on },
    update(h, leadRight, device) {
      text(place, h.place)
      text(hp, `${h.hp} / ${h.hpMax}`)
      text(st, `${h.stamina} / ${h.staminaMax}`)
      hpFill.style.transform = `scaleX(${h.hpMax > 0 ? h.hp / h.hpMax : 0})`
      stFill.style.transform = `scaleX(${h.staminaMax > 0 ? h.stamina / h.staminaMax : 0})`
      stFill.classList.toggle('spent', h.spent)
      text(load, h.loadLabel)
      text(weapon, h.weapon)
      text(stims, `${h.item.label} ${h.item.left} / ${h.item.max}`)
      text(touchStims, `${h.item.left} left`)
      text(touchItem, h.item.kind === 'stim' ? 'STIM' : 'WELD')
      text(touchOther, h.item.kind === 'stim' ? 'WELD' : 'STIM')
      text(tally, `Tally ${h.tally}${h.tag ? ' · tag ' + h.tag : ''}`)
      text(carry, `Lv ${h.level}${h.salvage ? ' · ' + h.salvage + ' salvaged' : ''}`)
      boss.hidden = !h.boss
      document.body.classList.toggle('bossfight', !!h.boss)
      if (h.boss) { text(bossName, h.boss.name); text(bossWall, h.boss.wall ? `Wall ${h.boss.wall}` : ''); bossFill.style.transform = `scaleX(${h.boss.hpMax > 0 ? h.boss.hp / h.boss.hpMax : 0})` }
      for (const pl of h.plates) paint(pips[pl.id], pl.state)
      fallen.hidden = !h.dead
      if (h.dead) fallen.style.opacity = String(Math.min(1, h.fade * 3))
      text(act, h.dead ? 'Down' : h.stun ? h.stun : h.guarding ? 'Guarding' : h.act === 'attack' ? 'Striking' : h.act === 'parry' ? 'Parry' : h.fitting ? `Fitting ${Math.round(h.fitting.progress * 100)}%` : h.act === 'item' ? h.item.label : h.resting ? 'Resting' : h.act === 'roll' ? 'Roll' : h.act === 'backstep' ? 'Backstep' : h.spent ? 'Winded' : h.sprinting ? 'Sprint' : h.lock ? 'Locked on' : 'Ready')

      target.hidden = !h.lock
      if (h.lock) {
        text(tName, h.lock.name)
        text(tDist, `${h.lock.dist.toFixed(1)} m`)
        text(tZone, h.lock.zoneLabel)
        const leftZone: ZoneId = leadRight ? 'offArm' : 'leadArm', rightZone: ZoneId = leadRight ? 'leadArm' : 'offArm'
        text(cells.left, leadRight ? 'OFF' : 'LEAD')
        text(cells.right, leadRight ? 'LEAD' : 'OFF')
        cells.head.classList.toggle('on', h.lock.zone === 'head')
        cells.torso.classList.toggle('on', h.lock.zone === 'torso')
        cells.legs.classList.toggle('on', h.lock.zone === 'legs')
        cells.left.classList.toggle('on', h.lock.zone === leftZone)
        cells.right.classList.toggle('on', h.lock.zone === rightZone)
        const st = (z: ZoneId) => h.lock!.plates.find((x) => x.id === z)!.state
        paint(cells.head, st('head')); paint(cells.torso, st('torso')); paint(cells.legs, st('legs')); paint(cells.left, st(leftZone)); paint(cells.right, st(rightZone))
        tHp.style.transform = `scaleX(${h.lock.hpMax > 0 ? h.lock.hp / h.lock.hpMax : 0})`
        tStanceRow.hidden = h.lock.stance === null
        if (h.lock.stance !== null) tStance.style.transform = `scaleX(${h.lock.stance})`
        text(tState, h.lock.open ? 'OPEN' : h.lock.stun ?? '')
        tState.classList.toggle('open', h.lock.open)
      }

      prompt.hidden = !h.context
      if (h.context) {
        text(pKey, device === 'pad' ? 'A' : device === 'touch' ? 'TAP' : 'E')
        text(pText, h.context.label)
      }

      if (hintsFor !== device) {
        hintsFor = device
        hints.replaceChildren(...HINTS[device].flatMap(([k, v]) => { const dt = document.createElement('dt'); dt.textContent = k; const dd = document.createElement('dd'); dd.textContent = v; return [dt, dd] }))
      }
    },
    slip(message, ok, sec = 1.8) {
      slipEl.textContent = message
      slipEl.classList.toggle('ok', ok)
      slipEl.hidden = false
      slipEl.style.animation = 'none'
      void slipEl.offsetWidth // restart the stamp
      slipEl.style.animation = ''
      slipLeft = sec
    },
    tick(dt) {
      if (slipLeft > 0 && (slipLeft -= dt) <= 0) slipEl.hidden = true
    },
    reticle(at, zoned) {
      reticle.hidden = !at
      if (at) reticle.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`
      reticle.classList.toggle('zone', zoned)
    },
  }
}
