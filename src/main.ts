// Plate client: screens, the fixed-step loop, save and Continue, and the deterministic test hook window.__plate
// (KB recipe 11: tests drive the game through advance(seconds), never wall-clock waits or held keys).
import '@fontsource/saira-stencil-one/400.css'
import '@fontsource/courier-prime/latin-400.css'
import '@fontsource/courier-prime/latin-700.css'
import './style.css'
import * as THREE from 'three'
import { createGame, stepInPlace, query, resolveTuning, getLevel, defaultLevelId, createPilot, pilotInput, idleInput } from './engine/index.ts'
import type { GameEvent, GameState, Hud, Input, Pilot } from './engine/index.ts'
import { fwdOf, rightOf } from './engine/geom.ts'
import { createWorld } from './client/world.ts'
import { createDummy, createEnforcer } from './client/figure.ts'
import type { FigureView } from './client/figure.ts'
import { OrbitCamera } from './client/camera.ts'
import { MenuControls, PlayControls, endFrame, getPad, lastDevice } from './client/input.ts'
import { createHud } from './client/hud.ts'
import { initTouch, resetTouch, touch } from './client/touch.ts'
import { ago, clearSave, readSave, storageError, writeSave } from './client/save.ts'

// fonts first: the scenery paints its signs with the stencil face, and no screen is drawn in a fallback (rule 26)
try { await Promise.all([document.fonts.load("16px 'Saira Stencil One'"), document.fonts.load("16px 'Courier Prime'"), document.fonts.load("700 16px 'Courier Prime'")]) } catch { /* the fallback faces still work */ }

const params = new URLSearchParams(location.search)
const seedParam = Number(params.get('seed') ?? '1')
const loadParam = params.has('load') ? Number(params.get('load')) : undefined
const newSetup = () => ({ levelId: defaultLevelId(), seed: Number.isFinite(seedParam) ? seedParam : 1, ...(loadParam !== undefined && Number.isFinite(loadParam) ? { load: loadParam } : {}) })

let state: GameState = createGame(newSetup())
const T = resolveTuning(state.setup)
const L = getLevel(state.setup.levelId)
const DT = 1 / T.sim.hz

const $ = <E extends HTMLElement>(sel: string) => document.querySelector<E>(sel)!
const canvas = $<HTMLCanvasElement>('#view')
const world = createWorld(canvas, L)
const figure = createEnforcer()
world.scene.add(figure.root)
const dummies = new Map(state.targets.map((t) => {
  const d = createDummy(T.dummy)
  d.root.position.set(t.pos.x, 0, t.pos.z)
  d.root.rotation.y = t.yaw
  world.scene.add(d.root)
  return [t.id, d] as const
}))
const cam = new OrbitCamera(T, L)
const controls = new PlayControls()
const menu = new MenuControls()
const hud = createHud($('#hud'))

// ---- rule 24: a long press or a triple click never selects interface text [UI-4]
const editable = (t: EventTarget | null) => t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
document.addEventListener('selectstart', (e) => { if (!editable(e.target)) e.preventDefault() })
document.addEventListener('contextmenu', (e) => { if (!editable(e.target)) e.preventDefault() })

// ---- screens [UI-1]
type Screen = 'title' | 'play' | 'pause'
type Modal = 'controls' | 'confirm' | null
let screen: Screen = 'title'
let modal: Modal = null
let onYes: (() => void) | null = null
let sel = 0
const layers = { title: $('#title'), pause: $('#pause'), controls: $('#controls'), confirm: $('#confirm') }

