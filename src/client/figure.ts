// Stand-in figures built from boxes: the enforcer (an adult of 1.8 m, 7.5 head-heights, undersuit with plates on the
// five zones) and the drill dummy. Every part hangs off one joint, the way the generated rigid parts will in M3 (D6).
// Poses are computed fresh each frame from the engine's state and eased, so moves blend without a clip library.
import * as THREE from 'three'
import type { ZoneId } from '../engine/types.ts'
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
  act: 'free' | 'roll' | 'backstep' | 'rest'
  /** 0..1 through the current roll, backstep or rest */
  actU: number
  sprinting: boolean
  locked: boolean
}

export interface Figure {
  root: THREE.Group
  update(v: FigureView, dt: number): void
  /** snap to a view with no easing (a new game, Continue) */
  snap(v: FigureView): void
  setVisible(on: boolean): void
}

interface Pose {
  bodyY: number; tumble: number; lean: number; twist: number; spine: number; head: number
  thighL: number; thighR: number; shinL: number; shinR: number; splay: number
  armL: number; armR: number; foreL: number; foreR: number; armOut: number
}
const REST: Pose = { bodyY: 0, tumble: 0, lean: 0, twist: 0, spine: 0, head: 0, thighL: 0, thighR: 0, shinL: 0, shinR: 0, splay: 0, armL: 0, armR: 0, foreL: -0.15, foreR: -0.15, armOut: 0.06 }

export function createEnforcer(): Figure {
  const suit = new THREE.MeshStandardMaterial({ color: PAINT.undersuit, roughness: 0.85, metalness: 0.1 })
  const plate = new THREE.MeshStandardMaterial({ color: 0x9aa1a6, roughness: 0.55, metalness: 0.35 })
  const plateDark = new THREE.MeshStandardMaterial({ color: 0x6d7479, roughness: 0.6, metalness: 0.35 })
  const stripe = new THREE.MeshStandardMaterial({ color: PAINT.sodium, roughness: 0.7, metalness: 0.1 })
  const visor = new THREE.MeshStandardMaterial({ color: 0x0c0e10, roughness: 0.25, metalness: 0.8 })

  const root = new THREE.Group()
  const tumble = joint(root, 0, 0.95, 0) // the roll turns the whole body round this point
  const rig = joint(tumble, 0, -0.95, 0)
  const hips = joint(rig, 0, 0.96, 0)
  hips.add(box(0.34, 0.2, 0.22, suit, 0, 0.04, 0))
  hips.add(box(0.37, 0.1, 0.25, plateDark, 0, 0.1, 0)) // belt
  const spine = joint(hips, 0, 0.14, 0)
  spine.add(box(0.36, 0.46, 0.22, suit, 0, 0.25, 0))
  spine.add(box(0.42, 0.34, 0.27, plate, 0, 0.32, 0.005)) // cuirass
  spine.add(box(0.3, 0.14, 0.24, plateDark, 0, 0.1, 0.005)) // lower plate
  spine.add(box(0.1, 0.24, 0.012, stripe, 0.1, 0.34, 0.142)) // unit stripe on the chest
  const head = joint(spine, 0, 0.5, 0)
  head.add(box(0.11, 0.08, 0.11, suit, 0, 0.03, 0))
  head.add(box(0.2, 0.24, 0.22, plate, 0, 0.18, 0)) // helm
  head.add(box(0.18, 0.07, 0.03, visor, 0, 0.19, 0.105))
  head.add(box(0.205, 0.03, 0.225, stripe, 0, 0.28, 0))

  const arm = (side: 1 | -1, lead: boolean) => {
    const shoulder = joint(spine, side * 0.255, 0.43, 0)
    shoulder.add(box(0.1, 0.3, 0.1, suit, 0, -0.15, 0))
    shoulder.add(box(0.15, 0.15, 0.16, plate, side * 0.012, -0.04, 0)) // pauldron
    if (lead) shoulder.add(box(0.155, 0.035, 0.165, stripe, side * 0.012, -0.04, 0))
    const elbow = joint(shoulder, 0, -0.3, 0)
    elbow.add(box(0.085, 0.28, 0.085, suit, 0, -0.14, 0))
    elbow.add(box(0.105, 0.2, 0.105, plateDark, 0, -0.13, 0)) // vambrace
    elbow.add(box(0.08, 0.09, 0.09, suit, 0, -0.32, 0)) // hand
    return { shoulder, elbow }
  }
  // the figure faces +z, so its right arm (the lead arm) is at -x
  const armR = arm(-1, true), armL = arm(1, false)

  const leg = (side: 1 | -1) => {
    const hip = joint(hips, side * 0.095, -0.02, 0)
    hip.add(box(0.14, 0.44, 0.15, suit, 0, -0.22, 0))
    hip.add(box(0.16, 0.26, 0.17, plateDark, 0, -0.2, 0.005)) // cuisse
    const knee = joint(hip, 0, -0.44, 0)
    knee.add(box(0.115, 0.44, 0.125, suit, 0, -0.22, 0))
    knee.add(box(0.135, 0.3, 0.145, plate, 0, -0.2, 0.008)) // greave
    knee.add(box(0.12, 0.07, 0.25, plateDark, 0, -0.455, 0.05)) // boot
    return { hip, knee }
  }
  const legR = leg(-1), legL = leg(1)

  // a soft blob under the feet instead of real shadows
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.38, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }))
  blob.rotation.x = -Math.PI / 2
  blob.position.y = 0.006
  root.add(blob)

  const cur: Pose = { ...REST }
  let phase = 0
  let clock = 0
  let shownYaw = 0

  const target = (v: FigureView, dt: number): Pose => {
    const p: Pose = { ...REST }
    const speed = Math.hypot(v.fwdSpeed, v.sideSpeed)
    clock += dt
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
    return p
  }

  const apply = (v: FigureView) => {
    root.position.set(v.x, 0, v.z)
    root.rotation.y = shownYaw
    tumble.position.y = 0.95 + cur.bodyY * 0.5
    rig.position.y = -0.95 + cur.bodyY * 0.5
    tumble.rotation.x = cur.tumble
    hips.rotation.x = cur.lean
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
      apply(v)
    },
    snap(v) {
      Object.assign(cur, REST)
      shownYaw = v.yaw
      phase = 0
      apply(v)
    },
    setVisible(on) { tumble.visible = on },
  }
}

