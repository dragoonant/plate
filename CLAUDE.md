# plate: agent orientation

An original third-person 3D souls-like by **evilgouki** (never the owner's real name, email or home path; use `%USERPROFILE%`). Working title "Plate". Knowledge base: `C:/Claude Code Projects/3d-game-generation` (upstream: `C:/Claude Code Projects/tabletop-kb`). Read its `rules.md` first, `recipe.md` section 11 (real-time variant) for the build order, `gotchas.md` for the area you touch, and `projects/project-vanguard.md`, the closest sibling.

- **Orientation docs:** `PLAN.md` (decisions D#, open questions with defaults, milestones), `STATUS.md` (rewrite, never append), `docs/GAME-DESIGN.md` (the whole design), `docs/spec/10-rules.md` (rule ids; **the spec is the product**, and it wins over the design doc), `docs/presentation-concept.md` (rule 21).
- **Engine contract (frozen once tests exist):** pure `step(state, input)` at a fixed 60 Hz; never throws; seeded RNG in the state; plain-JSON state (no classes, Maps, Sets, functions, `undefined`); every number the HUD shows comes from the engine; every rules number is a key in `src/data/tuning.json`. No DOM or three.js in `src/engine/`. The engine does its own collision, so the headless sim and the browser agree.
- **Client:** plain three.js, one canvas, DOM for HUD and menus. Test hooks from the first playable: `advance(seconds)`, `freeze`, an autopilot.
- **Every ambiguity** becomes `RULING: <id> | <what we did> | <why>` in the spec; never block on it.
- **Balance changes** need a `sim` result, gated on a person-like pilot (late reactions, imperfect dodges), never only a perfect one (rule 30; project-vanguard OBJ-14).
- **Depth:** do not simplify the genre's systems (owner, 2026-12-18). Build the slice at full depth instead of the whole game thinly.
- **Standing rules applied without re-asking:** see `PLAN.md` section 3. In particular: save and Continue from the first playable, at Muster Points (22); `base.css` and listeners (24); preload models before showing them (26); no native tooltips (8); multi-window layout checks for every screen.
- **Questions** go through the multiple-choice UI, at most four at a time, recommended option first; write the default into `PLAN.md` and keep building (12, 20).
- **Image prompts** describe figures in measurements and materials only; the banned word list is KB rule 23 and is not copied into this repo.
- **Characters** are rigid parts bound one bone each (D6); animation is keyed in the Blender rig script. Layered poses restart from the clip pose each frame.
- **Studios:** GPU runs are approved (D8): announce them, one GPU job at a time, never kill node by image name, stop the studios when done (10, 17).
- **Windows:** forward slashes in paths; check `git status` for stray folders.
- **Before every commit:** grep the staged diff, binaries included, for the real name and the home path (it must print nothing); commits end with the attribution lines the session provides.
- **Update the KB entry** `projects/plate.md` at the end of every milestone (rule 19).
- Gates: `npm run typecheck`, `npm test`, `npm run validate:data`, `npm run sim`, `npm run e2e`, `npm run build`.

## Knowledge bases (attached by Project-Starter)
Primary KB for this project: `C:/Claude Code Projects/3d-game-generation`. All three are in this repo's `.claude/settings.json` so every session can read them:
- `C:/Claude Code Projects/arcade-kb`: original 2D arcade and action games, phone first.
- `C:/Claude Code Projects/tabletop-kb`: tabletop game ports; upstream for shared lessons, rules 1-35, studio APIs.
- `C:/Claude Code Projects/3d-game-generation`: original 3D video games.
