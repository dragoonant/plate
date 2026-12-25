// Controller-first input (PLAN D11). Reads the pad and the keyboard and mouse once per sim tick and builds one engine
// Input of held values [IN-1]; the engine finds the edges. A per-frame "taps" set keeps a key tap shorter than a frame
// from being lost, and is cleared only after a tick has read it (KB recipe 11).
import type { Input } from '../engine/types.ts'
import { touch, touchEndFrame } from './touch.ts'

// Xbox layout under the browser's standard gamepad mapping.
export const BTN = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9, LS: 10, RS: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 } as const

const DEAD = 0.16
const dz = (v: number) => (Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD))

const keys = new Set<string>()
const taps = new Set<string>()
const down = (c: string) => keys.has(c) || taps.has(c)
let mouseDX = 0, mouseDY = 0
/** wheel notches waiting to become zone steps: each is one tick of step, then one tick of nothing */
const wheel: number[] = []
let wheelGap = false
let flickGap = false

export type Device = 'pad' | 'keys' | 'touch'
/** Which input the player used last [UI-6]. A phone or tablet starts on touch [TOUCH-1]. */
export let lastDevice: Device = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches ? 'touch' : 'keys'
let lastTouchAt = -Infinity
/** a browser follows a touch with made-up mouse events; they are not the mouse */
const fromTouch = () => performance.now() - lastTouchAt < 1000
let lastPadIndex = -1

const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)

if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    if (isTyping(e.target)) return
    keys.add(e.code)
    if (!e.repeat) taps.add(e.code)
    lastDevice = 'keys'
    if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault()
  })
  window.addEventListener('keyup', (e) => keys.delete(e.code))
  window.addEventListener('blur', () => keys.clear())
  // the pointer's own type decides the device: a real mouse says "mouse", a finger says "touch"
  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' || e.pointerType === 'pen') { lastDevice = 'touch'; lastTouchAt = performance.now() }
    else if (e.pointerType === 'mouse' && !fromTouch()) lastDevice = 'keys'
  }, true)
  window.addEventListener('mousedown', (e) => {
    if (fromTouch()) return
    keys.add('Mouse' + e.button)
    taps.add('Mouse' + e.button)
    if (e.button === 1) e.preventDefault() // Windows autoscroll
  })
  window.addEventListener('mouseup', (e) => keys.delete('Mouse' + e.button))
  window.addEventListener('mousemove', (e) => {
    if (!document.pointerLockElement) return
    mouseDX += e.movementX
    mouseDY += e.movementY
  })
  window.addEventListener('wheel', (e) => { if (e.deltaY !== 0 && wheel.length < 4) wheel.push(Math.sign(e.deltaY)) }, { passive: true })
  window.addEventListener('gamepadconnected', (e) => { lastPadIndex = (e as GamepadEvent).gamepad.index; lastDevice = 'pad' })
}

/** Called at the end of a drawn frame in which at least one tick ran, or on a menu screen. */
export function endFrame(): void { taps.clear(); touchEndFrame() }

export function getPad(): Gamepad | null {
  const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : []
  if (lastPadIndex >= 0 && pads[lastPadIndex]) return pads[lastPadIndex]
  for (const p of pads) if (p && p.connected) return p
  return null
}
const pressed = (p: Gamepad | null, i: number, threshold = 0.35) => !!p && !!p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > threshold)

type Held = 'dodge' | 'lock' | 'interact' | 'light' | 'heavy' | 'guard' | 'parry' | 'item' | 'swap' | 'itemNext' | 'nextTarget'
const HELD: Held[] = ['dodge', 'lock', 'interact', 'light', 'heavy', 'guard', 'parry', 'item', 'swap', 'itemNext', 'nextTarget']

export class PlayControls {
  mouseSens = 0.0024
  /** buttons that must be let go before they count again, so the press that closed a menu does not act in the game */
  private latched = new Set<Held>()

