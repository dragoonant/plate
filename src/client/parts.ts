// The part library [D6]: every character is built from separately generated rigid parts, one GLB each in
// public/models/. A part is loaded once, turned to a known pose (up is +y, front is +z, centred on its box) and then
// fitted to the box a figure gives it. A part that fails to load leaves the box stand-in in place (KB rule 26).
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import config from '../data/parts.json' with { type: 'json' }

export interface PartDef { align?: string; wideEnd?: string; rot?: number[]; flip?: boolean }
const DEFS = config as Record<string, PartDef>
export const PART_IDS = Object.keys(DEFS)

interface Part { geo: THREE.BufferGeometry; size: THREE.Vector3; map: THREE.Texture | null; tris: number }
const lib = new Map<string, Part>()
const fitted = new Map<string, THREE.BufferGeometry>()
const failed: string[] = []

/** The three principal axes of a point cloud, longest first (power iteration with deflation; three unknowns). */
function principalAxes(pos: THREE.BufferAttribute): THREE.Vector3[] {
  const n = pos.count, c = new THREE.Vector3()
  for (let i = 0; i < n; i++) c.add(new THREE.Vector3().fromBufferAttribute(pos, i))
  c.divideScalar(n)
  const m = [0, 0, 0, 0, 0, 0] // xx xy xz yy yz zz
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i) - c.x, y = pos.getY(i) - c.y, z = pos.getZ(i) - c.z
    m[0] += x * x; m[1] += x * y; m[2] += x * z; m[3] += y * y; m[4] += y * z; m[5] += z * z
  }
  const mul = (v: THREE.Vector3) => new THREE.Vector3(m[0] * v.x + m[1] * v.y + m[2] * v.z, m[1] * v.x + m[3] * v.y + m[4] * v.z, m[2] * v.x + m[4] * v.y + m[5] * v.z)
  const axes: THREE.Vector3[] = []
  for (let k = 0; k < 2; k++) {
    let v = new THREE.Vector3(0.61, 0.53, 0.59)
    for (let it = 0; it < 80; it++) {
      v = mul(v)
      for (const a of axes) v.addScaledVector(a, -v.dot(a))
      v.normalize()
    }
    axes.push(v)
  }
  axes.push(new THREE.Vector3().crossVectors(axes[0], axes[1]).normalize())
  return axes
}

function normalise(scene: THREE.Object3D, def: PartDef): { geo: THREE.BufferGeometry; map: THREE.Texture | null } {
  scene.updateMatrixWorld(true)
  const geos: THREE.BufferGeometry[] = []
  let map: THREE.Texture | null = null
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const src = mesh.geometry
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', src.getAttribute('position').clone())
    if (src.getAttribute('normal')) g.setAttribute('normal', src.getAttribute('normal').clone())
    if (src.getAttribute('uv')) g.setAttribute('uv', src.getAttribute('uv').clone())
    if (src.index) g.setIndex(src.index.clone())
    g.applyMatrix4(mesh.matrixWorld)
    geos.push(g)
    const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial
    map ??= mat.map ?? null
  })
  let geo = geos.length === 1 ? geos[0] : mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)))
  if (!geo.getAttribute('normal')) geo.computeVertexNormals()
  if (def.align === 'pca') {
    // a long thing photographed lying at an angle: stand its length along +y and its width along +x
    const [a, b, c] = principalAxes(geo.getAttribute('position') as THREE.BufferAttribute)
    const basis = new THREE.Matrix4().makeBasis(b, a, c)
    if (basis.determinant() < 0) basis.makeBasis(b, a, c.negate())
    geo.applyMatrix4(basis.invert())
    if (def.wideEnd) {
      geo.computeBoundingBox()
      const bb = geo.boundingBox!, pos = geo.getAttribute('position'), cut = (bb.max.y - bb.min.y) * 0.25
      let top = 0, bot = 0, nt = 0, nb = 0
      for (let i = 0; i < pos.count; i++) {
        const r = Math.hypot(pos.getX(i), pos.getZ(i)), y = pos.getY(i)
        if (y > bb.max.y - cut) { top += r; nt++ } else if (y < bb.min.y + cut) { bot += r; nb++ }
      }
      const topWide = top / Math.max(1, nt) > bot / Math.max(1, nb)
      if (topWide !== (def.wideEnd === 'top')) geo.rotateZ(Math.PI)
    }
  }
  if (def.rot) { const d = Math.PI / 180; geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(def.rot[0] * d, def.rot[1] * d, def.rot[2] * d))) }
  if (def.flip) geo.rotateX(Math.PI)
  geo.computeBoundingBox()
  const mid = geo.boundingBox!.getCenter(new THREE.Vector3())
  geo.translate(-mid.x, -mid.y, -mid.z)
  geo.computeBoundingBox()
  return { geo, map }
}

/** Load every part. Never rejects: a part that fails is listed and its stand-in stays. */
export async function loadParts(base = './models/'): Promise<void> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  await Promise.all(PART_IDS.map(async (id) => {
    try {
      const gltf = await loader.loadAsync(`${base}${id}.glb`)
      const { geo, map } = normalise(gltf.scene, DEFS[id])
      if (map) { map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4 }
      lib.set(id, { geo, map, size: geo.boundingBox!.getSize(new THREE.Vector3()), tris: (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3 })
    } catch { failed.push(id) }
  }))
}
export const partsReport = (): { loaded: string[]; failed: string[]; tris: Record<string, number> } => ({ loaded: [...lib.keys()], failed: [...failed], tris: Object.fromEntries([...lib].map(([k, p]) => [k, p.tris])) })
export const hasPart = (id: string): boolean => lib.has(id)

