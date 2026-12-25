# Plate (working title)

An original third-person 3D souls-like for the browser, by **evilgouki**. A stood-down riot enforcer climbs a sealed megablock; the hook is locational armor: five plates that crack, shear off and can be salvaged.

**Play:** https://dragoonant.github.io/plate/

Plays on a phone by touch, with a controller, or with keyboard and mouse. Milestone 1 is a drill corridor: walk, sprint, roll, backstep, lock on to a drill dummy, pick a zone, rest at a duty station, save and Continue. There is no combat yet.

| | Touch | Controller | Keyboard and mouse |
|---|---|---|---|
| Move | Left thumb, drag | Left stick | W A S D |
| Camera | Right thumb, drag | Right stick | Mouse (click the view), or arrows |
| Roll, backstep | Tap ROLL | B tap | Space tap |
| Sprint | Hold ROLL | B hold | Space hold |
| Lock on, let go | LOCK | R3 | Q or middle mouse |
| Zone, when locked | Swipe on the right | Flick right stick, D-pad up/down | Arrows, wheel or Tab |
| Rest at a station | Tap the REST tag | X | E |
| Pause | II button | Menu | Esc or P |

## Develop
`npm install`, then `npm run dev`. Gates: `npm run typecheck`, `npm test`, `npm run validate:data`, `npm run sim -- --games 200`, `npm run e2e`, `npm run build`.

Start with `CLAUDE.md`, `PLAN.md` and `STATUS.md`. The rules are in `docs/spec/10-rules.md`; every number is in `src/data/tuning.json`.