  /** Camera turn asked for since the last call, in radians. A locked camera ignores it [CAM-3]. */
  look(dt: number, locked: boolean): { yaw: number; pitch: number } {
    const p = getPad()
    let yaw = 0, pitch = 0
    if (!locked) {
      if (p) {
        const rx = dz(p.axes[2] ?? 0), ry = dz(p.axes[3] ?? 0)
        yaw -= Math.sign(rx) * rx * rx * 3.4 * dt
        pitch -= Math.sign(ry) * ry * ry * 2.0 * dt
      }
      if (down('ArrowLeft')) yaw += 2.6 * dt
      if (down('ArrowRight')) yaw -= 2.6 * dt
      if (down('ArrowUp')) pitch += 1.6 * dt
      if (down('ArrowDown')) pitch -= 1.6 * dt
      yaw -= mouseDX * this.mouseSens
      pitch -= mouseDY * this.mouseSens
      yaw += touch.lookYaw
      pitch += touch.lookPitch
    }
    touch.lookYaw = 0
    touch.lookPitch = 0
    mouseDX = 0
    mouseDY = 0
    return { yaw, pitch }
  }

  read(camYaw: number, locked: boolean): Input {
    const p = getPad()
    let mx = 0, my = 0, zx = 0, zy = 0, zs = 0
    const raw: Record<Held, boolean> = { dodge: false, lock: false, interact: false, light: false, heavy: false, guard: false, parry: false, item: false, swap: false, itemNext: false, nextTarget: false }
    if (p) {
      const lx = dz(p.axes[0] ?? 0), ly = -dz(p.axes[1] ?? 0)
      if (Math.abs(lx) + Math.abs(ly) > 0.2 || p.buttons.some((b) => b.pressed)) lastDevice = 'pad'
      mx += lx
      my += ly
      raw.dodge ||= pressed(p, BTN.B)
      raw.lock ||= pressed(p, BTN.RS)
      raw.interact ||= pressed(p, BTN.A)
      raw.light ||= pressed(p, BTN.RB)
      raw.heavy ||= pressed(p, BTN.RT)
      raw.guard ||= pressed(p, BTN.LB)
      raw.parry ||= pressed(p, BTN.LT)
      raw.item ||= pressed(p, BTN.X)
      raw.swap ||= pressed(p, BTN.RIGHT)
      raw.itemNext ||= pressed(p, BTN.LEFT)
      raw.nextTarget ||= pressed(p, BTN.Y)
      if (locked) { // the right stick picks a zone instead of turning the camera
        const rx = p.axes[2] ?? 0, ry = p.axes[3] ?? 0
        if (Math.abs(rx) > 0.6 || Math.abs(ry) > 0.6) { if (Math.abs(ry) >= Math.abs(rx)) zy = ry < 0 ? 1 : -1; else zx = rx > 0 ? 1 : -1 }
      }
      if (pressed(p, BTN.DOWN)) zs = 1
      if (pressed(p, BTN.UP)) zs = -1
    }
    mx += touch.moveX
    my += touch.moveY
    raw.dodge ||= touch.dodge
    raw.lock ||= touch.lock
    raw.interact ||= touch.interact
    raw.light ||= touch.light
    raw.heavy ||= touch.heavy
    raw.guard ||= touch.guard
    raw.parry ||= touch.parry
    raw.item ||= touch.item
    raw.swap ||= touch.swap
    raw.itemNext ||= touch.itemNext
    raw.nextTarget ||= touch.nextTarget
    if (down('KeyA')) mx -= 1
    if (down('KeyD')) mx += 1
    if (down('KeyW')) my += 1
    if (down('KeyS')) my -= 1
    raw.dodge ||= down('Space')
    raw.lock ||= down('KeyQ') || down('Mouse1')
    raw.interact ||= down('KeyE')
    // the mouse fights only while it is captured, so the click that captures it is not a swing
    const mouse = typeof document !== 'undefined' && !!document.pointerLockElement
    raw.light ||= (mouse && down('Mouse0')) || down('KeyJ')
    raw.heavy ||= down('KeyF') || down('KeyK')
    raw.guard ||= (mouse && down('Mouse2')) || down('KeyL')
    raw.parry ||= down('KeyC') || down('KeyI')
    raw.item ||= down('KeyR')
    raw.swap ||= down('KeyX')
    raw.itemNext ||= down('KeyT')
    raw.nextTarget ||= down('KeyZ')
    if (locked) {
      if (down('ArrowUp')) zy = 1
      else if (down('ArrowDown')) zy = -1
      else if (down('ArrowRight')) zx = 1
      else if (down('ArrowLeft')) zx = -1
    }
    if (down('Tab')) zs = down('ShiftLeft') || down('ShiftRight') ? -1 : 1
    if (!locked) touch.flicks.length = 0
    if (zx === 0 && zy === 0 && zs === 0) { // one swipe is one flick: a tick of it, then a tick of rest
      if (flickGap) flickGap = false
      else if (touch.flicks.length) { const f = touch.flicks.shift()!; zx = f.x; zy = f.y; flickGap = true }
    }
    if (zs === 0) { // one wheel notch is one step: a tick of it, then a tick of rest so the engine sees an edge
      if (wheelGap) wheelGap = false
      else if (wheel.length) { zs = wheel.shift()!; wheelGap = true }
    }
    if (!locked) wheel.length = 0
    for (const k of HELD) {
      if (!raw[k]) this.latched.delete(k)
      else if (this.latched.has(k)) raw[k] = false
    }
    const len = Math.hypot(mx, my)
    if (len > 1) { mx /= len; my /= len }
    return { moveX: mx, moveY: my, camYaw, dodge: raw.dodge, lock: raw.lock, interact: raw.interact, zoneX: zx, zoneY: zy, zoneStep: zs, light: raw.light, heavy: raw.heavy, guard: raw.guard, parry: raw.parry, item: raw.item, swap: raw.swap, itemNext: raw.itemNext, nextTarget: raw.nextTarget }
  }

