# Plate STATUS

**Rewrite this file at the end of every milestone; do not append.** `ls` every path before claiming it exists.

**As of:** 2026-12-24 | **Milestone:** M1 done (camera, controller, test corridor) | **Live:** https://dragoonant.github.io/plate/

## What works now
| Area | State | Evidence |
|---|---|---|
| Design | First draft of the whole game | `docs/GAME-DESIGN.md` |
| Decisions | D1-D12 recorded, six open questions with defaults | `PLAN.md` |
| Spec | M1 slice: 16 groups of rule ids (ARCH, IN, MOV, STA, LOAD, DOD, LOCK, ZONE, COL, MUS, SAV, CAM, UI, HOOK, INV, SIM) | `docs/spec/10-rules.md` |
| Engine | Pure 60 Hz step, plain-JSON state, own collision: walk, run, sprint, roll, backstep, stamina, load tiers, lock-on, zone lock, Muster Point rest | `src/engine/` |
| Data | 54 tuning keys, one level (`test-corridor`) | `src/data/` |
| Touch (KB rule 31) | yes: floating stick, drag to look, ROLL and LOCK buttons, swipe to pick a zone, tap the rest prompt, pause button; cards move off the thumbs | `src/client/touch.ts`, spec TOUCH-1..6, `docs/status/m1-play-390.jpg`, `m1-play-844.jpg` |
| Client | three.js corridor, stand-in box figures, orbit camera with wall-aware boom, touch, pad and keyboard, duty-card HUD, title, pause, controls, confirm | `src/main.ts`, `src/client/` |
| Save/Continue (rule 22) | yes: saves on a new duty and on every rest; damaged or foreign saves refused with a reason | `src/client/save.ts` |
| Pilot and sim | Person-like pilot walks the course 200/200 | `src/engine/autopilot.ts`, `tools/sim.ts` |
| Test hooks | `window.__plate` (`advance`, `freeze`, `autopilot`, `drive`, `state`, `hud`, `camera`, `place`, `look`) | `src/main.ts` |
| Art | Stand-ins only (boxes, procedural concrete) | `docs/status/m1-*.jpg` |
| Audio | none | |

## Gates (run before every commit)
`npm run typecheck`, `npm test` (57 tests, includes spec-id coverage and the look check), `npm run validate:data`, `npm run sim -- --games 200`, `npm run e2e` (10 game tests, layout at 5 sizes, a touch-only playthrough in portrait and landscape, touch layout at 4 sizes, screenshots), `npm run build`. All green at this commit.

## Open
| Item | Owner of the decision | Default in use |
|---|---|---|
| Presentation concept (Q1) | owner | "Duty-station terminal", built in M1; see `docs/status/m1-title.jpg` |
| Figure style (Q2) | owner | realistic, about 7.5 head-heights; box stand-ins until M3 |

## Known limits (left alone on purpose)
- No combat, damage, enemies or death: M2.
- The figure is boxes with procedural poses, not a rigged model: M3.
- No sound: M6.
- Pad play is tested with a scripted pad and touch with scripted fingers in a phone-sized browser, not yet on a physical controller or phone.
- Standing rule from here on: every action added in a later milestone ships with its touch control and touch test (PLAN D11).

## Next
M2: rules core and one duel (see `PLAN.md` section 4).
