# M3 to M6 report

Built in one unattended overnight session on 2026-12-25 for the owner (evilgouki). `STATUS.md` is the current state; this file records what each milestone added and what was checked.

| Milestone | What was added | Screenshots |
|---|---|---|
| M3 Rigged enforcer | Figure style set (`docs/figures.md`). 15 player parts made with the local Flux and Hunyuan studios, each a rigid mesh on one joint; plates crack and come off as their own meshes. Maul added as a third weapon class. `?gallery` wall chart and posed figure. Zone lock now costs wind-up time | `m3-parts.jpg`, `m3-figure-front.jpg`, `m3-figure-back.jpg`, `m3-figure-maul.jpg`, `m3-figure-plates-lost.jpg` |
| M4 Slice roster and level | The Night Shift cut: ten areas, three Muster Points, two shortcuts, a hidden store. Scavenger, Line Warden, Catch-pole Warden, Breacher, hound and Marksman, with six more model parts. Salvage, field-fit, weld canisters, the Muster Point sheet, travel | `m4-stack-row.jpg`, `m4-hound.jpg`, `m4-hidden-store.jpg`, `m4-shutter-prompt.jpg`, `m4-shutter-open.jpg`, `m4-catch-pole.jpg`, `m4-gallery-marksman.jpg`, `m4-breacher.jpg` |
| M5 Boss, death loop, progression | Voss and the Shield Wall. Tally and the locker tag, lost plates and Wrecked plates, levels, one plate tier and a weapon upgrade, reforge. HUD complete, on a phone too | `m5-boss-wall.jpg`, `m5-boss-voss.jpg`, `m5-muster-level.jpg`, `m5-muster-plates.jpg`, `m5-muster-bench.jpg`, `m5-phone-390.jpg`, `m5-phone-844.jpg`, `m5-phone-boss-390.jpg`, `m5-phone-boss-844.jpg` |
| M6 Sound, tuning, playtest build | 35 effects and 6 music tracks from the local Audio Studio, levelled by measurement; `sounds.html`; the `?tune` panel; the first Warden eased until the person-like pilot wins the early fights | `m6-sounds-page.jpg`, `m6-tuning-panel.jpg` |

## Checked
- Typecheck, 152 unit tests named by rule id, data validation, build.
- Duel sim, 200 games: Warden felled 200, 170 without dying, 0 invariant failures.
- Slice sim, 40 games: second Muster Point lit 40 (28 without dying); boss beaten 15; 0 invariant failures.
- 68 browser tests: every screen at five sizes, touch layout at four, touch-only play in portrait and landscape, the tools pages, sound starting on the first tap.

## Not checked
- No person has played M3 to M6, on any device.
- No person has listened to any sound.
- The figures were judged by the build only.

## Bugs the checks found and fixed
- A sheared plate could land on the far side of a wall, out of reach; the slice pilot stalled on it. Drops now stop at walls and at the shut boss gate.
- Eleven layout faults at small or touch sizes (boss bar, prompts over buttons, the target card over the canister buttons, the title's save line).
- The blade model was held by its tip.
- An enemy's drawn kit could differ from its real one in the gallery.
- A touch tap that began and ended between two frames was lost. Found on the live site with real taps after the first deploy; fixed and deployed again the same night.
