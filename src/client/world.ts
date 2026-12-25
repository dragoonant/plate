// One renderer for the session and the test corridor's scenery, built from the level's solids. Everything here is
// stand-in geometry and paint made in code; generated models arrive in M3.
import * as THREE from 'three'
import type { LevelDef } from '../engine/types.ts'

export const PAINT = {
  concrete: 0x8d9499,
  concreteDark: 0x4b5156,
  floor: 0x565c60,
  enamel: 0xece8dd,
  sodium: 0xf2a23a,
  oxide: 0xa5432c,
  undersuit: 0x14171a,
  locker: 0x5f6f6a,
  blanket: 0x6b6f5a,
}

export interface World {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  resize(): void
  render(): void
  /** light or dim a Muster Point's lamp */
  setLit(musterId: string, lit: boolean): void
  /** seconds of scenery animation (lamp flicker); `focus` is where the player stands, for the lamps that are lit */
  update(t: number, focus?: { x: number; z: number }): void
  /** doors, things to take, the locker tag and bolts in flight, from query.scene [UI-10] */
  sync(v: { open: string[]; pickups: string[]; tag: { x: number; z: number } | null; shots: { id: string; x: number; z: number; yaw: number }[] }, dt: number): void
  /** what of that is drawn now, for the tests */
  drawn(): { doorsShut: string[]; pickups: string[]; tag: boolean; shots: number; lights: number }
}

