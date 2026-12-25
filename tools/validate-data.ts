// Validates src/data/*.json and checks the spec's `group.key` references both ways. node --experimental-strip-types tools/validate-data.ts
import { readFileSync, readdirSync } from 'node:fs'
import tuning from '../src/data/tuning.json' with { type: 'json' }
import levelsJson from '../src/data/levels.json' with { type: 'json' }
import type { LevelDef, Tuning } from '../src/engine/types.ts'
import { penetration } from '../src/engine/geom.ts'

const errors: string[] = []
const fail = (m: string) => errors.push(m)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

// ---- tuning: groups of finite numbers or arrays of finite numbers
const t = tuning as unknown as Record<string, Record<string, unknown>>
const keys = new Set<string>()
for (const [g, grp] of Object.entries(t)) {
  if (g === '$comment') continue
  if (grp === null || typeof grp !== 'object' || Array.isArray(grp)) { fail(`tuning.${g}: expected a group`); continue }
  for (const [k, v] of Object.entries(grp)) {
    keys.add(`${g}.${k}`)
    if (isNum(v) || (Array.isArray(v) && v.length > 0 && v.every(isNum))) continue
    fail(`tuning.${g}.${k}: expected a finite number or an array of them, got ${JSON.stringify(v)}`)
  }
}
const T = tuning as unknown as Tuning
// relations the rules lean on
if (!(T.sim.hz >= 30)) fail('sim.hz: must be at least 30')
if (!(T.move.walkSpeed < T.move.runSpeed && T.move.runSpeed < T.move.sprintSpeed)) fail('move: walkSpeed < runSpeed < sprintSpeed')
if (!(T.move.lockSpeed <= T.move.runSpeed)) fail('move.lockSpeed: must not exceed runSpeed')
if (!(T.move.deadzone < T.move.walkStick && T.move.walkStick < 1)) fail('move: deadzone < walkStick < 1')
if (!(T.load.lightBelow < T.load.heavyFrom && T.load.heavyFrom < T.load.overFrom)) fail('load: lightBelow < heavyFrom < overFrom')
for (const k of ['rollDist', 'rollSec', 'rollIframeSec'] as const) if (T.load[k].length !== 3) fail(`load.${k}: needs 3 values (light, standard, heavy)`)
if (T.load.regenScale.length !== 4) fail('load.regenScale: needs 4 values')
for (let i = 0; i < 3; i++) if (!(T.dodge.iframeStartSec + T.load.rollIframeSec[i] < T.load.rollSec[i])) fail(`load: roll tier ${i} is invulnerable for its whole length`)
if (!(T.dodge.iframeStartSec + T.dodge.backstepIframeSec < T.dodge.backstepSec)) fail('dodge: backstep is invulnerable for its whole length')
if (!(T.dodge.rollCost < T.stamina.max && T.dodge.backstepCost < T.stamina.max)) fail('dodge: costs must be below stamina.max')
if (!(T.lock.range < T.lock.breakRange)) fail('lock.range: must be below breakRange')
if (!(T.camera.minDistance < T.camera.hideBelow && T.camera.hideBelow < T.camera.distance)) fail('camera: minDistance < hideBelow < distance')
if (!(T.camera.pitchMin < 0 && T.camera.pitchMax > 0)) fail('camera: pitchMin < 0 < pitchMax')

