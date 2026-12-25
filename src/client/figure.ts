// Stand-in figures built from boxes: the enforcer (an adult of 1.8 m, 7.5 head-heights, undersuit with plates on the
// five zones) and the drill dummy. Every part hangs off one joint, the way the generated rigid parts will in M3 (D6).
// Poses are computed fresh each frame from the engine's state and eased, so moves blend without a clip library.
import * as THREE from 'three'
import type { Act, Arc, PlateState, StunKind, ZoneId } from '../engine/types.ts'
import { ZONES } from '../engine/types.ts'
import { PAINT } from './world.ts'

const box = (w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
  m.position.set(x, y, z)
  return m
}
const joint = (parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group => {
  const g = new THREE.Group()
  g.position.set(x, y, z)
  parent.add(g)
  return g
}

export interface FigureView {
  x: number
  z: number
  yaw: number
  /** ground speed along the facing and to the facing's right, m/s */
  fwdSpeed: number
  sideSpeed: number
  act: Act
  /** 0..1 through the current roll, backstep or rest */
  actU: number
  sprinting: boolean
  locked: boolean
  guarding: boolean
  /** the attack under way: its arc, where in it, and 0..1 through that part */
  atk: null | { arc: Arc; phase: 'windup' | 'active' | 'recover'; u: number }
  stun: StunKind | null
  plates: Record<ZoneId, PlateState>
  /** the weapon class in hand: 'Baton', 'Blade' or '' */
  weapon: string
}

export interface Figure {
  root: THREE.Group
  update(v: FigureView, dt: number): void
  /** snap to a view with no easing (a new game, Continue) */
  snap(v: FigureView): void
  setVisible(on: boolean): void
  /** paint the chosen zone's plate, or none */
  select(zone: ZoneId | null): void
  /** a flinch when struck */
  flinch(): void
  /** what is drawn now: each zone's plate state, the weapon in hand, and whether the figure is laid out */
  shown(): { plates: Partial<Record<ZoneId, PlateState>>; weapon: string; down: boolean }
}

interface Pose {
  bodyY: number; tumble: number; lean: number; twist: number; spine: number; head: number
  thighL: number; thighR: number; shinL: number; shinR: number; splay: number
  armL: number; armR: number; foreL: number; foreR: number; armOut: number
}
const REST: Pose = { bodyY: 0, tumble: 0, lean: 0, twist: 0, spine: 0, head: 0, thighL: 0, thighR: 0, shinL: 0, shinR: 0, splay: 0, armL: 0, armR: 0, foreL: -0.15, foreR: -0.15, armOut: 0.06 }

const CRACKED = new THREE.Color(0x4a3f3a)
/** Plate meshes by zone, each with its own material so it can be cracked, lit or taken off [UI-8]. */
class Plating {
  private parts: Record<ZoneId, { mesh: THREE.Mesh; base: THREE.Color }[]> = { head: [], torso: [], leadArm: [], offArm: [], legs: [] }
  private marks: Record<ZoneId, THREE.Mesh[]> = { head: [], torso: [], leadArm: [], offArm: [], legs: [] }
  private shown: Partial<Record<ZoneId, PlateState>> = {}
  private chosen: ZoneId | null = null
  private crackMat = new THREE.MeshStandardMaterial({ color: PAINT.oxide, roughness: 0.9 })
  /** Register a plate mesh; it gets its own material. A crack mark is laid across its front face. */
  add<M extends THREE.Mesh>(zone: ZoneId, mesh: M, mark = true): M {
    const mat = (mesh.material as THREE.MeshStandardMaterial).clone()
    mat.emissive = new THREE.Color(PAINT.sodium); mat.emissiveIntensity = 0
    mesh.material = mat
    this.parts[zone].push({ mesh, base: mat.color.clone() })
    if (mark) {
      const g = mesh.geometry as THREE.BoxGeometry
      const { width: w, height: h, depth: d } = g.parameters
      for (const [dx, rot, len] of [[-0.12, 0.5, 0.9], [0.14, -0.7, 0.6]] as const) {
        const c = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.012, w * 0.07), h * len, 0.006), this.crackMat)
        c.position.set(w * dx, 0, d / 2 + 0.002)
        c.rotation.z = rot
        c.visible = false
        mesh.add(c)
        this.marks[zone].push(c)
      }
    }
    return mesh
  }
  set(states: Record<ZoneId, PlateState>): void {
    for (const z of ZONES) {
      if (this.shown[z] === states[z]) continue
      this.shown[z] = states[z]
      for (const { mesh, base } of this.parts[z]) {
        mesh.visible = states[z] !== 'exposed'
        ;(mesh.material as THREE.MeshStandardMaterial).color.copy(states[z] === 'cracked' ? base.clone().lerp(CRACKED, 0.6) : base)
      }
      for (const m of this.marks[z]) m.visible = states[z] === 'cracked'
    }
  }
  select(zone: ZoneId | null): void { this.chosen = zone }
  states(): Partial<Record<ZoneId, PlateState>> { return { ...this.shown } }
  tick(dt: number): void {
    for (const z of ZONES) for (const { mesh } of this.parts[z]) {
      const m = mesh.material as THREE.MeshStandardMaterial
      m.emissiveIntensity += ((z === this.chosen ? 0.55 : 0) - m.emissiveIntensity) * (1 - Math.exp(-14 * dt))
    }
  }
}
const smooth = (u: number) => u * u * (3 - 2 * u)

