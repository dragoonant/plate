// One labelled contact sheet of every <id>-sheet.jpg named: node tools/models/sheet.mjs out.jpg id id ...
import sharp from 'sharp'
import path from 'node:path'
const [out, ...ids] = process.argv.slice(2)
const W = 4 * 256, H = 256
const rows = await Promise.all(ids.map(async (id, r) => {
  const img = await sharp(path.join('tools/out/concepts', `${id}-sheet.jpg`)).resize(W, H).toBuffer()
  const label = Buffer.from(`<svg width="200" height="28"><rect width="200" height="28" fill="#000"/><text x="6" y="20" font-family="Arial" font-size="18" fill="#fff">${id}</text></svg>`)
  return [{ input: img, left: 0, top: r * H }, { input: label, left: 0, top: r * H }]
}))
await sharp({ create: { width: W, height: H * ids.length, channels: 3, background: '#fff' } }).composite(rows.flat()).jpeg({ quality: 82 }).toFile(out)
