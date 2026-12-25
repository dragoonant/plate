// Headless run of the whole slice by the person-like pilot [SIM-4].
//   node --experimental-strip-types tools/slice.ts [--games N] [--seed S] [--trace] [--no-check]
import { createGame, stepInPlace } from '../src/engine/engine.ts'
import { createSlicePilot, slicePilotInput } from '../src/engine/slicepilot.ts'
import { command } from '../src/engine/command.ts'
import { checkInvariants } from '../src/engine/invariants.ts'
import { resolveTuning, areaName, getLevel } from '../src/engine/tuning.ts'
import type { GameState } from '../src/engine/types.ts'

const args = process.argv.slice(2)
const opt = (name: string, def: number) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] !== undefined ? Number(args[i + 1]) : def }
const games = opt('--games', 20), seed0 = opt('--seed', 1)
const trace = args.includes('--trace'), check = !args.includes('--no-check')
const t0 = Date.now()
let won = 0, failureCount = 0
const failures: string[] = []
const sum = { deaths: 0, felled: 0, rests: 0, levels: 0, pickups: 0, fits: 0, welds: 0, doors: 0, stims: 0, tallyLost: 0, seconds: 0, platesLost: 0, sheared: 0, parries: 0, crits: 0 }
const diedIn: Record<string, number> = {}, stoppedAt: Record<string, number> = {}
// the early fights [SIM-5]: everything up to the rest at the second Muster Point (the dummy, the yard Warden)
const EARLY_GOAL = 4
const early = { reached: 0, clean: 0, deaths: 0, seconds: 0 }
for (let g = 0; g < games; g++) {
  const seed = seed0 + g
  let s: GameState = createGame({ levelId: 'test-corridor', seed })
  const T = resolveTuning(s.setup), L = getLevel(s.setup.levelId)
  const pilot = createSlicePilot(seed)
  const maxTicks = Math.round(T.sim.sliceSec * T.sim.hz)
  let lastGoal = -1, earlyDeaths = 0, earlyDone = false
  while (!pilot.done && s.tick < maxTicks) {
    const prev = check && s.tick % 3 === 0 ? structuredClone(s) : null
    const input = slicePilotInput(pilot, s)
    if (pilot.cmd) { const r = command(s, pilot.cmd); if (r.ok) { s = r.state; if (trace) console.log(`  t=${(s.tick / 60).toFixed(0)}s command ${JSON.stringify(pilot.cmd)}`) } }
    const ev = stepInPlace(s, input)
    if (prev) { const bad = checkInvariants(prev, s); if (bad.length) { failureCount += bad.length; for (const b of bad) if (failures.length < 12) failures.push(`seed ${seed} tick ${s.tick}: ${b}`) } }
    for (const e of ev) {
      if (e.type === 'death' && !earlyDone) earlyDeaths++
      if (e.type === 'death') { const a = areaName(L, s.player.pos.x, s.player.pos.z); diedIn[a] = (diedIn[a] ?? 0) + 1 }
      if (trace && ['death', 'felled', 'door', 'pickup', 'salvage', 'fitted', 'weld', 'rested', 'bossStart', 'bossWon', 'tagTaken', 'tagLost', 'wrecked', 'shear'].includes(e.type)) console.log(`  t=${(s.tick / 60).toFixed(0)}s ${JSON.stringify(e)} hp=${Math.round(s.player.hp)} tally=${s.player.tally}`)
    }
    if (!earlyDone && pilot.goal >= EARLY_GOAL) { earlyDone = true; early.reached++; early.seconds += s.tick / T.sim.hz; if (!earlyDeaths) early.clean++ }
    if (trace && pilot.goal !== lastGoal) { lastGoal = pilot.goal; console.log(`  t=${(s.tick / 60).toFixed(0)}s goal ${pilot.goal} at ${s.player.pos.x.toFixed(1)},${s.player.pos.z.toFixed(1)}`) }
  }
  early.deaths += earlyDeaths
  if (s.boss === 'won') won++
  else { const a = `goal ${pilot.goal} in ${areaName(L, s.player.pos.x, s.player.pos.z)}`; stoppedAt[a] = (stoppedAt[a] ?? 0) + 1 }
  for (const k of Object.keys(sum) as (keyof typeof sum)[]) sum[k] += k === 'seconds' ? s.tick / T.sim.hz : (s.stats as unknown as Record<string, number>)[k]
  if (trace) console.log(`seed ${seed}: boss ${s.boss}, goal ${pilot.goal}, ${(s.tick / 60).toFixed(0)}s, level ${s.player.level}, ${JSON.stringify(s.stats)}`)
}
const pg = (k: keyof typeof sum, d = 1) => (sum[k] / games).toFixed(d)
console.log(`slice: boss beaten ${won}/${games}   mean ${pg('seconds', 0)}s   deaths ${pg('deaths')}   felled ${pg('felled')}   rests ${pg('rests')}   levels ${pg('levels')}`)
console.log(`per game: pickups ${pg('pickups')}  field-fits ${pg('fits', 2)}  welds ${pg('welds', 2)}  doors ${pg('doors')}  stims ${pg('stims')}  plates lost ${pg('platesLost')}  sheared ${pg('sheared')}  parries ${pg('parries')}  crits ${pg('crits')}  Tally lost ${pg('tallyLost', 0)}`)
console.log(`early fights: second Muster Point lit ${early.reached}/${games}, without dying ${early.clean}/${games}, deaths ${(early.deaths / games).toFixed(2)} a game, ${(early.seconds / Math.max(1, early.reached)).toFixed(0)}s`)
console.log(`deaths by place: ${JSON.stringify(diedIn)}`)
if (won < games) console.log(`stopped short: ${JSON.stringify(stoppedAt)}`)
console.log(`invariant failures: ${failureCount}`)
for (const f of failures) console.log('  ' + f)
console.log(`took ${((Date.now() - t0) / 1000).toFixed(1)}s`)
// [SIM-5] the early fights are winnable by a person
const earlyOk = games < 20 || (early.reached / games >= 0.9 && early.clean / games >= 0.5)
if (!earlyOk) console.log(`FAIL: early fights outside their band (second Muster Point lit ${early.reached}/${games}, want 90% or more; without dying ${early.clean}/${games}, want 50% or more)`)
process.exit(failureCount > 0 || !earlyOk ? 1 : 0)