export interface Dummy {
  root: THREE.Group
  /** paint the chosen zone, or none */
  select(zone: ZoneId | null): void
  /** a short shake when locked on */
  nudge(): void
  update(dt: number): void
}

/** The drill dummy: a post with a plate for each of the five zones, at the heights the engine aims at. */
export function createDummy(m: { headY: number; torsoY: number; armY: number; armX: number; legsY: number; radius: number }): Dummy {
  const root = new THREE.Group()
  const steel = new THREE.MeshStandardMaterial({ color: 0x3d4347, roughness: 0.5, metalness: 0.7 })
  const sack = new THREE.MeshStandardMaterial({ color: 0x7a705c, roughness: 1 })
  const zoneMat = () => new THREE.MeshStandardMaterial({ color: 0x9aa1a6, roughness: 0.55, metalness: 0.35, emissive: PAINT.sodium, emissiveIntensity: 0 })
  const mats: Record<ZoneId, THREE.MeshStandardMaterial> = { head: zoneMat(), torso: zoneMat(), leadArm: zoneMat(), offArm: zoneMat(), legs: zoneMat() }
  root.add(new THREE.Mesh(new THREE.CylinderGeometry(m.radius, m.radius + 0.05, 0.08, 20), steel).translateY(0.04))
  const sway = joint(root, 0, 0.08, 0)
  sway.add(box(0.09, 1.5, 0.09, steel, 0, 0.75, 0)) // the post
  sway.add(box(0.34, 0.5, 0.2, sack, 0, m.torsoY - 0.08, 0))
  sway.add(box(0.4, 0.4, 0.06, mats.torso, 0, m.torsoY - 0.08, 0.13))
  sway.add(box(0.2, 0.22, 0.2, sack, 0, m.headY - 0.08, 0))
  sway.add(box(0.22, 0.25, 0.06, mats.head, 0, m.headY - 0.08, 0.12))
  sway.add(box(m.armX * 2 + 0.16, 0.07, 0.07, steel, 0, m.armY + 0.14 - 0.08, 0)) // the cross-arm
  // the dummy faces +z in its own space, so its lead (right) arm is at -x
  sway.add(box(0.12, 0.46, 0.14, mats.leadArm, -m.armX, m.armY - 0.1 - 0.08, 0.02))
  sway.add(box(0.125, 0.06, 0.145, new THREE.MeshStandardMaterial({ color: PAINT.oxide, roughness: 0.7 }), -m.armX, m.armY + 0.02 - 0.08, 0.02)) // lead-arm band
  sway.add(box(0.12, 0.46, 0.14, mats.offArm, m.armX, m.armY - 0.1 - 0.08, 0.02))
  const legs = new THREE.Group()
  legs.add(box(0.13, 0.62, 0.14, mats.legs, -0.11, 0, 0.02))
  legs.add(box(0.13, 0.62, 0.14, mats.legs, 0.11, 0, 0.02))
  legs.position.y = m.legsY - 0.08
  sway.add(legs)
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }))
  blob.rotation.x = -Math.PI / 2
  blob.position.y = 0.006
  root.add(blob)

  let shake = 0, t = 0
  let chosen: ZoneId | null = null
  return {
    root,
    select(zone) { chosen = zone },
    nudge() { shake = 1 },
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
