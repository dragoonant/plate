// Plate client: screens, the fixed-step loop, save and Continue, and the deterministic test hook window.__plate
// (KB recipe 11: tests drive the game through advance(seconds), never wall-clock waits or held keys).
import '@fontsource/saira-stencil-one/400.css'
import '@fontsource/courier-prime/latin-400.css'
import '@fontsource/courier-prime/latin-700.css'
import './style.css'
import * as THREE from 'three'
import { createGame, stepInPlace, query, resolveTuning, getLevel, defaultLevelId, createPilot, pilotInput, idleInput, command, createSlicePilot, slicePilotInput, plateDef, enemyDef } from './engine/index.ts'
import type { Command, Enemy, GameEvent, GameState, Hud, Input, Pilot, SlicePilot } from './engine/index.ts'
import { ZONE_LABEL } from './engine/index.ts'
import { fwdOf, rightOf } from './engine/geom.ts'
import { createWorld } from './client/world.ts'
import { createDummy, createEnforcer, createFigureFor } from './client/figure.ts'
import { createMuster } from './client/muster.ts'
import type { MusterTab } from './client/muster.ts'
import type { Dummy, Figure, FigureView } from './client/figure.ts'
import { loadParts, partMesh, partsReport } from './client/parts.ts'
import { OrbitCamera } from './client/camera.ts'
import { MenuControls, PlayControls, endFrame, getPad, lastDevice } from './client/input.ts'
import { createHud } from './client/hud.ts'
import { initTouch, resetTouch, touch } from './client/touch.ts'
import { ago, clearSave, readSave, storageError, writeSave } from './client/save.ts'
import { audioEngine } from './client/audio/engine.ts'
import { createTunePanel, readTune } from './client/tune.ts'
import { cuesFor, musicFor, stride } from './client/audio/cues.ts'

// fonts first: the scenery paints its signs with the stencil face, and no screen is drawn in a fallback (rule 26)
try { await Promise.all([document.fonts.load("16px 'Saira Stencil One'"), document.fonts.load("16px 'Courier Prime'"), document.fonts.load("700 16px 'Courier Prime'")]) } catch { /* the fallback faces still work */ }

const params = new URLSearchParams(location.search)
// the generated parts next: figures are built from them, and a part that fails to load leaves its stand-in (rule 26)
await loadParts()
if (params.has('gallery')) await (await import('./client/gallery.ts')).runGallery(document.querySelector<HTMLCanvasElement>('#view')!, params)
const seedParam = Number(params.get('seed') ?? '1')
const loadParam = params.has('load') ? Number(params.get('load')) : undefined
// [TUNE-1] with ?tune, a new duty starts with the numbers changed in the panel
let tune: ReturnType<typeof createTunePanel> | null = null
const tuneNow = () => (params.has('tune') ? (tune ? tune.changed() : readTune()) : {})
const newSetup = () => { const t = tuneNow(); return { levelId: defaultLevelId(), seed: Number.isFinite(seedParam) ? seedParam : 1, ...(loadParam !== undefined && Number.isFinite(loadParam) ? { load: loadParam } : {}), ...(Object.keys(t).length ? { tuning: t } : {}) } }

let state: GameState = createGame(newSetup())
const T = resolveTuning(state.setup)
const L = getLevel(state.setup.levelId)
const DT = 1 / T.sim.hz

