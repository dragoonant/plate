// Figures: the enforcer (an adult of 1.8 m, 7.5 head-heights, undersuit with plates on the
// five zones) and the drill dummy. Every part hangs off one joint, the way the generated rigid parts will in M3 (D6).
// Poses are computed fresh each frame from the engine's state and eased, so moves blend without a clip library.
import * as THREE from 'three'
import type { Act, Arc, PlateState, StunKind, ZoneId } from '../engine/types.ts'
import { ZONES } from '../engine/types.ts'
import { PAINT } from './world.ts'
import { crackMaterial, dress, hasPart } from './parts.ts'
import type { FitOptions } from './parts.ts'

const box = (w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
  m.position.set(x, y, z)
  return m
}
/** A stand-in box, or the generated part fitted to it when that part loaded. */
const part = (id: string, w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0, o: FitOptions = {}): THREE.Mesh => {
  const m = box(w, h, d, mat, x, y, z)
  dress(m, id, o)
  return m
}
const limb = (r: number, len: number, mat: THREE.Material, y: number): THREE.Mesh => {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len - r * 2, 3, 10), mat)
  m.position.y = y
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
  /** the weapon class in hand: 'Baton', 'Blade', 'Maul' or '' */
  weapon: string
  /** a paint colour per worn plate, or null for the figure's own */
  plateTints?: Record<ZoneId, string | null>
  shield?: string | null
  /** a marksman taking aim */
  aiming?: boolean
}