// ---- levels
const levels = levelsJson.levels as unknown as LevelDef[]
const R = T.player.radius
// [COL-3] the longest move in one tick: a sprint, or the first tick of the longest roll
const dt = 1 / T.sim.hz
let maxMove = T.move.sprintSpeed * dt
for (let i = 0; i < 3; i++) { const u = 1 / Math.round(T.load.rollSec[i] * T.sim.hz); maxMove = Math.max(maxMove, T.load.rollDist[i] * (2 * u - u * u)) }
maxMove = Math.max(maxMove, T.dodge.backstepDist * (2 / Math.round(T.dodge.backstepSec * T.sim.hz)))
const ids = new Set<string>()
for (const L of levels) {
  const at = (m: string) => `levels ${L.id}: ${m}`
  if (ids.has(L.id)) fail(at('duplicate id')); ids.add(L.id)
  const solidIds = new Set<string>()
  let thinnest = Infinity
  for (const s of L.solids) {
    if (solidIds.has(s.id)) fail(at(`duplicate solid ${s.id}`)); solidIds.add(s.id)
    if (!(s.x0 < s.x1 && s.z0 < s.z1 && s.h > 0)) fail(at(`solid ${s.id} has no size`))
    if (s.x0 < L.bounds.x0 - 1e-9 || s.x1 > L.bounds.x1 + 1e-9 || s.z0 < L.bounds.z0 - 1e-9 || s.z1 > L.bounds.z1 + 1e-9) fail(at(`solid ${s.id} leaves the bounds`))
    thinnest = Math.min(thinnest, s.x1 - s.x0, s.z1 - s.z0)
  }
  if (!(maxMove < thinnest + R)) fail(at(`COL-3: a ${maxMove.toFixed(3)} m move could pass a ${thinnest.toFixed(2)} m wall`))
  const clear = (x: number, z: number, r: number) => L.solids.every((s) => penetration(s, x, z, r) === 0)
  if (!clear(L.start.x, L.start.z, R + 0.2)) fail(at('the start is inside or against a solid'))
  // flood the walkable ground from the start on a grid: it must be sealed, and reach every Muster Point and target
  const G = 0.2
  const nx = Math.round((L.bounds.x1 - L.bounds.x0) / G), nz = Math.round((L.bounds.z1 - L.bounds.z0) / G)
  const cell = (x: number, z: number): [number, number] => [Math.round((x - L.bounds.x0) / G), Math.round((z - L.bounds.z0) / G)]
  const seen = new Uint8Array((nx + 1) * (nz + 1))
  const open = (i: number, j: number) => clear(L.bounds.x0 + i * G, L.bounds.z0 + j * G, R)
  const queue: [number, number][] = [cell(L.start.x, L.start.z)]
  seen[queue[0][0] + queue[0][1] * (nx + 1)] = 1
  let leaked = false
  while (queue.length) {
    const [i, j] = queue.pop()!
    if (i <= 0 || j <= 0 || i >= nx || j >= nz) { leaked = true; continue }
    for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]] as [number, number][]) {
      const k = a + b * (nx + 1)
      if (a < 0 || b < 0 || a > nx || b > nz || seen[k] || !open(a, b)) continue
      seen[k] = 1
      queue.push([a, b])
    }
  }
  if (leaked) fail(at('the walkable ground is not sealed by solids'))
  const reached = (x: number, z: number, within: number) => {
    const [ci, cj] = cell(x, z), n = Math.ceil(within / G)
    for (let a = ci - n; a <= ci + n; a++) for (let b = cj - n; b <= cj + n; b++) if (a >= 0 && b >= 0 && a <= nx && b <= nz && seen[a + b * (nx + 1)] && Math.hypot(L.bounds.x0 + a * G - x, L.bounds.z0 + b * G - z) <= within) return true
    return false
  }
  const pointIds = new Set<string>()
  for (const m of L.musters) {
    if (pointIds.has(m.id)) fail(at(`duplicate id ${m.id}`)); pointIds.add(m.id)
    if (!clear(m.x, m.z, R)) fail(at(`muster ${m.id} is inside a solid`))
    if (!reached(m.x, m.z, T.muster.radius * 0.5)) fail(at(`muster ${m.id} cannot be reached from the start`))
  }
  for (const g of L.targets) {
    if (pointIds.has(g.id)) fail(at(`duplicate id ${g.id}`)); pointIds.add(g.id)
    if (g.kind !== 'dummy') fail(at(`target ${g.id}: unknown kind ${String(g.kind)}`))
    if (!clear(g.x, g.z, T.dummy.radius + 2 * R)) fail(at(`target ${g.id} has no room to walk round it`))
    if (!reached(g.x, g.z, T.dummy.radius + R + 0.4)) fail(at(`target ${g.id} cannot be reached from the start`))
    if (Math.hypot(g.x - L.start.x, g.z - L.start.z) < 3) fail(at(`target ${g.id} is on the start`))
  }
  if (L.musters.length === 0) fail(at('no Muster Point'))
  for (const l of L.lamps) if (l.x < L.bounds.x0 || l.x > L.bounds.x1 || l.z < L.bounds.z0 || l.z > L.bounds.z1) fail(at(`lamp at ${l.x},${l.z} is outside the bounds`))
}

// ---- the spec and tuning.json name the same keys
const spec = readFileSync(new URL('../docs/spec/10-rules.md', import.meta.url), 'utf8')
const named = new Set<string>()
for (const m of spec.matchAll(/`([a-z][A-Za-z0-9]*)\.([A-Za-z][A-Za-z0-9]*)`/g)) {
  const ref = `${m[1]}.${m[2]}`
  if (!(m[1] in t)) continue // not a tuning group: `query.hud`, `setup.load`, `player.invuln`
  named.add(ref)
  if (!keys.has(ref)) fail(`spec names \`${ref}\` but tuning.json has no such key`)
}
for (const k of keys) if (!named.has(k)) fail(`tuning.${k} is not named in the spec`)

// ---- every tuning key is read somewhere in the source [ARCH-6]
const src: string[] = []
const walk = (dir: URL) => { for (const e of readdirSync(dir, { withFileTypes: true })) { const u = new URL(e.name + (e.isDirectory() ? '/' : ''), dir); if (e.isDirectory()) walk(u); else if (e.name.endsWith('.ts')) src.push(readFileSync(u, 'utf8')) } }
walk(new URL('../src/', import.meta.url)); walk(new URL('../tools/', import.meta.url))
const all = src.join('\n')
for (const k of keys) { const [g, f] = k.split('.'); if (!new RegExp(`\\b${g}\\.${f}\\b`).test(all)) fail(`tuning.${k} is read nowhere in src/ or tools/`) }

if (errors.length) {
  for (const e of errors) console.log(`FAIL: ${e}`)
  console.log(`${errors.length} problem(s)`)
  process.exit(1)
}
console.log(`ok: ${keys.size} tuning keys (all named in the spec and read in the source), ${levels.length} level(s), ${levels.reduce((n, l) => n + l.solids.length, 0)} solids, longest one-tick move ${maxMove.toFixed(3)} m`)
