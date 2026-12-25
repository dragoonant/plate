# Plate STATUS

**Rewrite this file at the end of every milestone; do not append.** `ls` every path before claiming it exists.

**As of:** 2026-12-25 | **Milestone:** M6 done: the vertical slice is built (M0 to M6) | **Live:** https://dragoonant.github.io/plate/

M3 to M6 were built in one unattended overnight session on 2026-12-25 under the owner's standing answers (`PLAN.md` section 2). Nothing in them has been seen, played or heard by the owner yet. The section "For the owner to judge" lists what needs their eyes, hands and ears.

## What works now
| Area | State | Evidence |
|---|---|---|
| Design, decisions | Whole-game design draft; D1-D12; every open question answered or defaulted | `docs/GAME-DESIGN.md`, `PLAN.md` |
| Spec | 215 rule ids with a rulings log; every id is in a test title, every tuning key is named in the spec | `docs/spec/10-rules.md`, `tests/unit/coverage.test.ts`, `tools/validate-data.ts` |
| Engine | Pure 60 Hz step, plain-JSON state (v3), own collision. One `Fighter` model for player and enemies. Plates (intact, cracked, sheared), blunt, slash and pierce, attack arcs and zone lock (aimed attacks wind up 1.1 times as long), poise, Stance, guard, guard break, parry, criticals, stims and weld canisters | `src/engine/` |
| Slice level | One cut of the Night Shift district: Sub-basement B-03 (drill corridor, hall, holding yard), Landing 11, Stack Row, Flat 11-04, a hidden Dry store behind a false panel, Barricade Hall, The Gallery, Service Passage, Service Bay, Muster Hall. Three Muster Points, two shortcuts (a shutter and a door opened from one side), seven things to find | `src/data/levels.json`, `tools/level/gen_level.py` |
| Enemies | Drill dummy; the first Warden; Scavenger; Line Warden; Catch-pole Warden; Breacher (stays down once felled); Block hound; Marksman with bolts you can sidestep or block; packs that wake together | `src/engine/enemy.ts`, `src/data/enemies.json` |
| Boss | Sergeant-at-Arms Voss behind two Shield-bearers in the Muster Hall. The gate drops behind you, the wall strikes one at a time on his whistle, he steps down when the wall is broken and speeds up at 40% health | spec section 31, `tests/unit/slice.test.ts` |
| Salvage | A sheared plate lies where it fell and stops at walls. Take it, field-fit it to a bare zone at half strength, or carry it to a Muster Point and bolt it on. Weld canisters restore a cracked plate | spec sections 27-29 |
| Death loop | Tally from kills, dropped as a locker tag where you died and lost if you die again first. Your own lost plates lie in the world for one more life, then come back Wrecked at half strength until reforged | spec section 32 |
| Progression | Levels bought with Tally at a Muster Point (Vigor, Wind), a plate upgrade tier and a weapon upgrade bought with Rivets and Bar stock, reforge of Wrecked plates, travel between lit Muster Points from the first | spec sections 32-33, `src/engine/progress.ts`, `src/engine/command.ts` |
| Weapons | Duty baton, proctor's blade and a maul found in the slice, each with a light string, heavy, charged heavy, counter and critical | `src/data/gear.json` |
| Figures (M3) | 21 model parts made on the owner's PC (Flux concept, Hunyuan image-to-3D), each a rigid mesh on one joint of a shared skeleton, so plates crack and come off as their own meshes. 69,000 triangles in all | `docs/figures.md`, `public/models/`, `src/data/parts.json`, `?gallery`, `docs/status/m3-*.jpg` |
| Touch (KB rule 31) | yes, every action: stick, drag to look, ROLL, LOCK, HIT, HEAVY, GUARD, PARRY, STIM / WELD with a small button to change canister, SWAP, NEXT target, zone swipe, the context tag (rest, open, take, fit), the Muster Point sheet by tapping, pause, sound switch | `src/client/touch.ts`, spec TOUCH-1..8, `docs/status/m5-phone-*.jpg` |
| HUD and menus | Duty-card HUD (health, stamina, plate pips, weapon, canister, load, Tally, level), target card, boss bar, context prompt, slips, pause, and a Muster Point sheet with five tabs worked by touch, pad or keys | `src/client/hud.ts`, `src/client/muster.ts` |
| Sound (M6) | 35 effects in 56 files and 6 music tracks, all made locally with Audio Studio, levelled by measurement, switched on. Positioned effects, footsteps, a room-tone loop, music that follows explore, fight, boss, Muster Point, victory and defeat. A SOUND switch in the pause menu | `src/client/audio/`, `src/data/audio.json`, `public/audio/`, `sounds.html` |
| Tuning panel (M6) | `?tune`: every number in `tuning.json`, changed live, kept for new duties in that browser, COPY as JSON, RESET | `src/client/tune.ts`, spec TUNE-1 |
| Save/Continue (rule 22) | yes: saves on a new duty, on every rest and on each Muster Point purchase; version 3; older saves are refused with a reason | `src/client/save.ts` |
| Pilots and sims | Duel pilot: the first Warden felled 200/200, 170 without dying (85%). Slice pilot plays the whole slice like a person: over 40 games it lit the second Muster Point 40/40 (28 without dying) and beat the boss in 15, with 0 invariant failures | `tools/sim.ts`, `tools/slice.ts`, `src/engine/slicepilot.ts` |