const $ = <E extends HTMLElement>(sel: string) => document.querySelector<E>(sel)!
const canvas = $<HTMLCanvasElement>('#view')
const DROP_PART: Record<string, [string, number]> = { head: ['helm', 0.27], torso: ['cuirass', 0.56], leadArm: ['vambrace', 0.25], offArm: ['vambrace', 0.25], legs: ['greave', 0.36] }
/** A plate lying flat, in the paint of the kit it came from; null while its model is missing. */
function lyingPlate(plate: string): THREE.Mesh | null {
  const def = plateDef(plate)
  const [id, h] = DROP_PART[def.zone]
  const m = partMesh(id, h, def.tint ? { tint: new THREE.Color(def.tint).getHex() } : {})
  if (!m) return null
  m.geometry.computeBoundingBox()
  m.rotation.set(-Math.PI / 2, 0, 0, 'ZXY')
  m.position.y = ((m.geometry.boundingBox?.max.z ?? 0.1) - (m.geometry.boundingBox?.min.z ?? 0)) / 2 + 0.005
  return m
}
const world = createWorld(canvas, L, (what) => (what.startsWith('plate:') ? lyingPlate(what.slice(6)) : null))
const figure = createEnforcer()
world.scene.add(figure.root)
// every target has a stand-in: a post for the dummy, an enforcer with an oxide stripe for a Warden
interface Stand { dummy: Dummy | null; fig: Figure | null; x: number; z: number }
const stands = new Map<string, Stand>(state.targets.map((t) => {
  const st: Stand = { dummy: t.kind === 'dummy' ? createDummy(T.dummy) : null, fig: t.kind === 'dummy' ? null : createFigureFor(query.look(t.kind)), x: t.pos.x, z: t.pos.z }
  const root = (st.dummy ?? st.fig)!.root
  root.position.set(t.pos.x, 0, t.pos.z)
  root.rotation.y = t.yaw
  world.scene.add(root)
  return [t.id, st] as const
}))
// sheared plates lie where they fell [PLATE-5]
const dropMat = new THREE.MeshStandardMaterial({ color: 0x6d7479, roughness: 0.6, metalness: 0.35 })
const dropGeo: Record<string, THREE.BoxGeometry> = { head: new THREE.BoxGeometry(0.2, 0.12, 0.22), torso: new THREE.BoxGeometry(0.42, 0.08, 0.34), leadArm: new THREE.BoxGeometry(0.15, 0.08, 0.3), offArm: new THREE.BoxGeometry(0.15, 0.08, 0.3), legs: new THREE.BoxGeometry(0.16, 0.08, 0.34) }
const dropMeshes = new Map<string, THREE.Mesh>()
function syncDrops(): void {
  for (const d of state.drops) {
    if (dropMeshes.has(d.id)) continue
    const lying = lyingPlate(d.plate)
    const m = lying ?? new THREE.Mesh(dropGeo[d.zone], dropMat)
    if (lying) { lying.rotation.z = d.yaw; lying.position.x = d.x; lying.position.z = d.z } else { m.position.set(d.x, 0.05, d.z); m.rotation.y = d.yaw }
    world.scene.add(m)
    dropMeshes.set(d.id, m)
  }
  for (const [id, m] of dropMeshes) if (!state.drops.some((d) => d.id === id)) { world.scene.remove(m); dropMeshes.delete(id) }
}
const cam = new OrbitCamera(T, L)
const controls = new PlayControls()
const menu = new MenuControls()
const hud = createHud($('#hud'))
const musterView = createMuster($('#muster'))

// ---- rule 24: a long press or a triple click never selects interface text [UI-4]
const editable = (t: EventTarget | null) => t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
document.addEventListener('selectstart', (e) => { if (!editable(e.target)) e.preventDefault() })
document.addEventListener('contextmenu', (e) => { if (!editable(e.target)) e.preventDefault() })

// ---- screens [UI-1]
type Screen = 'title' | 'play' | 'pause' | 'muster'
type Modal = 'controls' | 'confirm' | null
let screen: Screen = 'title'
let modal: Modal = null
let onYes: (() => void) | null = null
let sel = 0
const layers = { title: $('#title'), pause: $('#pause'), muster: $('#muster'), controls: $('#controls'), confirm: $('#confirm') }

const topLayer = (): HTMLElement | null => (modal ? layers[modal] : screen === 'title' ? layers.title : screen === 'pause' ? layers.pause : screen === 'muster' ? layers.muster : null)
const buttons = (): HTMLButtonElement[] => [...(topLayer()?.querySelectorAll<HTMLButtonElement>('button:not([hidden])') ?? [])]
function paintSel(): void {
  document.querySelectorAll('button.sel').forEach((b) => b.classList.remove('sel'))
  const list = buttons()
  if (!list.length) return
  sel = Math.max(0, Math.min(list.length - 1, sel))
  list[sel].classList.add('sel')
}
if (params.has('tune')) tune = createTunePanel($('#ui'), () => state)

