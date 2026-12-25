# Plate STATUS

**Rewrite this file at the end of every milestone; do not append.** `ls` every path before claiming it exists.

**As of:** 2026-12-25 | **Milestone:** M2 done (rules core and one duel) | **Live:** https://dragoonant.github.io/plate/

## What works now
| Area | State | Evidence |
|---|---|---|
| Design | First draft of the whole game | `docs/GAME-DESIGN.md` |
| Decisions | D1-D12 recorded, open questions with defaults | `PLAN.md` |
| Spec | M2 slice: movement, camera and save from M1, plus BODY, PLATE, DT, HIT, EXP, POISE, STANCE, STUN, ATK, SWAP, GUARD, PARRY, CRIT, STIM, DEATH, DUMMY and AI rule ids, with a rulings log | `docs/spec/10-rules.md` |
| Engine | Pure 60 Hz step, plain-JSON state (v2), own collision. One `Fighter` model for the player and enemies: five plated zones (intact, cracked, exposed), blunt, slash and pierce, attack arcs that pick a zone, poise, Stance, guard with Guard Stability, guard break, guard counter, parry, criticals on an open foe or from behind, stims, death and respawn at the last rest | `src/engine/engine.ts`, `combat.ts`, `enemy.ts` |
| Enemies | Drill dummy (re-plates when left alone) and one stood-down Warden: posts, aggro, leash, combo, overhead, lunge, reactive guard, punishes a stim | `src/engine/enemy.ts`, `src/data/enemies.json` |
| Data | 108 tuning keys, 16 moves, 3 weapons (duty baton, proctor's blade, the Warden's baton), 1 shield, 5 plates, 3 kits, one level (corridor, drill hall, holding yard) | `src/data/` |
| Touch (KB rule 31) | yes: stick, drag to look, ROLL, LOCK, and for M2 HIT, HEAVY (hold to charge), GUARD (hold), PARRY, STIM (shows the count), SWAP; zone swipe, rest tag, pause | `src/client/touch.ts`, spec TOUCH-1..7, `docs/status/m2-play-390.jpg`, `m2-play-844.jpg` |
| Client | Stand-in box figures with a plate per zone that marks when cracked and is gone when sheared, a sheared plate lying on the floor, weapon and shield in hand, poses for every act; duty-card HUD with plate pips, weapon, stims, target health and Stance, OPEN, and a WARDEN DOWN stamp | `src/main.ts`, `src/client/` |
| Save/Continue (rule 22) | yes: saves on a new duty and on every rest; version 2; M1 saves are refused with a reason | `src/client/save.ts` |
| Pilot and sim | Person-like pilot walks the course, then fights the Warden: felled 200/200, 134 without dying, 0 invariant failures | `src/engine/autopilot.ts`, `tools/sim.ts` |
| Test hooks | `window.__plate` (`advance`, `freeze`, `autopilot`, `pilotAt`, `drive`, `state`, `hud`, `figures`, `camera`, `place`, `look`) | `src/main.ts` |
| Art | Stand-ins only (boxes, procedural concrete) | `docs/status/m2-*.jpg` |
| Audio | none | |

## Gates (run before every commit)
`npm run typecheck`, `npm test` (101 tests, includes spec-id coverage and the look check), `npm run validate:data`, `npm run sim -- --games 200` (duel band: felled 60% or more, without dying 85% or less), `npm run e2e` (game, combat, layout at 5 sizes, touch-only course and touch-only fight in portrait and landscape, touch layout at 4 sizes, screenshots), `npm run build`

## Open
| Item | Owner of the decision | Default in use |
|---|---|---|
| Presentation concept (Q1) | owner | "Duty-station terminal"; see `docs/status/m2-title.jpg` |
| Figure style (Q2) | owner | realistic, about 7.5 head-heights; box stand-ins until M3 |
| Zone lock cost (Q6) | owner | none yet: picking a zone is free in M2 |

## Known limits (left alone on purpose)
- Balance is provisional: one enemy, numbers tuned only against the pilot.
- Thermal, Shock and Caustic damage, status build-up, attributes, scaling, salvage of dropped plates and the Tally are not in yet (M4, M5). A sheared plate lies where it fell and cannot be picked up.
- Death costs nothing yet beyond the walk back; the Warden heals and re-plates when you rest or respawn.
- Figures are boxes with procedural poses: M3.
- No sound: M6.
- Pad and touch are tested with a scripted pad and scripted fingers in a phone-sized browser, not on a physical controller or phone.
- Standing rule: every action added in a later milestone ships with its touch control and touch test (PLAN D11).

## Next
M3: rigged enforcer (see `PLAN.md` section 4). It needs the figure style (Q2) settled and GPU time on the owner's PC.