/** How one kind of fighter differs from the player's enforcer [UI-11]. */
export interface FigLook { figure?: string; scale?: number; tint?: string | null; weapon?: string | null; shield?: string | null }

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
  private overlay: THREE.MeshStandardMaterial | null = null
  /** Register a plate mesh; it gets its own material. A crack mark is laid across its front face. */
  add<M extends THREE.Mesh>(zone: ZoneId, mesh: M, mark = true): M {
    const mat = (mesh.material as THREE.MeshStandardMaterial).clone()
    mat.emissive = new THREE.Color(PAINT.sodium); mat.emissiveIntensity = 0
    mesh.material = mat
    this.parts[zone].push({ mesh, base: mat.color.clone() })
    if (mark && mesh.userData.part) { // a generated part: a sheet of cracks over the whole surface
      const c = new THREE.Mesh(mesh.geometry, this.overlay ??= crackMaterial())
      c.scale.setScalar(1.004)
      c.visible = false
      mesh.add(c)
      this.marks[zone].push(c)
    } else if (mark) {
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
        ;(mesh.material as THREE.MeshStandardMaterial).color.copy(states[z] === 'cracked' ? base.clone().lerp(CRACKED, mesh.userData.part ? 0.35 : 0.6) : base)
      }
      for (const m of this.marks[z]) m.visible = states[z] === 'cracked'
    }
  }
  /** Repaint a zone's plates: a salvaged plate keeps the colour of the kit it came from. */
  tint(zone: ZoneId, color: number): void {
    for (const q of this.parts[zone]) q.base.setHex(color)
    delete this.shown[zone]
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

export function createEnforcer(kind: 'player' | 'warden' = 'player', tint?: number, look: FigLook = {}): Figure {
  const plating = new Plating()
  const real = hasPart('helm') && hasPart('cuirass')
  const resident = look.figure === 'resident'
  const ownTint = tint ?? (look.tint ? new THREE.Color(look.tint).getHex() : kind === 'warden' ? 0xc79a86 : 0xffffff)
  const worn: FitOptions = { tint: ownTint }
  const suit = new THREE.MeshStandardMaterial({ color: resident ? 0x4d4338 : real ? 0x17191b : PAINT.undersuit, roughness: 0.85, metalness: 0.1 })
  const plate = new THREE.MeshStandardMaterial({ color: 0x9aa1a6, roughness: 0.55, metalness: 0.35 })
  const plateDark = new THREE.MeshStandardMaterial({ color: 0x6d7479, roughness: 0.6, metalness: 0.35 })
  const stripe = new THREE.MeshStandardMaterial({ color: kind === 'warden' ? PAINT.oxide : PAINT.sodium, roughness: 0.7, metalness: 0.1 })
  const visor = new THREE.MeshStandardMaterial({ color: 0x0c0e10, roughness: 0.25, metalness: 0.8 })

  const root = new THREE.Group()
  const tumble = joint(root, 0, 0.95, 0) // the roll turns the whole body round this point
  const rig = joint(tumble, 0, -0.95, 0)
  const hips = joint(rig, 0, 0.96, 0)
  hips.add(box(0.3, 0.2, 0.2, suit, 0, 0.02, 0))
  const spine = joint(hips, 0, 0.14, 0)
  const head = joint(spine, 0, 0.5, 0)
  if (real) {
    spine.add(part('torso', 0.33, 0.68, 0.19, suit, 0, 0.17, 0, { pad: 1, stretch: 2.2 }))
    spine.add(plating.add('torso', part('cuirass', 0.47, 0.58, 0.34, plate, 0, 0.24, 0.005, { ...worn, pad: 1.06, stretch: 2 })))
    head.add(part(resident && hasPart('scavhead') ? 'scavhead' : 'head', 0.2, 0.34, 0.21, suit, 0, 0.12, 0, { stretch: 1.25, tint: resident ? 0xb9a98f : 0x4a4a4a }))
    head.add(plating.add('head', part('helm', 0.215, 0.27, 0.245, plate, 0, 0.185, 0.005, { ...worn, pad: 1.08 })))
  } else {
    hips.add(plating.add('torso', box(0.37, 0.1, 0.25, plateDark, 0, 0.1, 0), false)) // belt
    spine.add(box(0.36, 0.46, 0.22, suit, 0, 0.25, 0))
    spine.add(plating.add('torso', box(0.42, 0.34, 0.27, plate, 0, 0.32, 0.005))) // cuirass
    spine.add(plating.add('torso', box(0.3, 0.14, 0.24, plateDark, 0, 0.1, 0.005), false)) // lower plate
    spine.add(plating.add('torso', box(0.1, 0.24, 0.012, stripe, 0.1, 0.34, 0.142), false)) // unit stripe on the chest
    head.add(box(0.11, 0.08, 0.11, suit, 0, 0.03, 0))
    head.add(box(0.16, 0.2, 0.18, suit, 0, 0.17, 0)) // the hooded head under the helm
    head.add(plating.add('head', box(0.2, 0.24, 0.22, plate, 0, 0.18, 0))) // helm
    head.add(plating.add('head', box(0.18, 0.07, 0.03, visor, 0, 0.19, 0.105), false))
    head.add(plating.add('head', box(0.205, 0.03, 0.225, stripe, 0, 0.28, 0), false))
  }

  const arm = (side: 1 | -1, lead: boolean) => {
    const shoulder = joint(spine, side * 0.255, 0.43, 0)
    const zone: ZoneId = lead ? 'leadArm' : 'offArm'
    const elbow = joint(shoulder, 0, -0.3, 0)
    if (real) {
      shoulder.add(limb(0.052, 0.34, suit, -0.14))
      shoulder.add(plating.add(zone, part('pauldron', 0.17, 0.17, 0.18, plate, side * 0.02, -0.03, 0, { ...worn, pad: 1.1, mirror: side === 1 })))
      elbow.add(part('forearm', 0.09, 0.4, 0.095, suit, 0, -0.18, 0, { stretch: 1.3 }))
      elbow.add(plating.add(zone, part('vambrace', 0.115, 0.25, 0.12, plateDark, 0, -0.12, 0, { ...worn, pad: 1.05 })))
    } else {
      shoulder.add(box(0.1, 0.3, 0.1, suit, 0, -0.15, 0))
      shoulder.add(plating.add(zone, box(0.15, 0.15, 0.16, plate, side * 0.012, -0.04, 0))) // pauldron
      if (lead) shoulder.add(plating.add(zone, box(0.155, 0.035, 0.165, stripe, side * 0.012, -0.04, 0), false))
      elbow.add(box(0.085, 0.28, 0.085, suit, 0, -0.14, 0))
      elbow.add(plating.add(zone, box(0.105, 0.2, 0.105, plateDark, 0, -0.13, 0))) // vambrace
      elbow.add(box(0.08, 0.09, 0.09, suit, 0, -0.32, 0)) // hand
    }
    return { shoulder, elbow }
  }
  // the figure faces +z, so its right arm (the lead arm) is at -x
  const armR = arm(-1, true), armL = arm(1, false)

  const leg = (side: 1 | -1) => {
    const hip = joint(hips, side * 0.095, -0.02, 0)
    const knee = joint(hip, 0, -0.44, 0)
    if (real) {
      hip.add(limb(0.078, 0.5, suit, -0.21))
      hip.add(plating.add('legs', part('cuisse', 0.18, 0.32, 0.11, plateDark, 0, -0.2, 0.052, { ...worn, pad: 1.04, stretch: 2.4 }), false))
      knee.add(part('boot', 0.125, 0.5, 0.27, suit, 0, -0.235, 0.05, { stretch: 1.7 }))
      knee.add(plating.add('legs', part('greave', 0.15, 0.38, 0.11, plate, 0, -0.17, 0.05, { ...worn, pad: 1.05, stretch: 2.4 })))
    } else {
      hip.add(box(0.14, 0.44, 0.15, suit, 0, -0.22, 0))
      hip.add(plating.add('legs', box(0.16, 0.26, 0.17, plateDark, 0, -0.2, 0.005), false)) // cuisse
      knee.add(box(0.115, 0.44, 0.125, suit, 0, -0.22, 0))
      knee.add(plating.add('legs', box(0.135, 0.3, 0.145, plate, 0, -0.2, 0.008))) // greave
      knee.add(box(0.12, 0.07, 0.25, plateDark, 0, -0.455, 0.05)) // boot
    }
    return { hip, knee }
  }
  const legR = leg(-1), legL = leg(1)

  // what is carried: a baton, a blade or the two-handed maul in the lead hand; the duty shield on the off forearm, or
  // slung on the back while the maul is out
  const steel = new THREE.MeshStandardMaterial({ color: 0x2c3033, roughness: 0.45, metalness: 0.6 })
  const edge = new THREE.MeshStandardMaterial({ color: 0xc9cdd0, roughness: 0.3, metalness: 0.8 })
  const held: Record<string, THREE.Object3D> = {
    Baton: part('baton', 0.05, 0.78, 0.05, steel, 0, -0.33, 0.33, { pad: 1, stretch: 1.15 }),
    Blade: part('blade', 0.07, 0.92, 0.03, edge, 0, -0.33, 0.38, { pad: 1, stretch: 1.15 }),
    Maul: part('maul', 0.24, 1.2, 0.12, steel, 0, -0.33, 0.36, { pad: 1, stretch: 1.15 }),
    Pole: hasPart('catchpole') ? part('catchpole', 0.16, 2.3, 0.05, steel, 0, -0.33, 0.55, { pad: 1, stretch: 3 }) : box(0.04, 2.3, 0.04, steel, 0, -0.33, 0.55),
    Thrower: hasPart('thrower') ? part('thrower', 0.1, 0.8, 0.24, steel, 0, -0.38, 0.22, { pad: 1, stretch: 1.3 }) : box(0.07, 0.8, 0.12, steel, 0, -0.38, 0.22),
    Pipe: part('baton', 0.045, 0.9, 0.045, steel, 0, -0.33, 0.38, { pad: 1, stretch: 1.2, tint: 0x8a6a4a }),
  }
  for (const w of Object.values(held)) { w.rotation.x = Math.PI / 2; armR.elbow.add(w) }
  const tower = look.shield === 'tower'
  const shield = tower
    ? part(hasPart('towershield') ? 'towershield' : 'shield', 0.06, 1.2, 0.62, plateDark, 0.1, -0.2, 0.04, { ...worn, pad: 1, stretch: 2.4, turn: [0, 90, 0] })
    : part('shield', 0.05, 0.7, 0.46, plateDark, 0.085, -0.16, 0.02, { ...worn, pad: 1, stretch: 2.2, turn: [0, 90, 0] })
  armL.elbow.add(shield)
  if (look.scale) root.scale.setScalar(look.scale)
  let hasShield = kind === 'player' || !resident
  const slung = part('shield', 0.44, 0.68, 0.05, plateDark, 0, 0.22, -0.19, { ...worn, pad: 1, stretch: 2.2, turn: [0, 180, 0] })
  spine.add(slung)
  let inHand = ''
  const carry = (cls: string) => {
    inHand = cls
    const show = look.weapon ?? (resident ? 'Pipe' : cls)
    for (const [k, w] of Object.entries(held)) w.visible = k === show
    const twoHanded = cls === 'Maul' && !tower
    shield.visible = hasShield && !twoHanded
    slung.visible = hasShield && twoHanded
  }
  const tints: Partial<Record<ZoneId, string | null>> = {}
  const paintPlates = (v: FigureView) => {
    if (v.shield !== undefined && (v.shield !== null) !== hasShield) { hasShield = v.shield !== null; carry(inHand) }
    if (!v.plateTints) return
    for (const z of ZONES) {
      const t = v.plateTints[z]
      if (tints[z] === t || v.plates[z] === 'exposed') continue
      tints[z] = t
      plating.tint(z, t ? new THREE.Color(t).getHex() : ownTint)
    }
  }
  carry('Baton')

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
      if (v.weapon === 'Maul') { p.armL = p.armR * 0.92; p.foreL = p.foreR - 0.25; p.armOut = -0.22 } // both hands on the haft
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
    if (v.guarding && v.weapon === 'Maul') { p.armL = -1.15; p.armR = -1.25; p.foreL = -1.2; p.foreR = -0.9; p.bodyY -= 0.05; p.armOut = -0.15 } // the haft held across the body
    else if (v.guarding) { p.armL = -1.2; p.foreL = -1.3; p.spine += 0.1; p.bodyY -= 0.05; p.armOut = 0.05 } // shield up
    if (v.act === 'item') { const u = Math.sin(Math.min(1, v.actU) * Math.PI); p.armL = -1.9 * u; p.foreL = -2.1 * u; p.head = -0.25 * u }
    if (v.act === 'fit') { p.bodyY = -0.42; p.thighL = -1.2; p.shinL = 1.9; p.thighR = 0.2; p.shinR = 1.5; p.spine = 0.5; p.head = 0.35; p.armL = p.armR = -0.9; p.foreL = p.foreR = -1.1 + 0.15 * Math.sin(clock * 9) } // kneeling over the plate
    if (v.aiming) { p.armR = -1.45; p.foreR = -0.1; p.armL = -1.3; p.foreL = -0.5; p.twist = -0.25; p.spine = 0.05 } // sighting down the thrower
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
      paintPlates(v)
      plating.set(v.plates)
      plating.tick(dt)
      if (v.weapon !== inHand) carry(v.weapon)
      apply(v)
    },
    snap(v) {
      Object.assign(cur, REST)
      deadT = v.act === 'dead' ? 1 : 0
      paintPlates(v)
      plating.set(v.plates)
      if (v.weapon !== inHand) carry(v.weapon)
      shownYaw = v.yaw
      phase = 0
      apply(v)
    },
    setVisible(on) { tumble.visible = on },
    select(zone) { plating.select(zone) },
    flinch() { flinchT = 1 },
    shown: () => ({ plates: plating.states(), weapon: look.weapon ?? (resident ? 'Pipe' : inHand), down: deadT > 0.5 }),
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
  const plating = new Plating()
  const real = hasPart('dummy') && hasPart('helm') && hasPart('cuirass')
  const steel = new THREE.MeshStandardMaterial({ color: 0x3d4347, roughness: 0.5, metalness: 0.7 })
  const sack = new THREE.MeshStandardMaterial({ color: 0x7a705c, roughness: 1 })
  const zoneMat = new THREE.MeshStandardMaterial({ color: 0x9aa1a6, roughness: 0.55, metalness: 0.35 })
  const sway = joint(root, 0, real ? 0 : 0.08, 0)
  const up = real ? 0 : -0.08
  if (real) {
    sway.add(part('dummy', m.armX * 2 + 0.2, 1.74, 0.5, steel, 0, 0.87, 0, { pad: 1, stretch: 1.3 }))
    sway.add(plating.add('torso', part('cuirass', 0.42, 0.5, 0.34, zoneMat, 0, m.torsoY - 0.02, 0.02, { pad: 1.02 })))
    sway.add(plating.add('head', part('helm', 0.23, 0.28, 0.26, zoneMat, 0, m.headY, 0.01, { pad: 1.05 })))
    for (const side of [-1, 1] as const) {
      const zone: ZoneId = side === -1 ? 'leadArm' : 'offArm' // the dummy faces +z, so its lead (right) arm is at -x
      sway.add(plating.add(zone, part('pauldron', 0.19, 0.19, 0.2, zoneMat, side * m.armX, m.armY + 0.08, 0, { mirror: side === 1 })))
      sway.add(plating.add(zone, part('vambrace', 0.12, 0.3, 0.125, zoneMat, side * m.armX, m.armY - 0.2, 0), false))
      sway.add(plating.add('legs', part('greave', 0.15, 0.5, 0.17, zoneMat, side * 0.1, m.legsY, 0.03, { stretch: 1.3 }), side === -1))
    }
  } else {
    root.add(new THREE.Mesh(new THREE.CylinderGeometry(m.radius, m.radius + 0.05, 0.08, 20), steel).translateY(0.04))
    sway.add(box(0.09, 1.5, 0.09, steel, 0, 0.75, 0)) // the post
    sway.add(box(0.34, 0.5, 0.2, sack, 0, m.torsoY + up, 0))
    sway.add(plating.add('torso', box(0.4, 0.4, 0.06, zoneMat, 0, m.torsoY + up, 0.13)))
    sway.add(box(0.2, 0.22, 0.2, sack, 0, m.headY + up, 0))
    sway.add(plating.add('head', box(0.22, 0.25, 0.06, zoneMat, 0, m.headY + up, 0.12)))
    sway.add(box(m.armX * 2 + 0.16, 0.07, 0.07, steel, 0, m.armY + 0.14 + up, 0)) // the cross-arm
    // the dummy faces +z in its own space, so its lead (right) arm is at -x
    sway.add(plating.add('leadArm', box(0.12, 0.46, 0.14, zoneMat, -m.armX, m.armY - 0.1 + up, 0.02)))
    sway.add(box(0.125, 0.06, 0.145, new THREE.MeshStandardMaterial({ color: PAINT.oxide, roughness: 0.7 }), -m.armX, m.armY + 0.02 + up, 0.02)) // lead-arm band
    sway.add(plating.add('offArm', box(0.12, 0.46, 0.14, zoneMat, m.armX, m.armY - 0.1 + up, 0.02)))
    for (const side of [-1, 1]) sway.add(box(0.07, 0.4, 0.07, sack, side * m.armX, m.armY - 0.1 + up, 0)) // the padding a plate hangs on
    for (const side of [-1, 1]) {
      sway.add(plating.add('legs', box(0.13, 0.62, 0.14, zoneMat, side * 0.11, m.legsY + up, 0.02), side === -1))
      sway.add(box(0.07, 0.56, 0.07, sack, side * 0.11, m.legsY + up, 0))
    }
  }
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }))
  blob.rotation.x = -Math.PI / 2
  blob.position.y = 0.006
  root.add(blob)

  let shake = 0, t = 0
  return {
    root,
    shown: () => ({ plates: plating.states() }),
    select(zone) { plating.select(zone) },
    nudge() { shake = 1 },
    setPlates(states) { plating.set(states) },
    update(dt) {
      t += dt
      shake = Math.max(0, shake - dt * 2.5)
      sway.rotation.z = Math.sin(t * 22) * 0.05 * shake
      plating.tick(dt)
    },
  }
}

