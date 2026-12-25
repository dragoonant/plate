// `?gallery`: every generated part and the assembled figures, close up, on a plain stage (KB recipe step 7).
//   ?gallery            all parts in a grid, labelled
//   ?gallery=<part>     one part, turning
//   ?gallery=figure     the enforcer; also &kind=warden|dummy|<enemy kind id> &pose=<name> &weapon=Baton|Blade|Maul &bare=head,legs
//                       &cracked=torso &yaw=<deg> &still
import * as THREE from 'three'
import type { PlateState, ZoneId } from '../engine/types.ts'
import { ZONES } from '../engine/types.ts'
import enemies from '../data/enemies.json' with { type: 'json' }
import gear from '../data/gear.json' with { type: 'json' }
import { createDummy, createEnforcer, createFigureFor } from './figure.ts'
import type { FigLook, FigureView } from './figure.ts'
import { PART_IDS, partMesh, partsReport } from './parts.ts'

export interface GalleryOptions { pose: string; weapon: string; bare: ZoneId[]; cracked: ZoneId[]; yaw: number; kind: string }
declare global { interface Window { __gallery: { ready: boolean; report: ReturnType<typeof partsReport>; set(o: Partial<GalleryOptions>): void; poses: string[] } } }

const base = (): FigureView => ({ x: 0, z: 0, yaw: 0, fwdSpeed: 0, sideSpeed: 0, act: 'free', actU: 0, sprinting: false, locked: false, guarding: false, atk: null, stun: null, plates: { head: 'intact', torso: 'intact', leadArm: 'intact', offArm: 'intact', legs: 'intact' }, weapon: 'Baton' })
const POSES: Record<string, (v: FigureView) => void> = {
  idle: () => {},
  ready: (v) => { v.locked = true },
  walk: (v) => { v.fwdSpeed = 1.6 },
  run: (v) => { v.fwdSpeed = 4.2 },
  sprint: (v) => { v.fwdSpeed = 6; v.sprinting = true },
  guard: (v) => { v.guarding = true; v.locked = true },
  'overhead-windup': (v) => { v.atk = { arc: 'overhead', phase: 'windup', u: 1 } },
  'overhead-hit': (v) => { v.atk = { arc: 'overhead', phase: 'active', u: 1 } },
  'swing-windup': (v) => { v.atk = { arc: 'horizontal', phase: 'windup', u: 1 } },
  'swing-hit': (v) => { v.atk = { arc: 'horizontal', phase: 'active', u: 1 } },
  'thrust-windup': (v) => { v.atk = { arc: 'thrust', phase: 'windup', u: 1 } },
  'thrust-hit': (v) => { v.atk = { arc: 'thrust', phase: 'active', u: 1 } },
  'sweep-hit': (v) => { v.atk = { arc: 'sweep', phase: 'active', u: 1 } },
  parry: (v) => { v.act = 'parry'; v.actU = 0.22 },
  roll: (v) => { v.act = 'roll'; v.actU = 0.4 },
  backstep: (v) => { v.act = 'backstep'; v.actU = 0.5 },
  rest: (v) => { v.act = 'rest'; v.actU = 0.5 },
  stim: (v) => { v.act = 'item'; v.actU = 0.5 },
  staggered: (v) => { v.stun = 'stagger'; v.act = 'stun' },
  floored: (v) => { v.stun = 'floored'; v.act = 'stun' },
  dead: (v) => { v.act = 'dead' },
}