const topLayer = (): HTMLElement | null => (modal ? layers[modal] : screen === 'title' ? layers.title : screen === 'pause' ? layers.pause : null)
const buttons = (): HTMLButtonElement[] => [...(topLayer()?.querySelectorAll<HTMLButtonElement>('button:not([hidden])') ?? [])]
function paintSel(): void {
  document.querySelectorAll('button.sel').forEach((b) => b.classList.remove('sel'))
  const list = buttons()
  if (!list.length) return
  sel = Math.max(0, Math.min(list.length - 1, sel))
  list[sel].classList.add('sel')
}
function show(next: Screen, nextModal: Modal = null): void {
  screen = next
  modal = nextModal
  layers.title.hidden = screen !== 'title'
  layers.pause.hidden = screen !== 'pause'
  layers.controls.hidden = modal !== 'controls'
  layers.confirm.hidden = modal !== 'confirm'
  hud.show(screen !== 'title')
  sel = 0
  paintSel()
  menu.latch()
  resetTouch()
  if (screen !== 'play' || modal) { if (document.pointerLockElement) document.exitPointerLock() }
}

function refreshTitle(): void {
  const save = readSave()
  const cont = layers.title.querySelector<HTMLButtonElement>('[data-action="continue"]')!
  const discard = layers.title.querySelector<HTMLButtonElement>('[data-action="discard"]')!
  const note = layers.title.querySelector<HTMLElement>('[data-save-note]')!
  cont.hidden = !(save && save.ok)
  discard.hidden = !save
  note.textContent = storageError ?? (save && !save.ok ? `${save.reason} Discard it to clear the slot.` : '')
  if (save && save.ok) {
    const s = save.save.summary
    cont.querySelector<HTMLElement>('[data-sub]')!.textContent = `${s.muster ?? 'Not yet rested'} · ${s.place} · saved ${ago(Date.now() - save.save.savedAt)}`
  }
  layers.title.querySelector<HTMLElement>('[data-device-note]')!.textContent = lastDevice === 'touch' ? 'Touch controls are on. A controller or a keyboard works too.' : getPad() ? 'Controller found.' : ''
  paintSel()
}

// ---- a game under way
let pilot: Pilot | null = null
let scripted: Partial<Input> | null = null
let frozen = false
let acc = 0
let sceneTime = 0

function begin(s: GameState): void {
  state = s
  pilot = pilot ? createPilot(state.setup.seed) : null
  acc = 0
  cam.reset(state.player.yaw)
  figure.snap(viewOf())
  for (const m of L.musters) world.setLit(m.id, state.lit.includes(m.id))
  controls.latch()
  show('play')
}
function newGame(): void {
  const s = createGame(newSetup())
  writeSave(s) // [SAV-2] a new game saves at once
  begin(s)
  hud.slip(storageError ? 'Saving is off' : 'Duty begins · saved', !storageError)
}
function continueGame(): void {
  const save = readSave()
  if (!save || !save.ok) { refreshTitle(); return }
  begin(structuredClone(save.save.snapshot)) // [SAV-3] the snapshot reopens exactly
  hud.slip('Duty resumed', true)
}
function toTitle(): void {
  state = createGame(newSetup()) // the title looks down the empty corridor
  cam.reset(0.5)
  figure.snap(viewOf())
  for (const m of L.musters) world.setLit(m.id, false)
  show('title')
  refreshTitle()
}
function confirmThen(textValue: string, yes: () => void): void {
  layers.confirm.querySelector<HTMLElement>('[data-text]')!.textContent = textValue
  onYes = yes
  show(screen, 'confirm')
}

function handleAction(name: string): void {
  switch (name) {
    case 'continue': continueGame(); break
    case 'new': {
      const save = readSave()
      if (save && save.ok) confirmThen('Start a new duty? The saved one is struck from the roster.', newGame)
      else newGame()
      break
    }
    case 'discard': confirmThen('Discard the saved duty? This cannot be undone.', () => { clearSave(); show('title'); refreshTitle() }); break
    case 'controls': show(screen, 'controls'); break
    case 'close': show(screen); break
    case 'resume': controls.latch(); show('play'); break
    case 'quit': confirmThen('Quit to the roster? You return to your last rest; anything since is not saved.', toTitle); break
    case 'yes': { const fn = onYes; onYes = null; show(screen); fn?.(); break }
    case 'no': onYes = null; show(screen); break
  }
}
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]')
  if (b) handleAction(b.dataset.action!)
})
canvas.addEventListener('click', () => { if (screen === 'play' && !modal && lastDevice !== 'touch' && !document.pointerLockElement) canvas.requestPointerLock?.() })
initTouch(canvas, $('#touch'), $('#prompt'), () => screen === 'play' && !modal, () => !!state.player.lock)
let hadPointer = false
document.addEventListener('pointerlockchange', () => {
  // Esc ends mouse capture before the page hears the key, so losing the capture in play is the pause request
  if (hadPointer && !document.pointerLockElement && screen === 'play' && !modal) show('pause')
  hadPointer = !!document.pointerLockElement
})

