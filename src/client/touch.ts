// Touch controls [TOUCH-1..6]: a floating analogue stick under the left thumb, drag on the right to turn the camera
// (or, locked on, a swipe that picks a zone), and buttons under the right thumb. Each finger is followed by its pointer
// id, so moving, turning and a button all work at once. input.ts folds this state into the engine's Input.

export const STICK_RADIUS = 56 // CSS px from the stick's centre to full tilt
const SWIPE = 28 // CSS px before a locked-on drag counts as a zone flick
const LOOK_YAW = 0.0062, LOOK_PITCH = 0.0042 // radians per CSS px

export const touch = {
  /** true once a finger has touched the screen since the last pad or key press */
  seenAt: -Infinity,
  moveX: 0,
  moveY: 0,
  dodge: false,
  lock: false,
  interact: false,
  light: false,
  heavy: false,
  guard: false,
  parry: false,
  item: false,
  swap: false,
  itemNext: false,
  nextTarget: false,
  /** camera turn waiting to be taken, radians */
  lookYaw: 0,
  lookPitch: 0,
  /** zone flicks waiting to be taken, oldest first */
  flicks: [] as { x: number; y: number }[],
  /** set by the pause button; the client takes it */
  pause: false,
}

let stickId: number | null = null, stickX = 0, stickY = 0
let lookId: number | null = null, lookX = 0, lookY = 0, swiped = false
let isLocked = () => false
let els: { stick: HTMLElement; nub: HTMLElement } | null = null

function drawStick(active: boolean, nx = 0, ny = 0): void {
  if (!els) return
  els.stick.classList.toggle('held', active)
  els.stick.style.left = active ? `${stickX}px` : ''
  els.stick.style.top = active ? `${stickY}px` : ''
  els.stick.style.bottom = active ? 'auto' : ''
  els.nub.style.transform = `translate(${(nx * STICK_RADIUS).toFixed(1)}px, ${(ny * STICK_RADIUS).toFixed(1)}px)`
}

/** Let go of everything: called when play stops (pause, a form, the title). */
const fresh = new Set<() => void>() // buttons pressed since the last tick
const late = new Set<() => void>() // of those, the ones already let go

/** Called once a tick has read the input: presses are no longer new, and short taps are let go. */
export function touchEndFrame(): void {
  for (const r of late) r()
  late.clear()
  fresh.clear()
}

export function resetTouch(): void {
  fresh.clear(); late.clear()
  stickId = lookId = null
  touch.moveX = touch.moveY = 0
  touch.dodge = touch.lock = touch.interact = touch.light = touch.heavy = touch.guard = touch.parry = touch.item = touch.swap = touch.itemNext = touch.nextTarget = false
  touch.lookYaw = touch.lookPitch = 0
  touch.flicks.length = 0
  drawStick(false)
  document.querySelectorAll('#touch .held, #prompt.held').forEach((b) => b.classList.remove('held'))
}

/**
 * Wire the view and the on-screen buttons. `live()` says whether the game is being played (not paused, no form open);
 * `locked()` says whether the player is locked on, which turns the right-hand drag into a zone swipe.
 */
export function initTouch(view: HTMLElement, root: HTMLElement, prompt: HTMLElement, live: () => boolean, locked: () => boolean): void {
  isLocked = locked
  els = { stick: root.querySelector<HTMLElement>('#stick')!, nub: root.querySelector<HTMLElement>('#stick b')! }
  const mark = (e: PointerEvent) => { if (e.pointerType === 'touch') touch.seenAt = performance.now() }
  window.addEventListener('pointerdown', mark, true)

  view.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || !live()) return
    e.preventDefault()
    if (e.clientX < window.innerWidth / 2 && stickId === null) {
      stickId = e.pointerId; stickX = e.clientX; stickY = e.clientY
      drawStick(true)
    } else if (lookId === null) {
      lookId = e.pointerId; lookX = e.clientX; lookY = e.clientY; swiped = false
    } else return
    try { view.setPointerCapture(e.pointerId) } catch { /* a synthetic pointer has nothing to capture */ }
  })
  view.addEventListener('pointermove', (e) => {
    if (e.pointerId === stickId) {
      let nx = (e.clientX - stickX) / STICK_RADIUS, ny = (e.clientY - stickY) / STICK_RADIUS
      const len = Math.hypot(nx, ny)
      if (len > 1) { nx /= len; ny /= len }
      touch.moveX = nx
      touch.moveY = -ny
      drawStick(true, nx, ny)
    } else if (e.pointerId === lookId) {
      const dx = e.clientX - lookX, dy = e.clientY - lookY
      if (isLocked()) { // one swipe, one flick; lift the finger to flick again
        if (!swiped && Math.hypot(dx, dy) >= SWIPE) {
          swiped = true
          if (touch.flicks.length < 3) touch.flicks.push(Math.abs(dy) >= Math.abs(dx) ? { x: 0, y: dy < 0 ? 1 : -1 } : { x: dx > 0 ? 1 : -1, y: 0 })
        }
      } else {
        touch.lookYaw -= dx * LOOK_YAW
        touch.lookPitch -= dy * LOOK_PITCH
        lookX = e.clientX; lookY = e.clientY
      }
    }
  })
  const up = (e: PointerEvent) => {
    if (e.pointerId === stickId) { stickId = null; touch.moveX = touch.moveY = 0; drawStick(false) }
    else if (e.pointerId === lookId) lookId = null
  }
  view.addEventListener('pointerup', up)
  view.addEventListener('pointercancel', up)

  const hold = (el: HTMLElement, set: (on: boolean) => void) => {
    let id: number | null = null
    const release = () => set(false)
    el.addEventListener('pointerdown', (e) => {
      if (!live()) return
      e.preventDefault()
      mark(e)
      id = e.pointerId
      try { el.setPointerCapture(e.pointerId) } catch { /* synthetic */ }
      el.classList.add('held')
      late.delete(release)
      fresh.add(release)
      set(true)
    })
    // on the window: a button that hides while held (the rest prompt) must still let go
    // a tap that starts and ends between two frames stays down until a tick has seen it [TOUCH-7]
    const off = (e: PointerEvent) => { if (e.pointerId !== id) return; id = null; el.classList.remove('held'); if (fresh.has(release)) late.add(release); else set(false) }
    window.addEventListener('pointerup', off, true)
    window.addEventListener('pointercancel', off, true)
  }
  hold(root.querySelector<HTMLElement>('[data-touch="dodge"]')!, (on) => { touch.dodge = on })
  hold(root.querySelector<HTMLElement>('[data-touch="lock"]')!, (on) => { touch.lock = on })
  for (const k of ['light', 'heavy', 'guard', 'parry', 'item', 'swap', 'itemNext', 'nextTarget'] as const) hold(root.querySelector<HTMLElement>(`[data-touch="${k}"]`)!, (on) => { touch[k] = on }) // [TOUCH-7]
  hold(prompt, (on) => { touch.interact = on }) // the rest prompt is its own button
  root.querySelector<HTMLElement>('[data-touch="pause"]')!.addEventListener('click', () => { if (live()) touch.pause = true })
}