export interface FitOptions {
  /** oversize on each axis, so neighbouring parts overlap at the joints (default 1.06) */
  pad?: number | [number, number, number]
  /** how far width and depth may be stretched away from the part's own proportions (default 1.5) */
  stretch?: number
  /** mirror across x: a left part made from the right one */
  mirror?: boolean
  /** degrees about x, y, z applied before fitting (a shield carried edge-on, a boot that came out sideways) */
  turn?: [number, number, number]
  /** multiply the painted colour */
  tint?: number
}

function fit(id: string, w: number, h: number, d: number, o: FitOptions): THREE.BufferGeometry {
  const key = `${id}|${w}|${h}|${d}|${JSON.stringify(o.pad ?? 0)}|${o.stretch ?? 0}|${o.mirror ? 1 : 0}|${(o.turn ?? []).join(',')}`
  let g = fitted.get(key)
  if (g) return g
  const part = lib.get(id)!
  g = part.geo.clone()
  if (o.turn) {
    const k = Math.PI / 180
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(o.turn[0] * k, o.turn[1] * k, o.turn[2] * k)))
    g.computeBoundingBox()
    const mid = g.boundingBox!.getCenter(new THREE.Vector3())
    g.translate(-mid.x, -mid.y, -mid.z)
  }
  g.computeBoundingBox()
  const size = g.boundingBox!.getSize(new THREE.Vector3())
  const pad = typeof o.pad === 'number' ? [o.pad, o.pad, o.pad] : o.pad ?? [1.06, 1.06, 1.06]
  const st = o.stretch ?? 1.5
  const sy = h / size.y
  const clamp = (v: number) => Math.min(sy * st, Math.max(sy / st, v))
  const sx = clamp(w / size.x), sz = clamp(d / size.z)
  g.scale(sx * pad[0] * (o.mirror ? -1 : 1), sy * pad[1], sz * pad[2])
  if (o.mirror) { // put the faces the right way out again
    if (!g.index) g = g.toNonIndexed()
    const idx = g.index
    if (idx) for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i); idx.setX(i, idx.getX(i + 2)); idx.setX(i + 2, a) }
    else { const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = g.getAttribute('uv'); for (const at of [p, n, uv]) if (at) for (let i = 0; i < at.count; i += 3) for (let c = 0; c < at.itemSize; c++) { const a = at.getComponent(i, c); at.setComponent(i, c, at.getComponent(i + 2, c)); at.setComponent(i + 2, c, a) } }
    g.computeVertexNormals()
  }
  g.computeBoundingBox(); g.computeBoundingSphere()
  fitted.set(key, g)
  return g
}

/** Put a generated part in place of a stand-in box: same place, fitted to the box's size. False when the part did not load. */
export function dress(mesh: THREE.Mesh, id: string, o: FitOptions = {}): boolean {
  const part = lib.get(id)
  const box = (mesh.geometry as THREE.BoxGeometry).parameters
  if (!part || !box) return false
  mesh.userData.box = { w: box.width, h: box.height, d: box.depth }
  mesh.userData.part = id
  mesh.geometry = fit(id, box.width, box.height, box.depth, o)
  mesh.material = new THREE.MeshStandardMaterial({ map: part.map, color: o.tint ?? 0xffffff, roughness: 0.72, metalness: 0.12 })
  return true
}

/** A part on its own at its natural proportions, `height` tall (the gallery, plates lying on the floor). */
export function partMesh(id: string, height: number, o: FitOptions = {}): THREE.Mesh | null {
  const part = lib.get(id)
  if (!part) return null
  const k = height / part.size.y
  const m = new THREE.Mesh(new THREE.BoxGeometry(part.size.x * k, height, part.size.z * k))
  dress(m, id, { pad: 1, stretch: 1, ...o })
  return m
}

let crackTex: THREE.Texture | null = null
/** A sheet of dark jagged lines, laid over a cracked plate [UI-8]. */
export function crackMaterial(): THREE.MeshStandardMaterial {
  if (!crackTex) {
    const c = document.createElement('canvas'); c.width = c.height = 256
    const g = c.getContext('2d')!
    let seed = 7
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    g.lineCap = 'round'
    for (let i = 0; i < 26; i++) {
      let x = rnd() * 256, y = rnd() * 256, a = rnd() * Math.PI * 2
      g.strokeStyle = i % 3 ? '#1a0f0c' : '#7a2c1a'
      g.lineWidth = 1.5 + rnd() * 3
      g.beginPath(); g.moveTo(x, y)
      for (let s = 0; s < 7; s++) { a += (rnd() - 0.5) * 1.6; x += Math.cos(a) * (10 + rnd() * 22); y += Math.sin(a) * (10 + rnd() * 22); g.lineTo(x, y) }
      g.stroke()
    }
    crackTex = new THREE.CanvasTexture(c)
    crackTex.wrapS = crackTex.wrapT = THREE.RepeatWrapping
    crackTex.repeat.set(3, 3)
    crackTex.colorSpace = THREE.SRGBColorSpace
  }
  return new THREE.MeshStandardMaterial({ map: crackTex, transparent: true, alphaTest: 0.35, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
}