function menuTick(dt: number): void {
  const m = menu.read(dt)
  if (screen === 'play' && !modal) { if (m.start) show('pause'); return }
  const list = buttons()
  const row = !!topLayer()?.querySelector('.menu.row')
  if ((m.down || (row && m.right)) && list.length) { sel = (sel + 1) % list.length; paintSel() }
  if ((m.up || (row && m.left)) && list.length) { sel = (sel + list.length - 1) % list.length; paintSel() }
  if (m.confirm && list[sel]) handleAction(list[sel].dataset.action!)
  else if (m.back || m.start) {
    if (modal === 'confirm') handleAction('no')
    else if (modal === 'controls') handleAction('close')
    else if (screen === 'pause') handleAction('resume')
  }
}

// ---- one tick
function onEvents(events: GameEvent[]): void {
  for (const e of events) {
    switch (e.type) {
      case 'lockNone': cam.recentre(state.player.yaw); hud.slip('No target', false, 0.9); break // [CAM-4]
      case 'lock': dummies.get(e.id)?.nudge(); break
      case 'winded': hud.slip('Winded', false, 1.1); break
      case 'dodgeRefused': hud.slip(e.reason === 'load' ? 'Too heavy to roll' : 'No stamina', false, 1.1); break
      case 'rest': world.setLit(e.muster, true); break
      case 'rested': { // [SAV-2]
        const ok = writeSave(state)
        hud.slip(ok ? 'Rested · saved' : 'Rested · saving is off', ok, 2.2)
        break
      }
    }
  }
}
function tickOnce(): void {
  const locked = !!state.player.lock
  let input: Input
  if (scripted) {
    input = { ...idleInput(cam.yaw), ...scripted }
    if (scripted.camYaw !== undefined && !locked) cam.yaw = scripted.camYaw
  } else if (pilot) {
    input = pilotInput(pilot, state)
    cam.yaw = input.camYaw
  } else input = controls.read(cam.yaw, locked)
  input.camYaw = cam.yaw
  onEvents(stepInPlace(state, input))
  const at = query.lockPoint(state)
  if (at) cam.track(state.player.pos, at, DT)
  else cam.tick(DT)
}

// ---- drawing
function viewOf(): FigureView {
  const p = state.player
  const f = fwdOf(p.yaw), r = rightOf(p.yaw)
  return {
    x: p.pos.x, z: p.pos.z, yaw: p.yaw,
    fwdSpeed: p.vel.x * f.x + p.vel.z * f.z, sideSpeed: p.vel.x * r.x + p.vel.z * r.z,
    act: p.act, actU: p.actTicks > 0 ? p.actTick / p.actTicks : 0, sprinting: p.sprinting, locked: !!p.lock,
  }
}
const proj = new THREE.Vector3()
let reticleAt: { x: number; y: number } | null = null
let lastHud: Hud | null = null
function draw(dt: number): void {
  sceneTime += dt
  world.update(sceneTime)
  if (screen === 'title') cam.yaw += dt * 0.04
  figure.update(viewOf(), dt)
  for (const [id, d] of dummies) { d.select(state.player.lock?.id === id ? state.player.lock.zone : null); d.update(dt) }
  cam.apply(world.camera, state.player.pos, dt)
  figure.setVisible(cam.boom >= T.camera.hideBelow) // [CAM-2]
  if (screen !== 'title') {
    lastHud = query.hud(state)
    hud.update(lastHud, query.leadOnRight(state, cam.yaw), lastDevice)
    hud.tick(dt)
    const at = query.lockPoint(state)
    reticleAt = null
    if (at) {
      world.camera.updateMatrixWorld()
      proj.set(at.x, at.y, at.z).project(world.camera)
      if (proj.z < 1) reticleAt = { x: ((proj.x + 1) / 2) * window.innerWidth, y: ((1 - proj.y) / 2) * window.innerHeight }
    }
    hud.reticle(reticleAt, !!state.player.lock?.zone)
  }
  world.render()
}

