// [ARCH-4] sfc32 with its four-word state held as plain numbers.
export type RngState = [number, number, number, number]

/** A float in [0, 1). Mutates the four words it is given. */
export function rand(r: RngState): number {
  let a = r[0], b = r[1], c = r[2], d = r[3]
  let t = (a + b) | 0
  a = b ^ (b >>> 9)
  b = (c + (c << 3)) | 0
  c = (c << 21) | (c >>> 11)
  d = (d + 1) | 0
  t = (t + d) | 0
  c = (c + t) | 0
  r[0] = a; r[1] = b; r[2] = c; r[3] = d
  return (t >>> 0) / 4294967296
}

/** Four-word state from a seed; the first outputs are thrown away to mix it. */
export function seedRng(seed: number): RngState {
  const s: RngState = [0x9e3779b9 | 0, 0x243f6a88 | 0, 0xb7e15162 | 0, (Number.isFinite(seed) ? Math.floor(seed) : 0) | 0]
  for (let i = 0; i < 15; i++) rand(s)
  return s
}