// ---- sound [AUD-1..AUD-5]
audioEngine.install()
let wonAt = -1, strideCarry = 0, lastFoot = { x: 0, z: 0 }, preloaded = false
function paintSound(): void {
  const el = document.querySelector<HTMLElement>('[data-sound]')
  if (el) el.textContent = !audioEngine.anyEnabled() ? 'No sound in this build' : audioEngine.settings.master > 0 ? 'On' : 'Off'
}
paintSound()
function soundFrame(dt: number): void {
  if (!audioEngine.running()) return
  if (!preloaded) { preloaded = true; audioEngine.preload() }
  const c = world.camera.position
  audioEngine.listen({ x: c.x, y: c.y, z: c.z }, rightOf(cam.yaw))
  const p = state.player
  const live = screen === 'play' && !modal
  audioEngine.hold('ambience', screen === 'title' ? 0 : 1)
  audioEngine.setMusic(musicFor({ screen, boss: state.boss, dead: p.dead, fighting: state.targets.some((t) => !t.dead && t.kind !== 'dummy' && t.ai.mode === 'fight'), sinceWon: wonAt < 0 ? -1 : sceneTime - wonAt }))
  // footsteps by stride [AUD-3]
  const moved = Math.hypot(p.pos.x - lastFoot.x, p.pos.z - lastFoot.z)
  lastFoot = { x: p.pos.x, z: p.pos.z }
  const st = stride(strideCarry, moved < 1 ? moved : 0, live && dt > 0 && !p.dead && p.act === 'free' && Math.hypot(p.vel.x, p.vel.z) > 0.6, p.sprinting)
  strideCarry = st.carried
  if (st.step) audioEngine.sfx('step', { rate: p.sprinting ? 1.08 : 1 })
}

function show(next: Screen, nextModal: Modal = null): void {
  screen = next
  modal = nextModal
  layers.title.hidden = screen !== 'title'
  layers.pause.hidden = screen !== 'pause'
  layers.muster.hidden = screen !== 'muster'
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
    cont.querySelector<HTMLElement>('[data-sub]')!.textContent = `${s.muster ?? s.place} · saved ${ago(Date.now() - save.save.savedAt)}`
  }
  layers.title.querySelector<HTMLElement>('[data-device-note]')!.textContent = lastDevice === 'touch' ? 'Touch controls are on. A controller or a keyboard works too.' : getPad() ? 'Controller found.' : ''
  paintSel()
}

// ---- a game under way
let pilot: Pilot | null = null
let slice: SlicePilot | null = null
let scripted: Partial<Input> | null = null
let frozen = false
let acc = 0
let sceneTime = 0

function begin(s: GameState): void {
  state = s
  pilot = pilot ? createPilot(state.setup.seed) : null
  slice = slice ? createSlicePilot(state.setup.seed) : null
  acc = 0
  cam.reset(state.player.yaw)
  snapAll()
  world.sync(query.scene(state), 0)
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
  snapAll()
  world.sync(query.scene(state), 0)
  for (const m of L.musters) world.setLit(m.id, false)
  show('title')
  refreshTitle()
}
function confirmThen(textValue: string, yes: () => void): void {
  layers.confirm.querySelector<HTMLElement>('[data-text]')!.textContent = textValue
  onYes = yes
  show(screen, 'confirm')
}

// ---- the Muster Point sheet [MUS-5, MENU-1]
function openMuster(): void {
  const m = query.muster(state)
  if (!m) return
  musterView.note('')
  musterView.render(m)
  show('muster')
}
function doCommand(c: Command): boolean {
  const r = command(state, c)
  if (!r.ok) { musterView.note(r.reason ?? 'Not now'); return false }
  state = r.state
  onEvents(r.events)
  if (c.type === 'travel') { cam.reset(state.player.yaw); snapAll(); world.sync(query.scene(state), 0); for (const q of L.musters) world.setLit(q.id, state.lit.includes(q.id)) }
  writeSave(state) // a choice made at a Muster Point is kept [SAV-2]
  const m = query.muster(state)
  if (m && screen === 'muster') { const keep = sel; musterView.note(NOTE[c.type]); musterView.render(m); sel = keep; paintSel() }
  return true
}
const NOTE: Record<Command['type'], string> = { travel: 'Travelled · saved', level: 'Level raised · saved', wear: 'Plate bolted on · saved', stow: 'Plate stowed · saved', split: 'Canisters re-packed · saved', upgrade: 'Worked at the bench · saved', reforge: 'Plate reforged · saved' }

