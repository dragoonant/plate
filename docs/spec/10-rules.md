# 10 - Rules Spec (<game>, <version>)

Template from 3d-game-generation `templates/spec-10-rules.md`. **The spec is the product** (rules.md rule 2): the engine implements exactly this, tests are named by these ids, and every ambiguity found while building is logged in the last section as `RULING: <id> | <what we did> | <why>` with a status word instead of blocking. Where this spec and the design doc disagree, this spec wins. Every number in `code` is a key in `src/data/tuning.json` (default shown); the engine reads numbers only from data. Mark first guesses *(tune)* and check them with `sim` (rule 30).

Source documents: <design doc sections>.

---

## 0. Engine contract (ARCH)
- **ARCH-1** `createGame(setup) -> State`. `setup = { mapId, <sides / squad>, seed: number, tuning?: Partial<Tuning> }`.
- **ARCH-2** `step(state, action) -> { ok: true, state, events } | { ok: false, reason }`. Pure: never mutates its input, never throws on a bad action (returns `ok: false` with a readable reason).
- **ARCH-3** `legalActions(state) -> Action[]` for the side to act. Never empty while the game is not over: `endPhase` (or the equivalent) is always legal for the acting side.
- **ARCH-4** `query.*` computes every number the UI shows (odds with breakdown, damage range, reachable tiles with costs, previews). The UI never does rules maths.
- **ARCH-5** `view(state, side) -> State` hides what that side cannot see. The AI only reads its own view.
- **ARCH-6** State is **plain JSON**: no classes, Maps, Sets, functions or `undefined`. `JSON.parse(JSON.stringify(s))` round-trips to a deep-equal state (the save snapshot is the state; rule 22).
- **ARCH-7** Randomness comes only from a seeded RNG (sfc32) whose state lives in `state.rng`. Same seed + same actions = same game.
- **ARCH-8** Every resolved roll emits an event with its full breakdown (inputs, modifiers, final chance, the roll, outcome). Every other state change that matters emits an event.
- **ARCH-9** `state.log` keeps the accepted action list (replay and bug reports).

*Real-time variant:* replace ARCH-2 and ARCH-3 with a fixed-step `advance(state, input, dt)` and a deterministic test hook (recipe.md section 11).

## 1. Turn structure (TURN)
- **TURN-1** <sides>
- **TURN-2** <round / phase order>

## 2. Grid and movement (MOVE)
- **MOVE-1** <...>

## 3. <Next area> (<ID>)
<Add one section per area, each with stable ids `AREA-n`. Typical areas: LOS, cover, combat, status effects, visibility (FOG), abilities per class (`ABL-<CLASS>-n`), enemies, mission.>

## N-2. Save (SAV)
- **SAV-1** Envelope `{ game, version, savedAt, setup, seed, actions, snapshot }`; the snapshot reopens (rule 22); storage key `<xx>-save`.
- **SAV-2** Autosave after every accepted action and at game start; Continue names sides, round, whose turn, score and time saved.
- **SAV-3** Unreadable, foreign, old-version or missing-content saves are refused with a reason and an offer to discard.

## N-1. Invariants (INV) - checked by `sim` after every step
- **INV-1** `legalActions` is never empty while the game is not over.
- **INV-2** Hit points stay within 0..max; no unit shares a tile or stands in an impassable tile.
- **INV-3** Counters that must be monotonic are (alarm, round).
- **INV-4** `view` leaks nothing hidden.
- **INV-5** Save then load round-trips to a deep-equal state.

## N. Rulings log
`RULING: <rule id> | <what we did> | <why>` and a status word (`open`, `provisional`, `owner-confirmed`). One per line, newest last.

## Sources
<design doc, owner messages with dates, KB files>
