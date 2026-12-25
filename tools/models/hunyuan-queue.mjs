// Image-to-3D jobs on the local Hunyuan Studio (:7860), strictly one after another (KB rules 10, 17).
//   node tools/models/hunyuan-queue.mjs <id>:<pick>[:faces[:tex]] ...     [--octree 512] [--force]
// Reads tools/out/concepts/<id>-<pick>.png, writes tools/out/models/raw/<id>.glb (textured) and <id>.shape.glb.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? Number(args[i + 1]) : d }
const force = args.includes('--force')
const API = 'http://127.0.0.1:7860/api'
const get = async (p) => (await fetch(API + p)).json()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const out = path.resolve('tools/out/models/raw')
await mkdir(out, { recursive: true })
let failed = 0
for (const spec of args.filter((a) => a.includes(':'))) {
  const [id, pick, faces = '40000', tex = '1024'] = spec.split(':')
  if (!force && existsSync(path.join(out, `${id}.glb`))) { console.log(`skip ${id}`); continue }
  for (;;) { const st = await get('/local').catch(() => null); if (!st || !(st.busy || st.queued)) break; await sleep(10000) }
  const image = (await readFile(path.resolve('tools/out/concepts', `${id}-${pick}.png`))).toString('base64')
  const t0 = Date.now()
  let done = false
  for (let attempt = 0; attempt < 2 && !done; attempt++) {
    const res = await fetch(`${API}/jobs`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'image', name: `plate_${id}`, image, params: { seed: 1234 + attempt, steps: 50, octree: opt('octree', 512), faceCount: Number(faces), texture: true, texRes: Number(tex) } }) })
    let job = await res.json()
    if (!res.ok) { console.log(`${id}: submit failed ${JSON.stringify(job).slice(0, 200)}`); break }
    while (!['completed', 'failed', 'cancelled'].includes(job.status)) { await sleep(5000); job = await get(`/jobs/${job.id}`) }
    if (job.status !== 'completed') { console.log(`${id}: ${job.status} (attempt ${attempt + 1}) ${(job.log ?? []).slice(-3).join(' | ').slice(0, 300)}`); continue }
    for (const [f, name] of [['textured.glb', `${id}.glb`], ['shape.glb', `${id}.shape.glb`]]) {
      const r = await fetch(`${API}/jobs/${job.id}/files/${f}`)
      if (r.ok) await writeFile(path.join(out, name), Buffer.from(await r.arrayBuffer()))
    }
    done = existsSync(path.join(out, `${id}.glb`))
  }
  if (!done) failed++
  console.log(`PART ${id} ${done ? 'done' : 'FAILED'} in ${Math.round((Date.now() - t0) / 1000)} s`)
}
console.log(`queue finished, ${failed} failed`)