## Gates (run before every commit)
`npm run typecheck`, `npm test` (152 tests, includes spec-id coverage), `npm run validate:data`, `npm run sim -- --games 200` (duel band: felled 60% or more, without dying 85% or less), `npm run slice -- --games 40` (early-fights band: second Muster Point lit 90% or more, 50% or more without dying; no invariant failures), `npm run e2e` (browser tests: game, combat, slice, tools, layout at 5 sizes, touch-only play in portrait and landscape, touch layout at 4 sizes, screenshots), `npm run build`. There is no fuzz script in this repo: the sims check the invariants and JSON round trips as they run.

Last run, 2026-12-25: typecheck clean; 152 unit tests pass; data valid (149 tuning keys); duel sim in band; slice sim in band; all 68 browser tests pass (61 in the full run; 6 more after a test fix and a longer time limit, rerun on their own; the 15 touch tests again after the quick-tap fix, with one new test); build green.

## For the owner to judge (flagged, not hidden)
| What | Why it is flagged | Where to look |
|---|---|---|
| All sound | Made and levelled by measurement only. Nobody has listened. The room-tone loop came out near silent twice and was raised by a fixed gain | `sounds.html` on the live site: a button per file |
| Figures | Picked from four candidates each and checked in the gallery by the build. The blade is very pale, the hound's skull plate is a little large, weapons are carried across the hip when idle | `?gallery`, `?gallery=figure&kind=voss`, `docs/status/m3-*.jpg` |
| Animation | Poses are procedural: each move keys the joints through its wind-up, strike and recovery. They are not authored clips, so they read as stiff. M3's "movesets keyed" is met in that sense only | play, or `?gallery=figure&pose=heavy&weapon=Maul` |
| Balance | Tuned against two pilots, not a person. The boss is hard for the person-like pilot: it beat Voss in 15 of 40 runs and died about 10 times a run, mostly in the Muster Hall and Barricade Hall | `?tune`, `npm run slice` |
| Physical devices | Touch and controller were tested with scripted fingers and a scripted pad in a phone-sized browser, never on a real phone or pad | the live site on your phone |
| The first Warden | Eased so a newcomer usually wins: 235 health, longer rests between strings (ruling SIM-5) | play the holding yard |

## GPU runs on the owner's PC, 2026-12-25 (unattended, one at a time)
| Studio | Jobs | Result |
|---|---|---|
| Flux Studio | Concept images, four per part, 21 parts | all returned |
| Hunyuan Studio | 21 image-to-3D jobs, about 5 minutes each | none failed; one out-of-memory on `torso`, retried after freeing the image studio's memory |
| Audio Studio | 35 effect jobs (56 files), 6 music tracks, 2 more takes of the room tone | all returned |

Another session had one voice job queued in the Audio Studio during the model run; the studios queued it themselves and it was left alone.

## Known limits (left alone on purpose)
- One district cut, one boss. Thermal, Shock and Caustic damage, status build-up, attribute scaling beyond the slice, tempering, NPCs and the other districts are design only (`PLAN.md` section 5).
- Procedural poses, no authored animation clips, no hit reactions beyond a flinch.
- No voice lines.
- Standing rule: every action added later ships with its touch control and touch test (PLAN D11).

## Next
The owner's playtest, on a phone and with a controller. `PLAN.md` section 6 lists what could follow; none of it is started.
