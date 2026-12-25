# Plate (working title)

An original third-person 3D souls-like for the browser, by **evilgouki**. A stood-down riot enforcer climbs a sealed megablock; the hook is locational armor: five plates that crack, shear off and can be salvaged.

**Play:** https://dragoonant.github.io/plate/

Plays on a phone by touch, with a controller, or with keyboard and mouse. The vertical slice is one cut of the Night Shift district: a drill corridor and hall, a holding yard, Stack Row and its side rooms, a gallery with a marksman, two Muster Points, two shortcuts, one hidden store, six kinds of enemy and a boss, Sergeant-at-Arms Voss behind his shield wall. Plates crack and shear off both of you; blunt breaks plate, a blade cuts what is bare. A sheared plate can be picked up and field-fitted, or bolted back on at a Muster Point. Dying drops your Tally where you fell and leaves your lost plates in the world for one more life; spend Tally at a Muster Point on levels, plate and weapon upgrades.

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
| Use the canister (stim or weld) | STIM / WELD | X | R |
| Other canister | Small WELD / STIM button | D-pad left | T |
| Swap weapon | SWAP | D-pad right | X |
| Lock on, let go | LOCK | R3 | Q or middle mouse |
| Next target, when locked | NEXT | Y | Z |
| Zone, when locked | Swipe on the right | Flick right stick, D-pad up/down | Arrows, wheel or Tab |
| Rest, open a door, take, fit a plate | Tap the tag that appears | A | E |
| Muster Point sheet | Tap | D-pad or stick, A, B | Arrows, Enter, Esc |
| Pause | II button | Menu | Esc or P |

## Tools in the build
- `sounds.html`: every sound and music track with a button for each file, to judge them by ear.
- `?tune`: a panel that changes any number in `tuning.json` while you play. COPY gives the changed numbers as JSON.
- `?gallery` and `?gallery=figure`: every generated model part, and the dressed figure (`&kind=`, `&weapon=`, `&pose=`, `&bare=`, `&cracked=`, `&yaw=`).

## Develop
`npm install`, then `npm run dev`. Gates: `npm run typecheck`, `npm test`, `npm run validate:data`, `npm run sim -- --games 200`, `npm run slice`, `npm run e2e`, `npm run build`.

Models and sound are made on the owner's PC with local studios: `docs/figures.md` for model parts (`tools/models/`), `tools/audio/` for sound (`npm run audio:gen`, `npm run audio:measure`).

Start with `CLAUDE.md`, `PLAN.md` and `STATUS.md`. The rules are in `docs/spec/10-rules.md`; every number is in `src/data/tuning.json`.
