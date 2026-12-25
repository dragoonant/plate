// Concept images for each model part from the local Flux Studio (:7880): `batch` candidates per entry of
// tools/models/parts.json into tools/out/concepts/<id>-<n>.png, plus a labelled contact sheet per part.
//   node tools/models/gen-concepts.mjs [--only id,id] [--batch 4] [--seed 11] [--force] [--set parts.json]
import { mkdirSync, existsSync, writeFileSync, readFileSync } from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { REPO_ROOT, runJob, parseFlags, list, http } from '../lib/studio.mjs'

const BASE = 'http://localhost:7880'
const flags = parseFlags(process.argv.slice(2), { only: { type: 'string' }, batch: { type: 'string', default: '4' }, force: { type: 'boolean' }, seed: { type: 'string', default: '11' }, set: { type: 'string', default: 'parts.json' } })
const set = JSON.parse(readFileSync(path.join(REPO_ROOT, 'tools/models', flags.set), 'utf8'))
const out = path.join(REPO_ROOT, 'tools/out/concepts')
mkdirSync(out, { recursive: true })
const only = list(flags.only)
const n = Number(flags.batch)
await http(BASE, 'POST', '/api/settings', { body: { freeAfter: false } }).catch(() => {})
for (const [id, p] of Object.entries(set.parts)) {
  if (only.length && !only.includes(id)) continue
  if (!flags.force && existsSync(path.join(out, `${id}-0.png`))) { console.log(`skip ${id}`); continue }
  const r = await runJob(BASE, { model: 'klein', prompt: `${p}, ${set.suffix}`, aspect: '1:1', megapixels: 1, batch: n, seed: Number(flags.seed) }, { want: n })
  r.files.forEach((f, i) => writeFileSync(path.join(out, `${id}-${i}.png`), f.data))
  const tiles = await Promise.all(r.files.map((f) => sharp(f.data).resize(384, 384).toBuffer()))
  await sharp({ create: { width: 384 * tiles.length, height: 384, channels: 3, background: '#fff' } }).composite(tiles.map((input, i) => ({ input, left: i * 384, top: 0 }))).jpeg({ quality: 80 }).toFile(path.join(out, `${id}-sheet.jpg`))
  console.log(`${id}: ${r.files.length} images in ${r.seconds.toFixed(0)} s`)
}
await http(BASE, 'POST', '/api/settings', { body: { freeAfter: true } }).catch(() => {})
