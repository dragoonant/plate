# Plate (working title)

An original third-person 3D souls-like for the browser, by **evilgouki**. A stood-down riot enforcer climbs a sealed megablock; the hook is locational armor: five plates that crack, shear off and can be salvaged.

**Play:** https://dragoonant.github.io/plate/

Plays on a phone by touch, with a controller, or with keyboard and mouse. Milestone 2 is a drill corridor, a drill hall with a dummy to break plates on, and a holding yard with one Warden who fights back. Plates crack and shear off both of you; blunt breaks plate, an edge cuts what is under it. Figures are stand-in boxes and there is no sound yet.

| | Touch | Controller | Keyboard and mouse |
|---|---|---|---|
| Move | Left thumb, drag | Left stick | W A S D |
| Camera | Right thumb, drag | Right stick | Mouse (click the view), or arrows |
| Roll, backstep | Tap ROLL | B tap | Space tap |
| Sprint | Hold ROLL | B hold | Space hold |
| Light attack | HIT | RB | Left mouse or J |
| Heavy attack (hold to charge) | HEAVY | RT | F or K |
| Guard (hold) | GUARD | LB | Right mouse or L |
| Parry | PARRY | LT | C or I |
| Stim | STIM | X | R |
| Swap weapon | SWAP | D-pad right | X |
| Lock on, let go | LOCK | R3 | Q or middle mouse |
| Zone, when locked | Swipe on the right | Flick right stick, D-pad up/down | Arrows, wheel or Tab |
| Rest at a station | Tap the REST tag | A | E |
| Pause | II button | Menu | Esc or P |

## Develop
`npm install`, then `npm run dev`. Gates: `npm run typecheck`, `npm test`, `npm run validate:data`, `npm run sim -- --games 200`, `npm run e2e`, `npm run build`.

Start with `CLAUDE.md`, `PLAN.md` and `STATUS.md`. The rules are in `docs/spec/10-rules.md`; every number is in `src/data/tuning.json`.