/**
 * A block hound [UI-11]: one generated body with a skull plate that comes off like any other plate. It has no joints of
 * its own, so it is moved as a whole: a loping bob when it runs, a dip and a lunge when it bites, on its side when dead.
 */
export function createHound(look: FigLook = {}): Figure {
  const plating = new Plating()
  const root = new THREE.Group()
  const body = joint(root, 0, 0, 0)
  const hide = new THREE.MeshStandardMaterial({ color: 0x3c352f, roughness: 0.9 })
  const plateMat = new THREE.MeshStandardMaterial({ color: 0x8a8580, roughness: 0.55, metalness: 0.35 })
  if (hasPart('hound')) body.add(part('hound', 0.36, 0.78, 1.15, hide, 0, 0.39, 0, { pad: 1, stretch: 1.5, ...(look.tint ? { tint: new THREE.Color(look.tint).lerp(new THREE.Color(0xffffff), 0.6).getHex() } : {}) }))
  else { // stand-in: trunk, head, four legs
    body.add(box(0.28, 0.3, 0.8, hide, 0, 0.5, -0.05)); body.add(box(0.2, 0.22, 0.3, hide, 0, 0.62, 0.45))
    for (const [x, z] of [[-0.1, 0.28], [0.1, 0.28], [-0.1, -0.36], [0.1, -0.36]]) body.add(box(0.07, 0.38, 0.08, hide, x, 0.19, z))
  }
  const skull = hasPart('houndplate') ? part('houndplate', 0.2, 0.14, 0.3, plateMat, 0, 0.74, 0.44, { pad: 1, stretch: 1.6 }) : hasPart('helm') ? part('helm', 0.2, 0.15, 0.27, plateMat, 0, 0.72, 0.44, { pad: 1, stretch: 2.2 }) : box(0.2, 0.08, 0.28, plateMat, 0, 0.75, 0.44)
  body.add(plating.add('head', skull))
  if (look.scale) root.scale.setScalar(look.scale)
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.38, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }))
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.006; blob.scale.set(0.7, 1.2, 1)
  root.add(blob)
  let shownYaw = 0, clock = 0, deadT = 0, flinchT = 0, lope = 0, pitch = 0, drop = 0, reach = 0
  const apply = (v: FigureView, dt: number, k: number) => {
    clock += dt
    const speed = Math.hypot(v.fwdSpeed, v.sideSpeed)
    lope += dt * (4 + speed * 2.2)
    let wantPitch = speed > 0.3 ? 0.1 * Math.sin(lope) : 0.02 * Math.sin(clock * 2)
    let wantDrop = speed > 0.3 ? 0.05 * Math.abs(Math.sin(lope)) : 0
    let wantReach = 0
    if (v.atk) {
      if (v.atk.phase === 'windup') { wantPitch = -0.28 * v.atk.u; wantDrop = -0.1 * v.atk.u; wantReach = -0.12 * v.atk.u }
      else if (v.atk.phase === 'active') { wantPitch = 0.3; wantDrop = 0.08; wantReach = 0.3 }
      else { wantPitch = 0.12 * (1 - v.atk.u); wantReach = 0.2 * (1 - v.atk.u) }
    } else if (v.stun) { wantPitch = v.stun === 'floored' ? 0.5 : 0.2; wantDrop = v.stun === 'floored' ? -0.22 : -0.06 }
    if (v.act === 'dead') deadT = Math.min(1, deadT + dt * 2); else deadT = 0
    pitch += (wantPitch - pitch) * k; drop += (wantDrop - drop) * k; reach += (wantReach - reach) * k
    flinchT = Math.max(0, flinchT - dt * 5)
    root.position.set(v.x, 0, v.z)
    root.rotation.y = shownYaw
    const d = smooth(deadT)
    body.position.set(0, drop - 0.18 * d, reach)
    body.rotation.set(pitch + 0.2 * Math.sin(flinchT * Math.PI), 0, 1.45 * d)
  }
  return {
    root,
    update(v, dt) {
      let d = v.yaw - shownYaw
      d = Math.atan2(Math.sin(d), Math.cos(d))
      shownYaw += d * (1 - Math.exp(-26 * dt))
      plating.set(v.plates); plating.tick(dt)
      apply(v, dt, 1 - Math.exp(-16 * dt))
    },
    snap(v) { shownYaw = v.yaw; deadT = v.act === 'dead' ? 1 : 0; pitch = drop = reach = 0; plating.set(v.plates); apply(v, 0, 1) },
    setVisible(on) { body.visible = on },
    select(zone) { plating.select(zone === null ? null : 'head') },
    flinch() { flinchT = 1 },
    shown: () => ({ plates: { head: plating.states().head }, weapon: 'Jaws', down: deadT > 0.5 }), // a hound wears one plate
  }
}

/** The figure for a kind of enemy, from how the engine says it looks [UI-11]. */
export function createFigureFor(look: FigLook): Figure {
  return look.figure === 'hound' ? createHound(look) : createEnforcer('warden', undefined, look)
}