export function createEnforcer(kind: 'player' | 'warden' = 'player'): Figure {
  const plating = new Plating()
  const suit = new THREE.MeshStandardMaterial({ color: PAINT.undersuit, roughness: 0.85, metalness: 0.1 })
  const plate = new THREE.MeshStandardMaterial({ color: 0x9aa1a6, roughness: 0.55, metalness: 0.35 })
  const plateDark = new THREE.MeshStandardMaterial({ color: 0x6d7479, roughness: 0.6, metalness: 0.35 })
  const stripe = new THREE.MeshStandardMaterial({ color: kind === 'warden' ? PAINT.oxide : PAINT.sodium, roughness: 0.7, metalness: 0.1 })
  const visor = new THREE.MeshStandardMaterial({ color: 0x0c0e10, roughness: 0.25, metalness: 0.8 })

  const root = new THREE.Group()
  const tumble = joint(root, 0, 0.95, 0) // the roll turns the whole body round this point
  const rig = joint(tumble, 0, -0.95, 0)
  const hips = joint(rig, 0, 0.96, 0)
  hips.add(box(0.34, 0.2, 0.22, suit, 0, 0.04, 0))
  hips.add(plating.add('torso', box(0.37, 0.1, 0.25, plateDark, 0, 0.1, 0), false)) // belt
  const spine = joint(hips, 0, 0.14, 0)
  spine.add(box(0.36, 0.46, 0.22, suit, 0, 0.25, 0))
  spine.add(plating.add('torso', box(0.42, 0.34, 0.27, plate, 0, 0.32, 0.005))) // cuirass
  spine.add(plating.add('torso', box(0.3, 0.14, 0.24, plateDark, 0, 0.1, 0.005), false)) // lower plate
  spine.add(plating.add('torso', box(0.1, 0.24, 0.012, stripe, 0.1, 0.34, 0.142), false)) // unit stripe on the chest
  const head = joint(spine, 0, 0.5, 0)
  head.add(box(0.11, 0.08, 0.11, suit, 0, 0.03, 0))
  head.add(box(0.16, 0.2, 0.18, suit, 0, 0.17, 0)) // the hooded head under the helm
  head.add(plating.add('head', box(0.2, 0.24, 0.22, plate, 0, 0.18, 0))) // helm
  head.add(plating.add('head', box(0.18, 0.07, 0.03, visor, 0, 0.19, 0.105), false))
  head.add(plating.add('head', box(0.205, 0.03, 0.225, stripe, 0, 0.28, 0), false))

  const arm = (side: 1 | -1, lead: boolean) => {
    const shoulder = joint(spine, side * 0.255, 0.43, 0)
    shoulder.add(box(0.1, 0.3, 0.1, suit, 0, -0.15, 0))
    const zone: ZoneId = lead ? 'leadArm' : 'offArm'
    shoulder.add(plating.add(zone, box(0.15, 0.15, 0.16, plate, side * 0.012, -0.04, 0))) // pauldron
    if (lead) shoulder.add(plating.add(zone, box(0.155, 0.035, 0.165, stripe, side * 0.012, -0.04, 0), false))
    const elbow = joint(shoulder, 0, -0.3, 0)
    elbow.add(box(0.085, 0.28, 0.085, suit, 0, -0.14, 0))
    elbow.add(plating.add(zone, box(0.105, 0.2, 0.105, plateDark, 0, -0.13, 0))) // vambrace
    elbow.add(box(0.08, 0.09, 0.09, suit, 0, -0.32, 0)) // hand
    return { shoulder, elbow }
  }
  // the figure faces +z, so its right arm (the lead arm) is at -x
  const armR = arm(-1, true), armL = arm(1, false)

  const leg = (side: 1 | -1) => {
    const hip = joint(hips, side * 0.095, -0.02, 0)
    hip.add(box(0.14, 0.44, 0.15, suit, 0, -0.22, 0))
    hip.add(plating.add('legs', box(0.16, 0.26, 0.17, plateDark, 0, -0.2, 0.005), false)) // cuisse
    const knee = joint(hip, 0, -0.44, 0)
    knee.add(box(0.115, 0.44, 0.125, suit, 0, -0.22, 0))
    knee.add(plating.add('legs', box(0.135, 0.3, 0.145, plate, 0, -0.2, 0.008))) // greave
    knee.add(box(0.12, 0.07, 0.25, plateDark, 0, -0.455, 0.05)) // boot
    return { hip, knee }
  }
  const legR = leg(-1), legL = leg(1)

  // what is carried: a baton or a blade in the lead hand, the duty shield on the off forearm
  const steel = new THREE.MeshStandardMaterial({ color: 0x2c3033, roughness: 0.45, metalness: 0.6 })
  const edge = new THREE.MeshStandardMaterial({ color: 0xc9cdd0, roughness: 0.3, metalness: 0.8 })
  const baton = box(0.05, 0.78, 0.05, steel, 0, -0.33, 0.33)
  baton.rotation.x = Math.PI / 2
  const blade = new THREE.Group()
  blade.add(box(0.014, 0.74, 0.07, edge, 0, 0.1, 0), box(0.12, 0.03, 0.09, steel, 0, -0.27, 0), box(0.035, 0.16, 0.04, steel, 0, -0.36, 0))
  blade.position.set(0, -0.33, 0.36)
  blade.rotation.x = Math.PI / 2
  armR.elbow.add(baton, blade)
  const shield = new THREE.Group()
  shield.add(box(0.035, 0.66, 0.46, plateDark, 0, 0, 0), box(0.012, 0.1, 0.46, stripe, 0.022, 0.12, 0))
  shield.position.set(0.085, -0.16, 0.02)
  armL.elbow.add(shield)

  // a soft blob under the feet instead of real shadows
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.38, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }))
  blob.rotation.x = -Math.PI / 2
  blob.position.y = 0.006
  root.add(blob)

  const cur: Pose = { ...REST }
  let phase = 0
  let clock = 0
  let shownYaw = 0
  let deadT = 0, flinchT = 0

  const target = (v: FigureView, dt: number): Pose => {
    const p: Pose = { ...REST }
    const speed = Math.hypot(v.fwdSpeed, v.sideSpeed)
    clock += dt
    if (v.act === 'dead') { // down on the back, where it fell
      deadT = Math.min(1, deadT + dt * 1.7)
      const k = smooth(deadT)
      p.tumble = -1.47 * k; p.bodyY = -1.62 * k
      p.armOut = 0.1 + 0.8 * k; p.head = -0.25 * k; p.thighL = 0.25 * k; p.shinR = 0.5 * k; p.foreL = p.foreR = -0.4
      return p
    }
    deadT = 0
    if (v.stun) {
      if (v.stun === 'floored') { p.bodyY = -0.5; p.thighL = p.thighR = -1.3; p.shinL = p.shinR = 2.2; p.spine = 0.7; p.head = 0.5; p.armL = p.armR = -0.6; p.foreL = p.foreR = -0.5 }
      else if (v.stun === 'guardBreak') { p.lean = -0.24; p.spine = -0.12; p.armL = 0.3; p.armOut = 1.1; p.foreL = -0.3; p.thighR = 0.3; p.shinR = 0.3; p.bodyY = -0.05 }
      else if (v.stun === 'parried') { p.lean = -0.2; p.twist = -0.6; p.armR = 0.9; p.foreR = -0.2; p.armOut = 0.7; p.thighL = 0.3; p.bodyY = -0.04 }
      else if (v.stun === 'held') { p.spine = 0.25; p.head = 0.3; p.bodyY = -0.1; p.shinL = p.shinR = 0.3; p.thighL = p.thighR = -0.2 }
      else { p.lean = -0.18; p.spine = -0.1; p.head = -0.25; p.thighR = 0.3; p.shinR = 0.25; p.armOut = 0.4; p.bodyY = -0.04 }
      return p
    }
    if (v.atk) {
      const a = v.atk
      const w = a.phase === 'windup' ? smooth(a.u) : 1, hit = a.phase === 'windup' ? 0 : a.phase === 'active' ? smooth(a.u) : 1
      p.bodyY = -0.07; p.thighL = 0.3 - 0.75 * hit; p.shinL = 0.3; p.thighR = -0.1 + 0.4 * hit; p.shinR = 0.25
      p.armL = -0.4; p.foreL = -1.2
      if (a.arc === 'overhead') { p.armR = -2.95 * w * (1 - hit) - 0.55 * hit; p.foreR = -0.9 * (1 - hit) - 0.08 * hit; p.spine = -0.2 * w * (1 - hit) + 0.38 * hit; p.lean = 0.14 * hit }
      else if (a.arc === 'thrust') { p.armR = 0.75 * w * (1 - hit) - 1.5 * hit; p.foreR = -1.7 * (1 - hit) - 0.05 * hit; p.twist = -0.5 * w * (1 - hit) + 0.35 * hit; p.lean = 0.3 * hit }
      else { p.armR = -1.4; p.foreR = -0.25; p.twist = -1.0 * w * (1 - hit) + 1.0 * hit; p.armOut = 0.75 * (1 - hit) + 0.15 * hit; if (a.arc === 'sweep') { p.bodyY = -0.3; p.spine = 0.4 } }
      if (a.phase === 'recover') { const back = 0.75 * smooth(a.u); for (const key of Object.keys(p) as (keyof Pose)[]) p[key] += (REST[key] - p[key]) * back }
      return p
    }
    if (v.act === 'parry') { const u = Math.sin(Math.min(1, v.actU * 2.2) * Math.PI); p.armL = -1.3; p.foreL = -1.0; p.armOut = 0.1 + 0.9 * u; p.twist = 0.5 * u; p.bodyY = -0.05; return p }
    if (v.act === 'roll') {
      const u = v.actU
      const tuck = Math.sin(Math.min(1, u * 1.15) * Math.PI) // in and out of the ball
      p.tumble = Math.PI * 2 * (1 - (1 - u) * (1 - u)) // fast first, like the travel
      p.bodyY = -0.5 * tuck
      p.spine = 0.95 * tuck; p.head = 0.5 * tuck
      p.thighL = p.thighR = -1.9 * tuck
      p.shinL = p.shinR = 2.1 * tuck
      p.armL = p.armR = -1.0 * tuck; p.foreL = p.foreR = -1.7 * tuck
      return p
    }
    if (v.act === 'backstep') {
      const u = v.actU, hop = Math.sin(u * Math.PI)
      p.bodyY = 0.1 * hop - 0.06
      p.lean = -0.22 * (1 - u)
      p.thighL = 0.5 * hop; p.shinL = 0.5 * hop
      p.thighR = -0.45 * hop; p.shinR = 0.9 * hop
      p.armL = p.armR = 0.5 * hop; p.foreL = p.foreR = -0.9
      p.armOut = 0.3
      return p
    }
    if (v.act === 'rest') { // down on one knee, head bowed
      const k = Math.min(1, Math.sin(Math.min(1, v.actU * 1.05) * Math.PI) * 1.8)
      p.bodyY = -0.43 * k
      p.thighL = -1.5 * k; p.shinL = 1.5 * k
      p.thighR = 0.12 * k; p.shinR = 1.5 * k
      p.spine = 0.22 * k; p.head = 0.4 * k
      p.armL = -0.9 * k; p.foreL = -0.7 * k; p.foreR = -0.2
      return p
    }
    // locomotion: stride length grows with speed
    const run = Math.min(1, speed / 4.2), sprint = v.sprinting ? 1 : 0
    const stride = 1.25 + 1.1 * run + 0.5 * sprint
    phase += (speed * dt * Math.PI * 2) / stride
    const moving = Math.min(1, speed / 0.6)
    const amp = (0.28 + 0.5 * run + 0.18 * sprint) * moving
    const dirF = speed > 0.05 ? v.fwdSpeed / speed : 1, dirS = speed > 0.05 ? v.sideSpeed / speed : 0
    const s = Math.sin(phase), c = Math.cos(phase)
    p.thighL = -amp * s * dirF; p.thighR = amp * s * dirF
    p.shinL = amp * 1.25 * Math.max(0, c) * Math.abs(dirF) + amp * 0.5 * Math.abs(dirS) * Math.max(0, c)
    p.shinR = amp * 1.25 * Math.max(0, -c) * Math.abs(dirF) + amp * 0.5 * Math.abs(dirS) * Math.max(0, -c)
    p.splay = amp * 0.7 * s * dirS
    p.bodyY = -0.025 * moving - 0.02 * Math.abs(Math.sin(phase * 2)) * moving
    p.lean = (0.05 + 0.1 * run + 0.16 * sprint) * moving * dirF
    p.twist = 0.12 * amp * s
    p.armL = amp * 0.9 * s * dirF; p.armR = -amp * 0.9 * s * dirF
    p.foreL = p.foreR = -(0.2 + 0.9 * run) * moving - 0.15
    if (v.locked) { // a ready stance: knees soft, forearms up
      p.bodyY -= 0.05
      p.thighL -= 0.16; p.thighR += 0.1; p.shinL += 0.22; p.shinR += 0.22
      p.armL = p.armL * 0.3 - 0.35; p.armR = p.armR * 0.3 - 0.25
      p.foreL = -1.25; p.foreR = -1.05
      p.armOut = 0.16
    } else if (moving < 0.2) p.spine = 0.012 * Math.sin(clock * 1.6) // breathing
    if (v.guarding) { p.armL = -1.2; p.foreL = -1.3; p.spine += 0.1; p.bodyY -= 0.05; p.armOut = 0.05 } // shield up
    if (v.act === 'item') { const u = Math.sin(Math.min(1, v.actU) * Math.PI); p.armL = -1.9 * u; p.foreL = -2.1 * u; p.head = -0.25 * u }
    return p
  }

  const apply = (v: FigureView) => {
    root.position.set(v.x, 0, v.z)
    root.rotation.y = shownYaw
    tumble.position.y = 0.95 + cur.bodyY * 0.5
    rig.position.y = -0.95 + cur.bodyY * 0.5
    tumble.rotation.x = cur.tumble
    hips.rotation.x = cur.lean - 0.25 * Math.sin(flinchT * Math.PI)
    spine.rotation.set(cur.spine, cur.twist, 0)
    head.rotation.x = cur.head
    legL.hip.rotation.set(cur.thighL, 0, cur.splay); legR.hip.rotation.set(cur.thighR, 0, cur.splay)
    legL.knee.rotation.x = cur.shinL; legR.knee.rotation.x = cur.shinR
    armL.shoulder.rotation.set(cur.armL, 0, cur.armOut); armR.shoulder.rotation.set(cur.armR, 0, -cur.armOut)
    armL.elbow.rotation.x = cur.foreL; armR.elbow.rotation.x = cur.foreR
    blob.scale.setScalar(1 + cur.bodyY * -0.5)
  }

  return {
    root,
    update(v, dt) {
      const want = target(v, dt)
      const k = 1 - Math.exp(-16 * dt)
      for (const key of Object.keys(cur) as (keyof Pose)[]) cur[key] = key === 'tumble' ? want.tumble : cur[key] + (want[key] - cur[key]) * k
      let d = v.yaw - shownYaw
      d = Math.atan2(Math.sin(d), Math.cos(d))
      shownYaw += d * (1 - Math.exp(-26 * dt)) // the engine turns in steps; the view eases them
      flinchT = Math.max(0, flinchT - dt * 5)
      plating.set(v.plates)
      plating.tick(dt)
      baton.visible = v.weapon === 'Baton'
      blade.visible = v.weapon === 'Blade'
      apply(v)
    },
    snap(v) {
      Object.assign(cur, REST)
      deadT = v.act === 'dead' ? 1 : 0
      plating.set(v.plates)
      baton.visible = v.weapon === 'Baton'
      blade.visible = v.weapon === 'Blade'
      shownYaw = v.yaw
      phase = 0
      apply(v)
    },
    setVisible(on) { tumble.visible = on },
    select(zone) { plating.select(zone) },
    flinch() { flinchT = 1 },
    shown: () => ({ plates: plating.states(), weapon: baton.visible ? 'Baton' : blade.visible ? 'Blade' : '', down: deadT > 0.5 }),
  }
}