function handleAction(name: string, from?: HTMLElement): void {
  if (name !== 'cmd' && name !== 'none') audioEngine.sfx('ui-confirm')
  switch (name) {
    case 'sound': audioEngine.set({ master: audioEngine.settings.master > 0 ? 0 : 1 }); paintSound(); break // [AUD-5]
    case 'cmd': if (from?.dataset.cmd) doCommand(JSON.parse(from.dataset.cmd) as Command); break
    case 'tab': { musterView.setTab((from?.dataset.tab ?? 'level') as MusterTab); const m = query.muster(state); if (m) musterView.render(m); sel = Math.max(0, ['level', 'plates', 'bench', 'stims', 'travel'].indexOf(musterView.tab)); paintSel(); break }
    case 'leave': controls.latch(); show('play'); break
    case 'none': break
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
  if (b) handleAction(b.dataset.action!, b)
})
canvas.addEventListener('click', () => { if (screen === 'play' && !modal && lastDevice !== 'touch' && !document.pointerLockElement) canvas.requestPointerLock?.() })
initTouch(canvas, $('#touch'), $('#prompt'), () => screen === 'play' && !modal, () => !!state.player.lock)
let hadPointer = false
document.addEventListener('pointerlockchange', () => {
  // Esc ends mouse capture before the page hears the key, so losing the capture in play is the pause request
  if (hadPointer && !document.pointerLockElement && screen === 'play' && !modal) show('pause')
  hadPointer = !!document.pointerLockElement
  if (hadPointer) controls.latch() // the click that captured the mouse is not a swing
})

function menuTick(dt: number): void {
  const m = menu.read(dt)
  if (screen === 'play' && !modal) { if (m.start) show('pause'); return }
  const list = buttons()
  const row = !!topLayer()?.querySelector('.menu.row')
  if ((m.down || m.up || (row && (m.left || m.right))) && list.length > 1) audioEngine.sfx('ui-move')
  if ((m.down || (row && m.right)) && list.length) { sel = (sel + 1) % list.length; paintSel(); list[sel].scrollIntoView?.({ block: 'nearest' }) }
  if ((m.up || (row && m.left)) && list.length) { sel = (sel + list.length - 1) % list.length; paintSel(); list[sel].scrollIntoView?.({ block: 'nearest' }) }
  if (m.confirm && list[sel]) { handleAction(list[sel].dataset.action!, list[sel]); list[sel]?.scrollIntoView?.({ block: 'nearest' }) }
  else if (m.back || m.start) {
    if (modal === 'confirm') handleAction('no')
    else if (modal === 'controls') handleAction('close')
    else if (screen === 'pause') handleAction('resume')
    else if (screen === 'muster') handleAction('leave')
  }
}