/** A small deterministic generator for the painted textures, so every load looks the same. */
function mulberry(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function concreteTexture(seed: number, base: string, lines: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  const rnd = mulberry(seed)
  g.fillStyle = base
  g.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 2600; i++) { // speckle
    const v = rnd()
    g.fillStyle = v > 0.5 ? `rgba(255,255,255,${0.02 + rnd() * 0.05})` : `rgba(0,0,0,${0.03 + rnd() * 0.08})`
    g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 2, 1 + rnd() * 2)
  }
  for (let i = 0; i < 14; i++) { // stains
    const x = rnd() * 256, y = rnd() * 256, r = 12 + rnd() * 40
    const grad = g.createRadialGradient(x, y, 0, x, y, r)
    grad.addColorStop(0, `rgba(0,0,0,${0.05 + rnd() * 0.08})`)
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = grad
    g.fillRect(x - r, y - r, r * 2, r * 2)
  }
  if (lines) { // formwork seams and tie holes
    g.strokeStyle = 'rgba(0,0,0,0.22)'
    g.lineWidth = 2
    g.strokeRect(1, 1, 254, 254)
    g.fillStyle = 'rgba(0,0,0,0.3)'
    for (const [x, y] of [[40, 40], [216, 40], [40, 216], [216, 216]]) { g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill() }
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

/** Stencilled paint on a transparent plane. */
function stencil(text: string, color: string, w: number, h: number): THREE.Mesh {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = Math.max(32, Math.round((512 * h) / w))
  const g = c.getContext('2d')!
  let size = c.height * 0.78
  g.font = `${size}px 'Saira Stencil One', Impact, sans-serif`
  const tw = g.measureText(text).width
  if (tw > 480) { size *= 480 / tw; g.font = `${size}px 'Saira Stencil One', Impact, sans-serif` }
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = color
  g.fillText(text, 256, c.height / 2)
  // wear: scrape bits of the paint away
  const rnd = mulberry(text.length * 131 + 7)
  g.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(0,0,0,${0.3 + rnd() * 0.6})`; g.fillRect(rnd() * 512, rnd() * c.height, 1 + rnd() * 5, 1 + rnd() * 2) }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.9, metalness: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }))
  m.renderOrder = 1
  return m
}

function hazardTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 128; c.height = 32
  const g = c.getContext('2d')!
  g.fillStyle = '#f2a23a'
  g.fillRect(0, 0, 128, 32)
  g.fillStyle = '#1d2023'
  for (let x = -32; x < 160; x += 32) { g.beginPath(); g.moveTo(x, 32); g.lineTo(x + 16, 32); g.lineTo(x + 48, 0); g.lineTo(x + 32, 0); g.closePath(); g.fill() }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export function createWorld(canvas: HTMLCanvasElement, L: LevelDef, makePickup?: (what: string) => THREE.Object3D | null): World {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  const phone = window.matchMedia?.('(pointer: coarse)').matches ?? false
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, phone ? 1.5 : 2))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.15

  const scene = new THREE.Scene()
  const haze = new THREE.Color(0x1a1c1d)
  scene.background = haze
  scene.fog = new THREE.Fog(haze, 9, 34)
  const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.08, 80)

  scene.add(new THREE.HemisphereLight(0x8fa0b0, 0x2a2622, 0.55))
  const H = L.wallHeight
  const B = L.bounds
  const wallTex = concreteTexture(11, '#8d9499', true)
  const floorTex = concreteTexture(23, '#5f6468', false)
  const wallMatOld = (w: number, h: number) => { const t = wallTex.clone(); t.repeat.set(Math.max(1, Math.round(w / 1.7)), Math.max(1, Math.round(h / 1.7))); t.needsUpdate = true; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.94, metalness: 0 }) }

  // one material for every wall: the boxes carry their own texture coordinates, in metres, so nothing is cloned
  const sharedWall = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.9, metalness: 0.02 })
  wallTex.wrapS = wallTex.wrapT = THREE.RepeatWrapping
  const metreBox = (w: number, h: number, d: number): THREE.BoxGeometry => {
    const g = new THREE.BoxGeometry(w, h, d)
    const uv = g.attributes.uv as THREE.BufferAttribute
    const span: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]
    for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(span[f][0] / 1.7)), uv.getY(i) * Math.max(1, Math.round(span[f][1] / 1.7))) }
    return g
  }
  const wallMat = (_w: number, _h: number) => sharedWall
  void wallMatOld
  const dadoMat = new THREE.MeshStandardMaterial({ color: PAINT.concreteDark, roughness: 0.8 })
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x6b3324, roughness: 0.88, metalness: 0.12 })
  const bandMat = new THREE.MeshStandardMaterial({ color: PAINT.concreteDark, roughness: 0.5, metalness: 0.6 })

  // floor and ceiling
  const fw = B.x1 - B.x0, fd = B.z1 - B.z0
  floorTex.repeat.set(fw / 2.4, fd / 2.4)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(fw, fd), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.82, metalness: 0.05 }))
  floor.rotation.x = -Math.PI / 2
  floor.position.set((B.x0 + B.x1) / 2, 0, (B.z0 + B.z1) / 2)
  scene.add(floor)
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(fw, fd), new THREE.MeshStandardMaterial({ color: 0x33383b, roughness: 1 }))
  ceil.rotation.x = Math.PI / 2
  ceil.position.set((B.x0 + B.x1) / 2, H, (B.z0 + B.z1) / 2)
  scene.add(ceil)

  // solids
  const hzBar = hazardTexture(); hzBar.repeat.set(3, 1)
  const barMat = new THREE.MeshStandardMaterial({ map: hzBar, roughness: 0.8 })
  for (const s of L.solids) {
    const w = s.x1 - s.x0, d = s.z1 - s.z0
    const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2
    const kind = /locker|shelf/.test(s.id) ? 'locker' : /cot/.test(s.id) ? 'cot' : /barricade/.test(s.id) ? 'barricade' : s.h < 2 ? 'crate' : 'wall'
    if (kind === 'wall') {
      const m = new THREE.Mesh(metreBox(w, s.h, d), wallMat(Math.max(w, d), s.h))
      m.position.set(cx, s.h / 2, cz)
      scene.add(m)
      // a dark painted dado along the foot of every wall
      const dado = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.9, d + 0.02), dadoMat)
      dado.position.set(cx, 0.45, cz)
      scene.add(dado)
    } else if (kind === 'barricade') { // a riot barrier: steel legs, a striped board
      const board = new THREE.Mesh(new THREE.BoxGeometry(w, s.h * 0.55, Math.min(d, 0.12)), barMat)
      board.position.set(cx, s.h * 0.7, cz)
      scene.add(board)
      for (const k of [-1, 1]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, s.h, d), bandMat); leg.position.set(cx + k * (w / 2 - 0.1), s.h / 2, cz); scene.add(leg) }
    } else if (kind === 'crate') {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, s.h, d), crateMat)
      m.position.set(cx, s.h / 2, cz)
      scene.add(m)
      const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, 0.1, d + 0.03), bandMat)
      band.position.set(cx, s.h * 0.72, cz)
      scene.add(band)
      if (s.id === 'crate') {
        const mark = stencil('RATIONS 12', '#ece8dd', 0.9, 0.22)
        mark.position.set(s.x1 + 0.012, s.h * 0.4, cz)
        mark.rotation.y = Math.PI / 2
        scene.add(mark)
      }
    } else if (kind === 'locker') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, s.h, d), new THREE.MeshStandardMaterial({ color: PAINT.locker, roughness: 0.55, metalness: 0.55 }))
      body.position.set(cx, s.h / 2, cz)
      scene.add(body)
      const near = L.musters.reduce((b, m) => (Math.hypot(m.x - cx, m.z - cz) < Math.hypot(b.x - cx, b.z - cz) ? m : b), L.musters[0])
      const faceX = near && near.x > cx ? s.x1 + 0.012 : s.x0 - 0.012
      for (const k of [-1, 0, 1]) { // three doors with vents
        const door = new THREE.Mesh(new THREE.BoxGeometry(0.02, s.h - 0.16, d / 3 - 0.05), new THREE.MeshStandardMaterial({ color: 0x6f807a, roughness: 0.5, metalness: 0.55 }))
        door.position.set(faceX, s.h / 2, cz + (k * d) / 3)
        scene.add(door)
        const vent = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, d / 3 - 0.2), new THREE.MeshStandardMaterial({ color: PAINT.undersuit, roughness: 0.9 }))
        vent.position.set(faceX + Math.sign(faceX - cx) * 0.008, s.h - 0.32, cz + (k * d) / 3)
        scene.add(vent)
      }
    } else { // cot
      const frame = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), new THREE.MeshStandardMaterial({ color: PAINT.concreteDark, roughness: 0.5, metalness: 0.6 }))
      frame.position.set(cx, s.h - 0.14, cz)
      scene.add(frame)
      const bed = new THREE.Mesh(new THREE.BoxGeometry(w - 0.08, 0.12, d - 0.08), new THREE.MeshStandardMaterial({ color: PAINT.blanket, roughness: 1 }))
      bed.position.set(cx, s.h - 0.04, cz)
      scene.add(bed)
      for (const [lx, lz] of [[s.x0 + 0.06, s.z0 + 0.06], [s.x1 - 0.06, s.z0 + 0.06], [s.x0 + 0.06, s.z1 - 0.06], [s.x1 - 0.06, s.z1 - 0.06]]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, s.h - 0.14, 0.05), frame.material)
        leg.position.set(lx, (s.h - 0.14) / 2, lz)
        scene.add(leg)
      }
    }
  }

  // paint: a worn centre line, a hazard threshold at each doorway-width gap, and stencilled signs
  const line = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 15.5), new THREE.MeshStandardMaterial({ color: PAINT.enamel, roughness: 0.9, transparent: true, opacity: 0.4, polygonOffset: true, polygonOffsetFactor: -2 }))
  line.rotation.x = -Math.PI / 2
  line.position.set(0, 0.004, 9.2)
  scene.add(line)
  const hz = hazardTexture()
  hz.repeat.set(4, 1)
  const threshold = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.5), new THREE.MeshStandardMaterial({ map: hz, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2 }))
  threshold.rotation.x = -Math.PI / 2
  threshold.position.set(0, 0.005, 18.3)
  scene.add(threshold)
  const sign = (text: string, w: number, h: number, x: number, y: number, z: number, ry: number, color = '#ece8dd') => { const m = stencil(text, color, w, h); m.position.set(x, y, z); m.rotation.y = ry; scene.add(m) }
  sign('B-03', 2.2, 0.9, -2.488, 1.9, 5.5, Math.PI / 2)
  sign('DUTY STATION', 2.6, 0.42, 2.488, 2.25, 2.2, -Math.PI / 2, '#f2a23a')
  sign('DRILL HALL', 2.2, 0.42, 0, 2.75, 17.988, Math.PI)
  sign('WARDENS ONLY', 2.4, 0.34, -4.4, 2.1, 17.988, Math.PI)
  sign('HOLDING YARD', 2.6, 0.42, -3.4, 2.3, 35.988, Math.PI)
  sign('STAND CLEAR OF THE DUMMY', 3.4, 0.3, 3.4, 2.1, 35.988, Math.PI, '#f2a23a')
  const yardStep = threshold.clone()
  yardStep.position.set(0, 0.005, 36.3)
  scene.add(yardStep)
  const arrow = stencil('MUSTER  >>', '#ece8dd', 1.8, 0.32)
  arrow.position.set(2.488, 1.55, 2.2)
  arrow.rotation.y = -Math.PI / 2
  scene.add(arrow)

  // ceiling pipes down the corridor and across the hall
  const pipeMat = new THREE.MeshStandardMaterial({ color: 0x3d4347, roughness: 0.5, metalness: 0.7 })
  for (const [x, r] of [[-1.9, 0.09], [-1.65, 0.05], [1.95, 0.07]] as const) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 18, 10), pipeMat)
    p.rotation.x = Math.PI / 2
    p.position.set(x, H - 0.25, 9)
    scene.add(p)
  }
  const cross = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 14, 10), pipeMat)
  cross.rotation.z = Math.PI / 2
  cross.position.set(0, H - 0.25, 26.5)
  scene.add(cross)

  // sodium lamps: a caged fixture under the ceiling and a point light
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x2b2f31, emissive: PAINT.sodium, emissiveIntensity: 2.2, roughness: 0.4 })
  // Only a handful of lights are ever lit: a pool of them is moved to the lamps nearest the player [UI-12].
  interface Site { x: number; y: number; z: number; color: number; power: number; range: number; phase: number; muster?: string }
  const sites: Site[] = []
  L.lamps.forEach((l, i) => {
    const isMuster = L.musters.some((m) => Math.hypot(m.x - l.x, m.z - l.z) < 1.5)
    if (isMuster) return // the duty station's own lamp is the Muster Point's light, added below
    const fixture = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.2), lampMat)
    fixture.position.set(l.x, H - 0.06, l.z)
    scene.add(fixture)
    sites.push({ x: l.x, y: H - 0.5, z: l.z, color: 0xffa64a, power: 16, range: 13, phase: i * 1.7 })
  })
  const POOL = 6
  const pool = Array.from({ length: POOL }, () => { const light = new THREE.PointLight(0xffa64a, 0, 13, 1.7); scene.add(light); return light })

  // Muster Points: a lamp over the locker that comes on when you have rested there, and a duty board
  const musterLights = new Map<string, { light: Site; bulb: THREE.MeshStandardMaterial; pilot: THREE.MeshStandardMaterial }>()
  for (const m of L.musters) {
    const bulb = new THREE.MeshStandardMaterial({ color: 0x2b2f31, emissive: PAINT.sodium, emissiveIntensity: 0.05, roughness: 0.4 })
    const fixture = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.6), bulb)
    fixture.position.set(m.x + 0.6, H - 0.07, m.z)
    scene.add(fixture)
    const site: Site = { x: m.x + 0.3, y: H - 0.6, z: m.z, color: 0xffb060, power: 3, range: 9, phase: 0, muster: m.id }
    sites.push(site)
    const light = site
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.0, 0.04), new THREE.MeshStandardMaterial({ color: 0x3a3f42, roughness: 0.9 }))
    board.position.set(m.x - 0.4, 1.6, m.z - 2 + 0.03)
    scene.add(board)
    const rnd = mulberry(77)
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) { // duty cards in their slots, a few missing
      if (rnd() < 0.25) continue
      const card = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.012), new THREE.MeshStandardMaterial({ color: rnd() < 0.2 ? PAINT.sodium : 0xdcd6c6, roughness: 0.95 }))
      card.position.set(m.x - 0.4 - 0.52 + c * 0.35, 1.6 + 0.3 - r * 0.3, m.z - 2 + 0.058)
      card.rotation.z = (rnd() - 0.5) * 0.06
      scene.add(card)
    }
    const title = stencil('DUTY ROSTER', '#ece8dd', 1.3, 0.2)
    title.position.set(m.x - 0.4, 2.25, m.z - 2 + 0.012)
    scene.add(title)
    const pilot = new THREE.MeshStandardMaterial({ color: 0x220806, emissive: PAINT.oxide, emissiveIntensity: 1.6 })
    const pilotLamp = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), pilot)
    pilotLamp.position.set(m.x + 0.985, 2.05, m.z)
    scene.add(pilotLamp)
    musterLights.set(m.id, { light, bulb, pilot })
  }

  // ---- doors [DOOR-1]: a shutter or a gate lifts into the ceiling; a false panel is a wall until it is broken
  const shutterMat = new THREE.MeshStandardMaterial({ color: 0x4a5055, roughness: 0.5, metalness: 0.65 })
  const hzDoor = hazardTexture(); hzDoor.repeat.set(3, 1)
  const stripeMat = new THREE.MeshStandardMaterial({ map: hzDoor, roughness: 0.8 })
  const doors = new Map<string, { kind: string; mesh: THREE.Object3D; rubble: THREE.Object3D; lift: number; h: number }>()
  for (const d of L.doors ?? []) {
    const w = d.x1 - d.x0, dp = d.z1 - d.z0, cx = (d.x0 + d.x1) / 2, cz = (d.z0 + d.z1) / 2
    const g = new THREE.Group()
    g.position.set(cx, d.h / 2, cz)
    const rubble = new THREE.Group()
    if (d.kind === 'panel') {
      // a little newer than the wall round it: the paint is cleaner and the dado does not quite line up
      const face = new THREE.Mesh(metreBox(w - 0.04, d.h, dp), new THREE.MeshStandardMaterial({ map: wallTex, color: 0xdfe3e6, roughness: 0.85 }))
      g.add(face)
      const dado = new THREE.Mesh(new THREE.BoxGeometry(w + 0.0, 0.82, dp + 0.02), dadoMat); dado.position.y = -d.h / 2 + 0.41; g.add(dado)
      const rnd = mulberry(5)
      for (let i = 0; i < 9; i++) { const sz = 0.12 + rnd() * 0.22; const c = new THREE.Mesh(new THREE.BoxGeometry(sz, sz * 0.6, sz * 0.8), sharedWall); c.position.set(cx + (rnd() - 0.5) * (w + 1.2), sz * 0.3, cz + (rnd() - 0.5) * (dp + 0.4)); c.rotation.y = rnd() * 3; rubble.add(c) }
      rubble.visible = false
      scene.add(rubble)
    } else if (d.kind === 'gate') {
      const long = Math.max(w, dp), alongX = w >= dp
      for (let i = 0; i <= 8; i++) { const bar = new THREE.Mesh(new THREE.BoxGeometry(alongX ? 0.07 : 0.1, d.h, alongX ? 0.1 : 0.07), shutterMat); bar.position.set(alongX ? -long / 2 + (i * long) / 8 : 0, 0, alongX ? 0 : -long / 2 + (i * long) / 8); g.add(bar) }
      for (const y of [-d.h / 2 + 0.3, 0, d.h / 2 - 0.3]) { const rail = new THREE.Mesh(new THREE.BoxGeometry(alongX ? long : 0.12, 0.1, alongX ? 0.12 : long), shutterMat); rail.position.y = y; g.add(rail) }
    } else {
      g.add(new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.12, w * 0.5), d.h, Math.max(0.12, dp)), shutterMat))
      const along = dp > w
      for (const k of [-1, 1]) { const band = new THREE.Mesh(new THREE.BoxGeometry(along ? 0.02 : w, 0.3, along ? dp : 0.02), stripeMat); band.position.set(along ? k * (w * 0.25 + 0.012) : 0, -d.h / 2 + 1.1, along ? 0 : k * (dp * 0.5 + 0.012)); g.add(band) }
      // the handle: a lit box on the side it opens from
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.26, 0.16), new THREE.MeshStandardMaterial({ color: 0x2b2f31, emissive: PAINT.sodium, emissiveIntensity: 1.4 }))
      const hx = Math.sign(d.handle.x - cx), hz2 = Math.sign(d.handle.z - cz)
      box.position.set(along ? cx + hx * (w / 2 + 0.09) : cx + w / 2 + 0.3, 1.2, along ? cz + dp / 2 + 0.3 : cz + hz2 * (dp / 2 + 0.09))
      scene.add(box)
    }
    scene.add(g)
    doors.set(d.id, { kind: d.kind, mesh: g, rubble, lift: 0, h: d.h })
  }

  // ---- things to take [PICK-1]: a small case with a light on it
  const takes = new Map<string, { mesh: THREE.Object3D; glint: THREE.MeshStandardMaterial; phase: number }>()
  ;(L.pickups ?? []).forEach((k, i) => {
    const glint = new THREE.MeshStandardMaterial({ color: 0x2b2f31, emissive: PAINT.sodium, emissiveIntensity: 1.5 })
    const g = new THREE.Group()
    const made = makePickup?.(k.item === 'plate' ? `plate:${k.plate}` : k.item)
    if (made) g.add(made)
    else {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.24), crateMat); body.position.y = 0.1; g.add(body)
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.04, 0.26), bandMat); lid.position.y = 0.21; g.add(lid)
    }
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), glint); lamp.position.y = made ? 0.5 : 0.27; g.add(lamp)
    g.position.set(k.x, 0, k.z)
    scene.add(g)
    takes.set(k.id, { mesh: g, glint, phase: i * 1.3 })
  })
  // the locker tag that holds dropped Tally [DEATH-5]
  const tagMat = new THREE.MeshStandardMaterial({ color: 0x3a2a10, emissive: PAINT.sodium, emissiveIntensity: 2 })
  const tagMesh = new THREE.Group()
  { const plate = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.02), tagMat); tagMesh.add(plate); const post = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.5, 0.02), bandMat); post.position.y = -0.3; tagMesh.add(post) }
  tagMesh.visible = false
  scene.add(tagMesh)
  // bolts in flight [SHOT-2]
  const boltMat = new THREE.MeshStandardMaterial({ color: 0x40464a, emissive: 0xffd9a0, emissiveIntensity: 1.8 })
  const bolts = Array.from({ length: 6 }, () => { const b = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.6), boltMat); b.visible = false; scene.add(b); return b })
  let shotsShown = 0, lightsOn = 0

  // signs from the level's data
  for (const q of L.signs ?? []) sign(q.text, q.w, q.h, q.x, q.y, q.z, q.ry, q.color ?? '#ece8dd')

  const world: World = {
    renderer, scene, camera,
    resize() {
      const w = window.innerWidth, h = window.innerHeight
      renderer.setSize(w, h, false)
      camera.aspect = w / Math.max(1, h)
      camera.fov = camera.aspect < 1 ? 74 : 58
      camera.updateProjectionMatrix()
    },
    render() { renderer.render(scene, camera) },
    setLit(id, lit) {
      const m = musterLights.get(id)
      if (!m) return
      m.light.power = lit ? 20 : 3
      m.bulb.emissiveIntensity = lit ? 2.4 : 0.05
      m.pilot.emissive.setHex(lit ? PAINT.sodium : PAINT.oxide)
    },
    update(t, focus) {
      const fx = focus?.x ?? camera.position.x, fz = focus?.z ?? camera.position.z
      for (const q of sites) (q as Site & { d?: number }).d = Math.hypot(q.x - fx, q.z - fz)
      const order = [...sites].sort((a, b) => (a as Site & { d: number }).d - (b as Site & { d: number }).d)
      const edge = order.length > POOL ? (order[POOL] as Site & { d: number }).d : Infinity
      lightsOn = 0
      for (let i = 0; i < POOL; i++) {
        const q = order[i] as (Site & { d: number }) | undefined
        const light = pool[i]
        if (!q) { light.intensity = 0; continue }
        // the farthest lit lamp fades out as the next one is about to take its place, so nothing pops
        const fade = Math.max(0, Math.min(1, (edge - q.d) / 3))
        light.position.set(q.x, q.y, q.z)
        light.color.setHex(q.color)
        light.distance = q.range
        light.intensity = q.power * fade * (q.muster ? 1 : 0.94 + 0.06 * Math.sin(t * 9 + q.phase) * Math.sin(t * 2.3 + q.phase * 2))
        if (light.intensity > 0.01) lightsOn++
      }
      for (const k of takes.values()) { k.glint.emissiveIntensity = 1.2 + 0.9 * Math.sin(t * 4 + k.phase); k.mesh.rotation.y = t * 0.6 + k.phase }
      tagMat.emissiveIntensity = 1.6 + 1.0 * Math.sin(t * 5)
    },
    sync(v, dt) {
      for (const [id, door] of doors) {
        const open = v.open.includes(id)
        if (door.kind === 'panel') { door.mesh.visible = !open; door.rubble.visible = open; continue }
        door.lift += ((open ? 1 : 0) - door.lift) * (dt <= 0 ? 1 : 1 - Math.exp(-5 * dt))
        door.mesh.position.y = door.h / 2 + door.lift * (door.h - 0.25)
      }
      for (const [id, k] of takes) k.mesh.visible = v.pickups.includes(id)
      tagMesh.visible = !!v.tag
      if (v.tag) tagMesh.position.set(v.tag.x, 0.55, v.tag.z)
      for (let i = 0; i < bolts.length; i++) {
        const b = v.shots[i]
        bolts[i].visible = !!b
        if (b) { bolts[i].position.set(b.x, 1.2, b.z); bolts[i].rotation.y = b.yaw }
      }
      shotsShown = Math.min(bolts.length, v.shots.length)
    },
    drawn: () => ({ doorsShut: [...doors].filter(([, d]) => (d.kind === 'panel' ? d.mesh.visible : d.lift < 0.5)).map(([id]) => id), pickups: [...takes].filter(([, k]) => k.mesh.visible).map(([id]) => id), tag: tagMesh.visible, shots: shotsShown, lights: lightsOn }),
  }
  world.resize()
  return world
}
