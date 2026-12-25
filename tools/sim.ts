// Headless course sim and invariant check [SIM-2]. node --experimental-strip-types tools/sim.ts [--games N] [--seed S] [--load L] [--perfect]
import { createGame, stepInPlace } from '../src/engine/engine.ts'
import { createPilot, pilotInput } from '../src/engine/autopilot.ts'
import { checkInvariants } from '../src/engine/invariants.ts'
import { resolveTuning } from '../src/engine/tuning.ts'
import type { GameState } from '../src/engine/types.ts'

const args = process.argv.slice(2)
const opt = (name: string, def: number) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] !== undefined ? Number(args[i + 1]) : def }
const games = opt('--games', 50)
const seed0 = opt('--seed', 1)
const load = args.includes('--load') ? opt('--load', 0.5) : undefined
const skill = args.includes('--perfect') ? 'perfect' : 'person'

const t0 = Date.now()
const times: number[] = []
const failures: string[] = []
let failureCount = 0, unfinished = 0, roundTrips = 0
const tot = { distance: 0, sprintTicks: 0, rolls: 0, backsteps: 0, refused: 0, locks: 0, zoneChanges: 0, rests: 0 }

for (let g = 0; g < games; g++) {
  const seed = seed0 + g
  const s: GameState = createGame({ levelId: 'test-corridor', seed, ...(load === undefined ? {} : { load }) })
  const T = resolveTuning(s.setup)
  const pilot = createPilot(seed, skill)
  const maxTicks = Math.round(T.sim.courseSec * T.sim.hz)
  let prev: GameState | null = null
  while (!pilot.done && s.tick < maxTicks) {
    prev = structuredClone(s)
    stepInPlace(s, pilotInput(pilot, s))
    const bad = checkInvariants(prev, s)
    if (s.tick % 120 === 0) { // [ARCH-3] the state survives JSON
      roundTrips++
      if (JSON.stringify(JSON.parse(JSON.stringify(s))) !== JSON.stringify(s)) bad.push('ARCH-3 JSON round trip changed the state')
    }
    if (bad.length) { failureCount += bad.length; for (const b of bad) if (failures.length < 10) failures.push(`seed ${seed} tick ${s.tick}: ${b}`) }
  }
  const did = s.stats.rests >= 1 && s.stats.locks >= 1 && s.stats.zoneChanges >= 5 && s.stats.rolls >= 2 && s.stats.backsteps >= 1 && s.stats.sprintTicks > 0
  if (!pilot.done || !did) { unfinished++; if (failures.length < 10) failures.push(`seed ${seed}: course not finished (step ${pilot.i}, ${JSON.stringify(s.stats)})`) }
  else times.push(s.tick / T.sim.hz)
  for (const k of Object.keys(tot) as (keyof typeof tot)[]) tot[k] += s.stats[k]
}

const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0)
const sorted = [...times].sort((a, b) => a - b)
const pg = (k: keyof typeof tot, d = 1) => (tot[k] / games).toFixed(d)
console.log(`pilot: ${skill}  load: ${load ?? 'default'}  games: ${games} (seeds ${seed0}..${seed0 + games - 1})`)
console.log(`course finished: ${games - unfinished}/${games}   time: mean ${mean(times).toFixed(1)}s  min ${(sorted[0] ?? 0).toFixed(1)}s  max ${(sorted[sorted.length - 1] ?? 0).toFixed(1)}s`)
console.log(`per game: distance ${pg('distance')} m  sprint ${(tot.sprintTicks / games / 60).toFixed(1)}s  rolls ${pg('rolls')}  backsteps ${pg('backsteps')}  refused ${pg('refused', 2)}  locks ${pg('locks')}  zone changes ${pg('zoneChanges')}  rests ${pg('rests')}`)
console.log(`invariant failures: ${failureCount}   JSON round trips checked: ${roundTrips}`)
for (const f of failures) console.log('  ' + f)
console.log(`took ${((Date.now() - t0) / 1000).toFixed(1)}s`)
process.exit(failureCount > 0 || unfinished > 0 ? 1 : 0)
