// Third-person orbit camera [CAM-1..4]. The client owns yaw and pitch and hands the yaw to the engine in every input.
// A pitch above 0 looks up. The boom is shortened against the level's solids, the floor and the ceiling.
import * as THREE from 'three'
import type { LevelDef, Tuning, Vec2, Vec3 } from '../engine/types.ts'
import { fwdOf, rightOf, segmentHit, wrapAngle, yawOf } from '../engine/geom.ts'

export class OrbitCamera {
  yaw = 0
  pitch = -0.2
  /** the boom's length in the last frame */
  boom = 0
  private dist = 0
  private focus = new THREE.Vector3()
  private ready = false
  private swing: number | null = null // [CAM-4] a yaw the camera is swinging to

  private T: Tuning
  private L: LevelDef
  constructor(T: Tuning, L: LevelDef) { this.T = T; this.L = L }

  reset(yaw: number): void {
    this.yaw = yaw
    this.pitch = -0.2
    this.ready = false
    this.swing = null
  }

  /** [CAM-1] */
  turn(dYaw: number, dPitch: number): void {
    if (dYaw !== 0 || dPitch !== 0) this.swing = null
    this.yaw = wrapAngle(this.yaw + dYaw)
    this.pitch = THREE.MathUtils.clamp(this.pitch + dPitch, this.T.camera.pitchMin, this.T.camera.pitchMax)
  }

  /** [CAM-4] Swing round behind this facing. */
  recentre(yaw: number): void { this.swing = yaw }

  /** [CAM-3] Keep the player and the lock point in view. Called once per tick while locked. */
  track(from: Vec2, to: Vec3, dt: number): void {
    this.swing = null
    const want = yawOf(to.x - from.x, to.z - from.z)
    this.yaw = wrapAngle(this.yaw + wrapAngle(want - this.yaw) * (1 - Math.exp(-9 * dt)))
    const dist = Math.hypot(to.x - from.x, to.z - from.z)
    const wantPitch = THREE.MathUtils.clamp(-0.16 - 0.5 / Math.max(1.5, dist), this.T.camera.pitchMin, this.T.camera.pitchMax)
    this.pitch += (wantPitch - this.pitch) * (1 - Math.exp(-4 * dt))
  }

  /** Per tick: carry on a recentre swing. */
  tick(dt: number): void {
    if (this.swing === null) return
    const d = wrapAngle(this.swing - this.yaw)
    this.yaw = wrapAngle(this.yaw + d * (1 - Math.exp(-10 * dt)))
    this.pitch += (-0.2 - this.pitch) * (1 - Math.exp(-6 * dt))
    if (Math.abs(d) < 0.01) this.swing = null
  }

  /** [CAM-2] How much of the way from a to b is clear of solids taller than `y`, with a margin. */
  private clear(a: Vec2, b: Vec2, y: number, pad: number): number {
    let t = 1
    for (const s of this.L.solids) if (s.h > y - 0.25) t = Math.min(t, segmentHit(s, a, b, pad))
    return t
  }

  apply(cam: THREE.PerspectiveCamera, player: Vec2, dt: number): void {
    const f = fwdOf(this.yaw), r = rightOf(this.yaw)
    const portrait = cam.aspect < 1
    // the pivot: over the player's head line, pushed to the right shoulder as far as the walls allow
    const shoulder = (portrait ? 0.25 : this.T.camera.shoulder) * this.clear(player, { x: player.x + r.x * this.T.camera.shoulder, z: player.z + r.z * this.T.camera.shoulder }, this.T.camera.pivotHeight, 0.3)
    const target = new THREE.Vector3(player.x + r.x * shoulder, this.T.camera.pivotHeight, player.z + r.z * shoulder)
    if (!this.ready) this.focus.copy(target)
    else this.focus.lerp(target, 1 - Math.exp(-18 * dt))
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch)
    const want = this.T.camera.distance * (portrait ? 1.25 : 1)
    const from = { x: this.focus.x, z: this.focus.z }
    const endY = this.focus.y - sp * want
    const to = { x: from.x - f.x * cp * want, z: from.z - f.z * cp * want }
    let t = this.clear(from, to, Math.min(this.focus.y, endY), 0.28)
    // the floor and the ceiling
    if (endY < 0.3) t = Math.min(t, (this.focus.y - 0.3) / (this.focus.y - endY))
    if (endY > this.L.wallHeight - 0.3) t = Math.min(t, (this.L.wallHeight - 0.3 - this.focus.y) / (endY - this.focus.y))
    // the shortest boom is the tuning minimum, or less when even that would put the lens in a wall
    const hard = want * this.clear(from, to, Math.min(this.focus.y, endY), 0.12)
    const allowed = Math.max(Math.min(this.T.camera.minDistance, hard), want * t - 0.05)
    // come in at once, ease back out
    this.dist = !this.ready || allowed < this.dist ? allowed : this.dist + (allowed - this.dist) * (1 - Math.exp(-5 * dt))
    this.boom = this.dist
    this.ready = true
    cam.position.set(this.focus.x - f.x * cp * this.dist, this.focus.y - sp * this.dist, this.focus.z - f.z * cp * this.dist)
    cam.lookAt(cam.position.x + f.x * cp, cam.position.y + sp, cam.position.z + f.z * cp)
  }
}