// ---- one tick
function onEvents(events: GameEvent[]): void {
  for (const e of events) {
    for (const c of cuesFor(e, state)) audioEngine.sfx(c.id, c) // [AUD-2]
    if (e.type === 'bossWon') wonAt = sceneTime
    if (e.type === 'respawn' || e.type === 'bossStart') wonAt = -1
    switch (e.type) {
      case 'lockNone': cam.recentre(state.player.yaw); hud.slip('No target', false, 0.9); break // [CAM-4]
      case 'lock': stands.get(e.id)?.dummy?.nudge(); break
      case 'hit': {
        if (e.to === 'player') figure.flinch()
        else { const st = stands.get(e.to); st?.dummy?.nudge(); st?.fig?.flinch() }
        if (e.to === 'player' && e.blocked) hud.slip('Blocked', true, 0.7)
        else if (e.crit) hud.slip(`Critical · ${Math.round(e.flesh)}`, true, 1.2)
        break
      }
      case 'dodged': if (e.who === 'player') hud.slip('Dodged', true, 0.7); break
      case 'crack': hud.slip(e.who === 'player' ? `Your ${ZONE_LABEL[e.zone].toLowerCase()} plate cracked` : `${ZONE_LABEL[e.zone]} plate cracked`, e.who !== 'player', 1.4); break
      case 'shear': hud.slip(e.who === 'player' ? `Your ${ZONE_LABEL[e.zone].toLowerCase()} plate is gone` : `${ZONE_LABEL[e.zone]} plate sheared`, e.who !== 'player', 1.8); break
      case 'parry': hud.slip(e.who === 'player' ? 'Parried · strike now' : 'You were parried', e.who === 'player', 1.4); break
      case 'guardBreak': hud.slip(e.who === 'player' ? 'Guard broken' : 'Guard broken · strike now', e.who !== 'player', 1.4); break
      case 'stun': if (e.kind === 'floored') hud.slip('Floored · strike now', true, 1.6); break
      case 'refused': hud.slip(e.reason === 'stamina' ? 'No stamina' : e.reason === 'empty' ? 'None left' : e.reason === 'whole' ? 'No plate needs a weld' : e.reason === 'worn' ? 'A plate is already worn there' : 'Health is full', false, 1.0); break
      case 'swap': hud.slip(query.hud(state).weapon, true, 0.9); break
      case 'stim': hud.slip(`Stim · +${Math.round(e.healed)}`, true, 1.0); break
      case 'felled': { const t = state.targets.find((q) => q.id === e.who); if (!t || !enemyDef(t.kind).boss) hud.slip(`${t?.name ?? 'Foe'} down`, true, 1.6); break }
      case 'door': hud.slip(e.how === 'broken' ? 'The panel gives way' : 'Shutter open', true, 1.6); break
      case 'doorRefused': hud.slip('It does not open from this side', false, 1.4); break
      case 'pickup': hud.slip(e.item === 'plate' ? 'Plate taken' : e.item === 'rivet' ? `Rivet stock +${e.n}` : e.item === 'barStock' ? `Bar stock +${e.n}` : `Canister housing +${e.n}`, true, 1.6); break
      case 'salvage': hud.slip(e.own ? `Your ${plateDef(e.plate).name.toLowerCase()} · recovered` : `${plateDef(e.plate).name} · salvaged`, true, 1.6); break
      case 'fitStopped': hud.slip('Fitting broken off', false, 1.0); break
      case 'fitted': hud.slip(`${plateDef(e.plate).name} fitted · half strength`, true, 1.8); break
      case 'weld': hud.slip(`${ZONE_LABEL[e.zone]} plate welded · +${Math.round(e.restored)}`, true, 1.2); break
      case 'itemPick': hud.slip(e.item === 'stim' ? 'Stim canister' : 'Weld canister', true, 0.8); break
      case 'tagDropped': if (e.tally > 0) hud.slip(`${e.tally} Tally left in your tag`, false, 2.4); break
      case 'tagTaken': hud.slip(`Tag recovered · +${e.tally} Tally`, true, 2.0); break
      case 'tagLost': if (e.tally > 0) hud.slip(`${e.tally} Tally lost for good`, false, 2.4); break
      case 'wrecked': hud.slip(`${plateDef(e.plate).name} wrecked · reforge it at a Muster Point`, false, 2.4); break
      case 'bossStart': hud.slip('The gate drops', false, 2.2); break
      case 'bossOrder': hud.slip('"Wall, advance!"', false, 1.4); break
      case 'bossWon': { const ok = writeSave(state); hud.slip(ok ? 'Sergeant-at-Arms down · the hall is yours · saved' : 'Sergeant-at-Arms down · the hall is yours', true, 4.5); break }
      case 'respawn': cam.reset(state.player.yaw); snapAll(); hud.slip('Back at your last rest', false, 2.2); break
      case 'dummyReset': hud.slip('Dummy re-plated', true, 1.0); break
      case 'winded': hud.slip('Winded', false, 1.1); break
      case 'dodgeRefused': hud.slip(e.reason === 'load' ? 'Too heavy to roll' : 'No stamina', false, 1.1); break
      case 'rest': world.setLit(e.muster, true); break
      case 'rested': { // [SAV-2]
        const ok = writeSave(state)
        hud.slip(ok ? 'Rested · saved' : 'Rested · saving is off', ok, 2.2)
        if (!scripted && !pilot && !slice && screen === 'play') openMuster()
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
  } else if (slice) {
    input = slicePilotInput(slice, state)
    cam.yaw = input.camYaw
    if (slice.cmd) { const r = command(state, slice.cmd); if (r.ok) { state = r.state; onEvents(r.events) } }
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
    ...query.pose(state, p), sprinting: p.sprinting, locked: !!p.lock,
  }
}
/** An enemy's view; its speed is read off how far it moved since the last drawn frame. */
function enemyView(e: Enemy, st: Stand, dt: number): FigureView {
  const f = fwdOf(e.yaw), r = rightOf(e.yaw)
  const vx = dt > 0 ? (e.pos.x - st.x) / dt : 0, vz = dt > 0 ? (e.pos.z - st.z) / dt : 0
  st.x = e.pos.x; st.z = e.pos.z
  return { x: e.pos.x, z: e.pos.z, yaw: e.yaw, fwdSpeed: vx * f.x + vz * f.z, sideSpeed: vx * r.x + vz * r.z, ...query.pose(state, e), sprinting: false, locked: e.ai.mode === 'fight' }
}
function drawTargets(dt: number, snap: boolean): void {
  for (const e of state.targets) {
    const st = stands.get(e.id)
    if (!st) continue
    const zone = state.player.lock?.id === e.id ? state.player.lock.zone : null
    if (st.dummy) { st.dummy.select(zone); st.dummy.setPlates(query.pose(state, e).plates); st.dummy.update(dt) }
    if (st.fig) { st.fig.select(zone); const v = enemyView(e, st, dt); if (snap) st.fig.snap(v); else st.fig.update(v, dt) }
  }
  syncDrops()
}
function snapAll(): void {
  figure.snap(viewOf())
  drawTargets(0, true)
}
const proj = new THREE.Vector3()
let reticleAt: { x: number; y: number } | null = null
let lastHud: Hud | null = null
function draw(dt: number): void {
  sceneTime += dt
  world.update(sceneTime, state.player.pos)
  world.sync(query.scene(state), dt)
  if (screen === 'title') cam.yaw += dt * 0.04
  figure.update(viewOf(), dt)
  drawTargets(dt, false)
  cam.apply(world.camera, state.player.pos, dt)
  soundFrame(dt)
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
    if (!pilot && !slice && !scripted) cam.turn(look.yaw, look.pitch)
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
      autopilot(on: boolean | 'slice'): { done: boolean }
      scene(): ReturnType<typeof world.drawn> & { open: string[] }
      muster(): ReturnType<typeof query.muster>
      openMuster(): void
      command(c: Command): boolean
      sliceGoal(): number
      audio(): { state: string; music: string | null; played: string[]; failures: string[]; master: number; any: boolean }
      give(o: { tally?: number; rivets?: number; barStock?: number; armory?: string[]; wrecked?: string[] }): void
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
      pilotAt(): 'off' | 'course' | 'duel' | 'done'
      figures(): { drops: number; player: ReturnType<Figure['shown']>; targets: Record<string, { plates: Partial<Record<string, string>>; weapon?: string; down?: boolean }> }
      device(): string
      parts(): { loaded: string[]; failed: string[]; tris: Record<string, number> }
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
  autopilot(on) { pilot = on === true ? createPilot(state.setup.seed) : null; slice = on === 'slice' ? createSlicePilot(state.setup.seed) : null; return { done: false } },
  scene: () => ({ ...world.drawn(), open: [...state.doors] }),
  muster: () => query.muster(state),
  openMuster: () => openMuster(),
  command: (c) => doCommand(c),
  sliceGoal: () => slice?.goal ?? -1,
  audio: () => ({ state: audioEngine.contextState(), music: audioEngine.musicState(), played: [...audioEngine.played], failures: audioEngine.failures(), master: audioEngine.settings.master, any: audioEngine.anyEnabled() }),
  /** Test hook: put Tally, stock or spare plates in the player's keeping (used to reach a menu state without earning it). */
  give(o) { Object.assign(state.player, o); const m = query.muster(state); if (m && screen === 'muster') musterView.render(m) },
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
  pilotDone: () => !!pilot?.done || !!slice?.done,
  pilotAt: () => (!pilot ? 'off' : pilot.done ? 'done' : pilot.duel ? 'duel' : 'course'),
  /** What the scene is drawing, for the tests that check plates come off [UI-8]. */
  figures: () => ({ drops: dropMeshes.size, player: figure.shown(), targets: Object.fromEntries([...stands].map(([id, st]) => [id, (st.fig ?? st.dummy)!.shown()])) }),
  device: () => lastDevice,
  parts: () => partsReport(),
  /** Test hook: stand the player somewhere (used to reach a spot without walking there). */
  place(x, z, yaw) { state.player.pos = { x, z }; state.player.vel = { x: 0, z: 0 }; if (yaw !== undefined) { state.player.yaw = yaw; cam.reset(yaw) } snapAll(); draw(DT) },
}

window.addEventListener('resize', () => world.resize())
toTitle()
requestAnimationFrame(loop)
