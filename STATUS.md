# Plate STATUS

**Rewrite this file at the end of every milestone; do not append.** `ls` every path before claiming it exists.

**As of:** 2026-12-24 | **Milestone:** kickoff (before M0) | **Last commit:** first commit

## What works now
| Area | State | Evidence |
|---|---|---|
| Design | First draft of the whole game | `docs/GAME-DESIGN.md` |
| Decisions | D1-D12 recorded, six open questions with defaults | `PLAN.md` |
| Engine | none | |
| Client | none | |
| Save/Continue (rule 22) | no | |
| Art | none | |
| Audio | none | |

## Gates (run before every commit)
None exist yet. M0 adds `npm run typecheck`, `npm test`, `npm run build`.

## Open
| Item | Owner of the decision | Default in use |
|---|---|---|
| Presentation concept | owner | "Duty-station terminal", `docs/presentation-concept.md` |
| Figure style | owner | realistic, about 7.5 head-heights |

## Known failing (left alone on purpose)
`docs/spec/10-rules.md` is still the empty template; M2 fills it for the slice.

## Next
1. M0: Vite, TypeScript and three.js scaffold, the Pages workflow, a page on the live site.
2. M1: camera, controller and a test corridor (see `PLAN.md` section 4).
