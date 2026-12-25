import { createGame, stepInPlace, checkInvariants } from '../../src/engine/index.ts'
import type { GameEvent, GameState, Input, Setup } from '../../src/engine/index.ts'

export const HZ = 60
export const ticks = (sec: number): number => Math.round(sec * HZ)
export const game = (o: Partial<Setup> = {}): GameState => createGame({ levelId: 'test-corridor', seed: 1, ...o })

/** Hold one input for n ticks, checking the invariants after each. Mutates the state. */
export function run(s: GameState, input: Partial<Input>, n: number): GameEvent[] {
  const events: GameEvent[] = []
  for (let i = 0; i < n; i++) {
    const prev = structuredClone(s)
    events.push(...stepInPlace(s, input))
    const bad = checkInvariants(prev, s)
    if (bad.length) throw new Error(`tick ${s.tick}: ${bad.join('; ')}`)
  }
  return events
}

/** A short dodge press: three ticks down, one up. Returns the release tick's events. */
export function tapDodge(s: GameState, base: Partial<Input> = {}): GameEvent[] {
  run(s, { ...base, dodge: true }, 3)
  return run(s, { ...base, dodge: false }, 1)
}

/** One press of a held button or flick, then a tick with everything released. */
export function press(s: GameState, input: Partial<Input>, camYaw = 0): GameEvent[] {
  return [...run(s, { camYaw, ...input }, 2), ...run(s, { camYaw }, 1)]
}

/** Stand the player in the drill hall, 6 m in front of the dummy, facing it. */
export function inHall(o: Partial<Setup> = {}): GameState {
  const s = game(o)
  s.player.pos = { x: 0, z: 24 }
  return s
}
export const types = (ev: GameEvent[]): string[] => ev.map((e) => e.type)