let last = performance.now()
function loop(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  menuTick(dt)
  if (touch.pause) { touch.pause = false; if (screen === 'play' && !modal) show('pause') }
  document.body.classList.toggle('touch', lastDevice === 'touch') // [TOUCH-1]
  let ticks = 0
  const live = screen === 'play' && !modal
  if (live && !frozen) {
    const look = controls.look(dt, !!state.player.lock)
    if (!pilot && !scripted) cam.turn(look.yaw, look.pitch)
    acc += dt
    while (acc >= DT && ticks < 8) { tickOnce(); acc -= DT; ticks++ }
    if (ticks === 8) acc = 0
  }
  draw(frozen ? 0 : dt)
  if (ticks > 0 || !live) endFrame() // keep taps until a tick has seen them
  requestAnimationFrame(loop)
}

// ---- deterministic test hook [HOOK-1]
declare global {
  interface Window {
    __plate: {
      advance(sec: number): { tick: number; screen: string }
      freeze(on: boolean): void
      autopilot(on: boolean): { done: boolean }
      drive(o: Partial<Input> | null): void
      state(): GameState
      hud(): Hud
      screen(): string
      modal(): string | null
      action(name: string): void
      camera(): { yaw: number; pitch: number; boom: number; x: number; y: number; z: number; figureShown: boolean }
      look(yaw: number, pitch: number): void
      reticle(): { x: number; y: number } | null
      pilotDone(): boolean
      device(): string
      place(x: number, z: number, yaw?: number): void
    }
  }
}
window.__plate = {
  /** Step the simulation `sec` seconds of game time and draw one frame. Only the play screen advances. */
  advance(sec) {
    const n = Math.round(sec / DT)
    for (let i = 0; i < n && screen === 'play' && !modal; i++) tickOnce()
    draw(Math.min(0.25, Math.max(DT, sec)))
    endFrame()
    return { tick: state.tick, screen }
  },
  /** Stop the live loop from ticking (it still draws), so a test or a screenshot holds an exact moment. */
  freeze(on) { frozen = on },
  autopilot(on) { pilot = on ? createPilot(state.setup.seed) : null; return { done: false } },
  /** A scripted input held every tick (presses repeat), or null to hand back. */
  drive(o) { scripted = o },
  state: () => state,
  hud: () => query.hud(state),
  screen: () => screen,
  modal: () => modal,
  action: (name) => handleAction(name),
  camera: () => ({ yaw: cam.yaw, pitch: cam.pitch, boom: cam.boom, x: world.camera.position.x, y: world.camera.position.y, z: world.camera.position.z, figureShown: cam.boom >= T.camera.hideBelow }),
  /** Point the camera and let the boom settle. */
  look(yaw, pitch) { cam.yaw = yaw; cam.turn(0, pitch - cam.pitch); for (let i = 0; i < 40; i++) draw(DT) },
  reticle: () => reticleAt,
  pilotDone: () => !!pilot?.done,
  device: () => lastDevice,
  /** Test hook: stand the player somewhere (used to reach a spot without walking there). */
  place(x, z, yaw) { state.player.pos = { x, z }; state.player.vel = { x: 0, z: 0 }; if (yaw !== undefined) { state.player.yaw = yaw; cam.reset(yaw) } figure.snap(viewOf()) },
}

window.addEventListener('resize', () => world.resize())
toTitle()
requestAnimationFrame(loop)
