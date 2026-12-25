// Ground-plane geometry shared by the engine, the pilots, the validator and the camera. No DOM, no three.js.
import type { Solid, Vec2 } from './types.ts'

export const TAU = Math.PI * 2
export const wrapAngle = (a: number): number => {
  const w = (a + Math.PI) % TAU
  return (w < 0 ? w + TAU : w) - Math.PI
}
export const fwdOf = (yaw: number): Vec2 => ({ x: Math.sin(yaw), z: Math.cos(yaw) })
export const rightOf = (yaw: number): Vec2 => ({ x: -Math.cos(yaw), z: Math.sin(yaw) })
export const yawOf = (dx: number, dz: number): number => Math.atan2(dx, dz)
/** Turn `from` toward `to` by at most `maxStep` radians. */
export function turnToward(from: number, to: number, maxStep: number): number {
  const d = wrapAngle(to - from)
  return Math.abs(d) <= maxStep ? wrapAngle(to) : wrapAngle(from + Math.sign(d) * maxStep)
}

/** How far a circle at (x, z) sinks into a box: 0 when clear. */
export function penetration(s: Solid, x: number, z: number, r: number): number {
  const cx = Math.min(Math.max(x, s.x0), s.x1), cz = Math.min(Math.max(z, s.z0), s.z1)
  const dx = x - cx, dz = z - cz
  const d2 = dx * dx + dz * dz
  if (d2 > 0) return Math.max(0, r - Math.sqrt(d2))
  return r + Math.min(x - s.x0, s.x1 - x, z - s.z0, s.z1 - z) // the centre is inside the box
}

/** [COL-1] Push a circle out of one box. Mutates and returns true when it moved. */
export function pushOut(s: Solid, p: Vec2, r: number): boolean {
  const cx = Math.min(Math.max(p.x, s.x0), s.x1), cz = Math.min(Math.max(p.z, s.z0), s.z1)
  const dx = p.x - cx, dz = p.z - cz
  const d2 = dx * dx + dz * dz
  if (d2 >= r * r) return false
  if (d2 > 1e-12) {
    const d = Math.sqrt(d2)
    p.x = cx + (dx / d) * r
    p.z = cz + (dz / d) * r
    return true
  }
  const l = p.x - s.x0, rr = s.x1 - p.x, n = p.z - s.z0, f = s.z1 - p.z
  const m = Math.min(l, rr, n, f)
  if (m === l) p.x = s.x0 - r
  else if (m === rr) p.x = s.x1 + r
  else if (m === n) p.z = s.z0 - r
  else p.z = s.z1 + r
  return true
}

/** Where along a-b (0..1) the segment first enters the box grown by `pad`, or 1 when it never does. */
export function segmentHit(s: Solid, a: Vec2, b: Vec2, pad = 0): number {
  const dx = b.x - a.x, dz = b.z - a.z
  let t0 = 0, t1 = 1
  for (const [p, d, lo, hi] of [[a.x, dx, s.x0 - pad, s.x1 + pad], [a.z, dz, s.z0 - pad, s.z1 + pad]] as const) {
    if (Math.abs(d) < 1e-12) {
      if (p < lo || p > hi) return 1
      continue
    }
    let ta = (lo - p) / d, tb = (hi - p) / d
    if (ta > tb) [ta, tb] = [tb, ta]
    t0 = Math.max(t0, ta)
    t1 = Math.min(t1, tb)
    if (t0 > t1) return 1
  }
  return t0
}

/** [LOCK-5] No solid as tall as `minH` crosses the straight line a-b. */
export function sightClear(solids: Solid[], a: Vec2, b: Vec2, minH: number): boolean {
  for (const s of solids) if (s.h >= minH && segmentHit(s, a, b) < 1) return false
  return true
}
