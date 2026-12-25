# Plate PLAN

Working title; the folder name is a codename. Keep this short; rewrite, do not append. Owner decisions carry the owner's words and a date; every open question has a default that is in use.

**Status:** vertical slice built, M0 to M6 done, 2026-12-25. Live at https://dragoonant.github.io/plate/. What exists and what was checked is in `STATUS.md`; the next step is the owner's playtest.

## 1. Decisions
| # | Topic | Decision | Who / when | Source |
|---|---|---|---|---|
| D1 | Genre | A souls-like | owner, 2026-12-24 | "This one will be our souls like." |
| D2 | Concept | "Plate": a decommissioned riot enforcer climbs a sealed megablock; locational armor that cracks and shears off is the hook | owner, 2026-12-24 | picked from four pitches (question batch 0) |
| D3 | Camera | Third-person 3D, over the shoulder, lock-on | owner, 2026-12-24 | picked over isometric and 2D (batch 0) |
| D4 | Folder | Its own folder, scaffolded by Project-Starter (`-Kind 3d`) | owner, 2026-12-24 | "One folder"; "New folder via starter" (batch 1) |
| D5 | Models and animation | Made on the owner's own PC with the local studios and the Blender rig script; no outside asset library | owner, 2026-12-24 | "character models and animation from our own computer" |
| D6 | Character build | Rigid parts per bone: the body segments and every plate are separate Hunyuan parts, each bound to one bone | owner, 2026-12-24 | batch 1 |
| D7 | Hosting | Public GitHub repo with Pages, deployed on every push to `main` | owner, 2026-12-24 | batch 1 |
| D8 | GPU runs | Approved when a milestone needs them: announced first, one job at a time, studios stopped afterwards | owner, 2026-12-24 | batch 1 |
| D9 | Stack | Vite, TypeScript strict, plain three.js, Vitest, Playwright; pure fixed-step engine at 60 Hz | default | KB `recipe.md` section 11; project-vanguard |
| D10 | Save key | `plate-save`; autosave at each Muster Point rest | default | KB rule 22 (real-time games save at checkpoints) |
| D11 | Input | Touch, gamepad, and keyboard with mouse-look, all three in every playable build; every new action ships with its touch control and touch test | owner, 2026-12-24: "No mobile controls = failure. You need to implement them." | `docs/GAME-DESIGN.md` section 16 |
| D12 | Concept art and audio | Flux Studio and Audio Studio on the owner's PC | default, follows D5 | KB `local-ai-studios.md` |

## 2. Open questions (each with a default; never blocks work)
| # | Question | Recommended default (in use) | Asked | Answer |
|---|---|---|---|---|
| Q1 | Presentation concept (rule 21) | "Duty-station terminal" (`docs/presentation-concept.md`) | owner, 2026-12-25 | Approved ("Duty-terminal look") |
| Q2 | Figure style (rule 7) | Realistic adult proportions, about 7.5 head-heights, set in `docs/figures.md` before the first generation run | owner, 2026-12-25 | "Realistic, 7.5 heads" |
| Q3 | Touch controls on phones | Closed: never a question. Built in M1 (spec TOUCH-1..6); see D11 | owner, 2026-12-24 | "No mobile controls = failure." |
| Q4 | Final title | Keep the codename until the slice is playable | not yet | |
| Q5 | Travel between Muster Points from the start | Yes | owner, 2026-12-25 | Approved ("Fast travel from start") |
| Q6 | Zone lock costs attack speed | Small cost *(tune)* | owner, 2026-12-25 | Approved ("Zone lock small cost"); M2 shipped with none, added in M3 |

Standing answers, owner, 2026-12-25 ("Keep going til all of the planned M stages are complete"): GPU studio runs may go **unattended overnight**, one job at a time, each studio stopped when done, PC kept awake, every run logged in `STATUS.md`. If generated models or sound fall short after a few attempts: **best effort, flag it** in `STATUS.md` with a screenshot and keep going through M6. Sound is **local Audio Studio only**; no ElevenLabs, no credits spent.

Questions go through the multiple-choice UI, at most four at a time, recommended option first (rule 12).

## 3. Standing rules adopted
KB `rules.md` rules 1, 2, 3, 6, 8-13, 17-24, 26, 28-30 apply without re-asking. Adapted or skipped:
- Rule 25 (tile picking) and rule 27 (board mouse map) do not apply: this is a controller-driven third-person game.
- Rule 22: a real-time game saves at checkpoints, not after every action.
- Rule 15: skeletal animation is in from the start, on rigid parts (D6), not on fused meshes.
- Owner feedback, 2026-12-18 (Bastion Line): successors must match the genre's mechanical depth, not a simplified skeleton. `docs/GAME-DESIGN.md` carries the full system set.

## 4. Milestones
Spec only the slice each milestone builds (rule 6). Every milestone ends in something playable on the live site, with a screenshot (rule 1).

| # | Milestone | Done when | Status | Date |
|---|---|---|---|---|
| M0 | Scaffold and deploy | `npm run build` green; Pages serves a page| done | 2026-12-24 |
| M1 | Camera, controller and a test corridor | Walk, sprint, roll, lock-on and zone lock on a stand-in figure against a training dummy; pad and keyboard; save and Continue; layout checks| done | 2026-12-24 |
| M2 | Rules core and one duel | Spec with rule ids for stamina, poise, guard, plates and hit resolution; rule-id tests; duel sim; one Warden enemy that fights back; plates crack and shear with stand-in visuals | done | 2026-12-25 |
| M3 | Rigged enforcer | Figure style set; player model from rigid parts; baton, maul and blade movesets keyed; `?gallery` | done (poses are procedural per move phase, not authored clips; see STATUS) | 2026-12-25 |
| M4 | Slice roster and level | Six enemy kinds, a cut of the Night Shift district with two Muster Points, two shortcuts, one hidden area; salvage and field-fit | done (three Muster Points) | 2026-12-25 |
| M5 | Boss, death loop, progression | Voss and the Shield Wall; Tally and plate loss on death; levelling; one upgrade tier; HUD complete | done | 2026-12-25 |
| M6 | Sound, tuning and playtest build | Audio Studio pass judged by ear; person-like pilot wins the early fights; tuning panel | done, except that nobody has judged the sound by ear yet: `sounds.html` is ready for the owner | 2026-12-25 |

## 5. Out of scope for now
Everything in the design doc beyond the slice: other districts, tempering, linings, NPC questlines, Hunters, new game plus, online features. Thermal, Shock and Caustic damage, status build-up and attribute scaling beyond the slice's Vigor, Wind and weapon upgrade are in the design doc and not built.

## 6. After the slice (nothing here is started; each needs the owner's go)
- Owner playtest on a phone and with a controller, then a tuning pass from what they find (`?tune`).
- Owner listens on `sounds.html` and names the sounds to redo.
- Authored animation clips for the three weapon classes, if the procedural poses do not read well enough in play.
- The second district.

## Sources
Owner messages of 2026-12-24 (kickoff session); KB `rules.md`, `recipe.md`, `gotchas.md`, `local-ai-studios.md`, `projects/project-vanguard.md`, `projects/bastion-line.md` (read 2026-12-24).