export async function runGallery(canvas: HTMLCanvasElement, params: URLSearchParams): Promise<never> {
  document.querySelector<HTMLElement>('#ui')!.hidden = true
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x6f7478)
  scene.add(new THREE.HemisphereLight(0xffffff, 0x50555a, 1.5))
  const key = new THREE.DirectionalLight(0xfff1dc, 2.2); key.position.set(2.5, 4, 3.5); scene.add(key)
  const fill = new THREE.DirectionalLight(0xbfd0ff, 0.6); fill.position.set(-3, 2, -2); scene.add(fill)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ color: 0x5d6266, roughness: 1 }))
  floor.rotation.x = -Math.PI / 2; scene.add(floor)
  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 80)
  const what = params.get('gallery') || 'all'
  const labels = document.createElement('div')
  labels.style.cssText = 'position:fixed;inset:0;pointer-events:none;font:700 13px "Courier Prime",monospace;color:#fff'
  document.body.append(labels)
  const tags: { el: HTMLElement; at: THREE.Vector3 }[] = []
  const tag = (text: string, at: THREE.Vector3) => { const el = document.createElement('span'); el.textContent = text; el.style.cssText = 'position:absolute;transform:translate(-50%,0);background:#000a;padding:1px 6px;white-space:nowrap'; labels.append(el); tags.push({ el, at }) }
  const turning: THREE.Object3D[] = []
  let tick: (dt: number) => void = () => {}
  let look = new THREE.Vector3(0, 0.9, 0), dist = 4.2
  const opt: GalleryOptions = { pose: params.get('pose') ?? 'idle', weapon: params.get('weapon') ?? 'Baton', bare: (params.get('bare') ?? '').split(',').filter(Boolean) as ZoneId[], cracked: (params.get('cracked') ?? '').split(',').filter(Boolean) as ZoneId[], yaw: Number(params.get('yaw') ?? 25), kind: params.get('kind') ?? 'player' }
  const plates = (): Record<ZoneId, PlateState> => Object.fromEntries(ZONES.map((z) => [z, opt.bare.includes(z) ? 'exposed' : opt.cracked.includes(z) ? 'cracked' : 'intact'])) as Record<ZoneId, PlateState>
  let apply: () => void = () => {}

  if (what === 'figure') {
    if (opt.kind === 'dummy') {
      const d = createDummy({ headY: 1.62, torsoY: 1.2, armY: 1.25, armX: 0.42, legsY: 0.5, radius: 0.45 })
      scene.add(d.root)
      apply = () => { d.setPlates(plates()); d.root.rotation.y = (opt.yaw * Math.PI) / 180; d.update(0.016) }
    } else {
      const foe = (enemies.kinds as unknown as Record<string, { look?: FigLook; kit?: string }>)[opt.kind]
      // an enemy kind is dressed from its own kit: the plates it wears, the weapon it carries
      const kit = foe?.kit ? (gear.kits as unknown as Record<string, { weapons: string[]; shield: string | null; plates: Record<ZoneId, string | null> }>)[foe.kit] : undefined
      if (kit) {
        if (!params.has('weapon')) opt.weapon = (gear.weapons as unknown as Record<string, { cls: string }>)[kit.weapons[0]]?.cls ?? opt.weapon
        if (!params.has('bare')) opt.bare = ZONES.filter((z) => !kit.plates[z])
      }
      const fig = foe?.look && opt.kind !== 'warden' ? createFigureFor(foe.look) : createEnforcer(opt.kind === 'warden' ? 'warden' : 'player')
      scene.add(fig.root)
      const view = (): FigureView => { const v = base(); v.weapon = opt.weapon; v.plates = plates(); if (kit) v.shield = kit.shield; v.yaw = (opt.yaw * Math.PI) / 180; (POSES[opt.pose] ?? POSES.idle)(v); return v }
      apply = () => { fig.snap(view()); for (let i = 0; i < 90; i++) fig.update(view(), 1 / 60) }
      if (!params.has('still')) tick = (dt) => fig.update(view(), dt)
    }
    apply()
  } else if (what === 'all') {
    // a wall chart: rows stacked up the screen, so no part stands in front of another's label
    const cols = 7, rows = Math.ceil(PART_IDS.length / cols)
    floor.visible = false
    PART_IDS.forEach((id, i) => {
      const m = partMesh(id, 0.9)
      const x = ((i % cols) - (cols - 1) / 2) * 1.3, y = (rows - 1 - Math.floor(i / cols)) * 1.45
      if (m) { m.position.set(x, y + 0.6, 0); scene.add(m); turning.push(m) }
      tag(m ? id : `${id} (failed)`, new THREE.Vector3(x, y + 0.08, 0))
    })
    look = new THREE.Vector3(0, rows * 0.72, 0); dist = 2.2 + rows * 2.9
  } else {
    const m = partMesh(what, 1)
    if (m) { m.position.y = 0.6; scene.add(m); turning.push(m); m.rotation.y = (opt.yaw * Math.PI) / 180 }
    look = new THREE.Vector3(0, 0.6, 0); dist = 3.2
  }

  window.__gallery = { ready: true, report: partsReport(), poses: Object.keys(POSES), set(o) { Object.assign(opt, o); apply(); for (const m of turning) m.rotation.y = (opt.yaw * Math.PI) / 180; draw(0) } }
  const v = new THREE.Vector3()
  function draw(dt: number): void {
    const w = window.innerWidth, h = window.innerHeight
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix() }
    const far = dist * Math.max(1, 1.15 / camera.aspect)
    camera.position.set(look.x, look.y + far * 0.2, look.z + far)
    camera.lookAt(look)
    if (!params.has('still')) for (const m of turning) m.rotation.y += dt * 0.6
    tick(dt)
    renderer.render(scene, camera)
    for (const t of tags) { v.copy(t.at).project(camera); t.el.style.left = `${(v.x * 0.5 + 0.5) * w}px`; t.el.style.top = `${(-v.y * 0.5 + 0.5) * h}px` }
  }
  let last = performance.now()
  const loop = (now: number) => { draw(Math.min(0.05, (now - last) / 1000)); last = now; requestAnimationFrame(loop) }
  requestAnimationFrame(loop)
  return new Promise<never>(() => {})
}