  /** Swallow whatever is held now. */
  latch(): void {
    for (const k of HELD) this.latched.add(k)
    wheel.length = 0
  }
}

export interface MenuInput { up: boolean; down: boolean; left: boolean; right: boolean; confirm: boolean; back: boolean; start: boolean }

/** Edge-triggered menu navigation: d-pad, left stick, A/B/Menu, arrows/WASD, Enter/Space/Escape. */
export class MenuControls {
  private held = new Set<string>()
  private repeatAt = new Map<string, number>()
  private t = 0

  read(dt: number): MenuInput {
    this.t += dt
    const p = getPad()
    const ax = p ? p.axes[0] ?? 0 : 0, ay = p ? p.axes[1] ?? 0 : 0
    const raw: Record<keyof MenuInput, boolean> = {
      up: pressed(p, BTN.UP) || ay < -0.55 || down('ArrowUp') || down('KeyW'),
      down: pressed(p, BTN.DOWN) || ay > 0.55 || down('ArrowDown') || down('KeyS'),
      left: pressed(p, BTN.LEFT) || ax < -0.55 || down('ArrowLeft') || down('KeyA'),
      right: pressed(p, BTN.RIGHT) || ax > 0.55 || down('ArrowRight') || down('KeyD'),
      confirm: pressed(p, BTN.A) || down('Enter') || down('Space'),
      back: pressed(p, BTN.B) || down('Backspace'),
      start: pressed(p, BTN.MENU) || down('Escape') || down('KeyP'),
    }
    if (p && (p.buttons.some((b) => b.pressed) || Math.abs(ax) + Math.abs(ay) > 0.5)) lastDevice = 'pad'
    const out: MenuInput = { up: false, down: false, left: false, right: false, confirm: false, back: false, start: false }
    for (const k of Object.keys(raw) as (keyof MenuInput)[]) {
      if (raw[k]) {
        if (!this.held.has(k)) {
          out[k] = true
          this.held.add(k)
          this.repeatAt.set(k, this.t + 0.38)
        } else if ((k === 'up' || k === 'down') && this.t >= (this.repeatAt.get(k) ?? Infinity)) {
          out[k] = true
          this.repeatAt.set(k, this.t + 0.12)
        }
      } else this.held.delete(k)
    }
    return out
  }

  /** Treat everything held now as already handled. */
  latch(): void {
    for (const k of ['up', 'down', 'left', 'right', 'confirm', 'back', 'start']) this.held.add(k)
  }
}