export interface Dummy {
  root: THREE.Group
  /** paint the chosen zone, or none */
  select(zone: ZoneId | null): void
  /** a short shake when locked on */
  nudge(): void
  /** show each zone's plate as it stands: whole, cracked or gone */
  setPlates(states: Record<ZoneId, PlateState>): void
  shown(): { plates: Partial<Record<ZoneId, PlateState>> }
  update(dt: number): void
}

/** The drill dummy: a post with a plate for each of the five zones, at the heights the engine aims at. */
export function createDummy(m: { headY: number; torsoY: number; armY: number; armX: number; legsY: number; radius: number }): Dummy {
  const root = new THREE.Group()
  const steel = new THREE.MeshStandardMaterial({ color: 0x3d4347, roughness: 0.5, metalness: 0.7 })
  const sack = new THREE.MeshStandardMaterial({ color: 0x7a705c, roughness: 1 })
  const zoneMat = () => new THREE.MeshStandardMaterial({ color: 0x9aa1a6, roughness: 0.55, metalness: 0.35, emissive: PAINT.sodium, emissiveIntensity: 0 })
  const mats: Record<ZoneId, THREE.MeshStandardMaterial> = { head: zoneMat(), torso: zoneMat(), leadArm: zoneMat(), offArm: zoneMat(), legs: zoneMat() }
  const base = new THREE.Color(0x9aa1a6)
  const zoneParts: Record<ZoneId, THREE.Object3D[]> = { head: [], torso: [], leadArm: [], offArm: [], legs: [] }
  const zp = <O extends THREE.Object3D>(z: ZoneId, o: O): O => { zoneParts[z].push(o); return o }
  root.add(new THREE.Mesh(new THREE.CylinderGeometry(m.radius, m.radius + 0.05, 0.08, 20), steel).translateY(0.04))
  const sway = joint(root, 0, 0.08, 0)
  sway.add(box(0.09, 1.5, 0.09, steel, 0, 0.75, 0)) // the post
  sway.add(box(0.34, 0.5, 0.2, sack, 0, m.torsoY - 0.08, 0))
  sway.add(zp('torso', box(0.4, 0.4, 0.06, mats.torso, 0, m.torsoY - 0.08, 0.13)))
  sway.add(box(0.2, 0.22, 0.2, sack, 0, m.headY - 0.08, 0))
  sway.add(zp('head', box(0.22, 0.25, 0.06, mats.head, 0, m.headY - 0.08, 0.12)))
  sway.add(box(m.armX * 2 + 0.16, 0.07, 0.07, steel, 0, m.armY + 0.14 - 0.08, 0)) // the cross-arm
  // the dummy faces +z in its own space, so its lead (right) arm is at -x
  sway.add(zp('leadArm', box(0.12, 0.46, 0.14, mats.leadArm, -m.armX, m.armY - 0.1 - 0.08, 0.02)))
  sway.add(box(0.125, 0.06, 0.145, new THREE.MeshStandardMaterial({ color: PAINT.oxide, roughness: 0.7 }), -m.armX, m.armY + 0.02 - 0.08, 0.02)) // lead-arm band
  sway.add(zp('offArm', box(0.12, 0.46, 0.14, mats.offArm, m.armX, m.armY - 0.1 - 0.08, 0.02)))
  for (const side of [-1, 1]) sway.add(box(0.07, 0.4, 0.07, sack, side * m.armX, m.armY - 0.1 - 0.08, 0)) // the padding a plate hangs on
  const legs = new THREE.Group()
  legs.add(box(0.13, 0.62, 0.14, mats.legs, -0.11, 0, 0.02))
  legs.add(box(0.13, 0.62, 0.14, mats.legs, 0.11, 0, 0.02))
  legs.position.y = m.legsY - 0.08
  sway.add(zp('legs', legs))
  for (const side of [-1, 1]) sway.add(box(0.07, 0.56, 0.07, sack, side * 0.11, m.legsY - 0.08, 0))
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }))
  blob.rotation.x = -Math.PI / 2
  blob.position.y = 0.006
  root.add(blob)

  let shake = 0, t = 0
  let chosen: ZoneId | null = null
  let drawn: Partial<Record<ZoneId, PlateState>> = {}
  return {
    root,
    shown: () => ({ plates: { ...drawn } }),
    select(zone) { chosen = zone },
    nudge() { shake = 1 },
    setPlates(states) {
      drawn = { ...states }
      for (const z of ZONES) {
        for (const o of zoneParts[z]) o.visible = states[z] !== 'exposed'
        mats[z].color.copy(states[z] === 'cracked' ? base.clone().lerp(CRACKED, 0.6) : base)
      }
    },
    update(dt) {
      t += dt
      shake = Math.max(0, shake - dt * 2.5)
      sway.rotation.z = Math.sin(t * 22) * 0.05 * shake
      for (const z of Object.keys(mats) as ZoneId[]) {
        const want = z === chosen ? 0.75 : 0
        mats[z].emissiveIntensity += (want - mats[z].emissiveIntensity) * (1 - Math.exp(-14 * dt))
      }
    },
  }
}
