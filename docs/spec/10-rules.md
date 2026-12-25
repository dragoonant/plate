# 10 - Rules Spec (Plate, M1 slice)

**The spec is the product**: the engine implements exactly this, tests are named by these ids, and every ambiguity found while building is logged in the last section as `RULING: <id> | <what we did> | <why>` with a status word. Where this spec and the design doc disagree, this spec wins. Every number in `code` is a key in `src/data/tuning.json` (default in brackets); the engine reads numbers only from data. First guesses are marked *(tune)*.

This slice covers the controller only: moving, sprinting, dodging, locking on, picking a zone, resting and saving. Health, plates, weapons and enemies that fight back arrive in M2 with their own sections.

Source documents: `docs/GAME-DESIGN.md` sections 5, 6.1, 6.6, 7.2, 7.5, 10 and 16.

Conventions: metres, seconds, radians. The ground is the x-z plane. A yaw of 0 faces +z; the forward of yaw `a` is `(sin a, cos a)` and its right is `(-cos a, sin a)`.

---

## 0. Engine contract (ARCH)
- **ARCH-1** `createGame(setup) -> State`. `setup = { levelId, seed, load?, tuning? }`. `load` is worn weight over capacity (default `load.default` [0.5]); `tuning` overrides defaults per group.
- **ARCH-2** `step(state, input) -> { state, events }` advances exactly one tick; there are `sim.hz` [60] ticks in a second. Pure: it never mutates its input and never throws, whatever the input holds. `stepInPlace` is the same rule set mutating a state the caller owns.
- **ARCH-3** State is plain JSON: no classes, Maps, Sets, functions or `undefined`. `JSON.parse(JSON.stringify(s))` is deep-equal to `s`, and stepping the copy gives the same result as stepping the original.
- **ARCH-4** Randomness comes only from the sfc32 state in `state.rng`. Same setup and same inputs give the same states.
- **ARCH-5** Every change a client must show or hear is an event returned by the step that caused it (`roll`, `backstep`, `dodgeRefused`, `winded`, `lock`, `lockNone`, `unlock`, `zone`, `rest`, `rested`).
- **ARCH-6** The engine holds no rules numbers: every one is read from the resolved tuning.
- **ARCH-7** `query.hud(state)` gives every number and label the HUD shows; `query.lockPoint(state)` gives the reticle's world position. Clients do no rules maths.

## 1. Input (IN)
- **IN-1** One input record per tick: `moveX`, `moveY` (stick, each -1..1), `camYaw`, held buttons `dodge`, `lock`, `interact`, the zone flick `zoneX`, `zoneY` (each -1, 0 or 1) and the zone step `zoneStep` (-1, 0 or 1). Missing or non-finite fields read as 0 or false; a stick longer than 1 is scaled to 1; a stick shorter than `move.deadzone` [0.12] is 0.
- **IN-2** The engine finds presses and releases itself by comparing with the previous tick's held values, which live in the state. A flick or a step counts once, on the tick it leaves 0.
- **IN-3** A dodge asked for while another move is running is kept for `dodge.bufferSec` [0.3] and starts on the first free tick inside that time, using the stick as it is then.

## 2. Movement (MOV)
- **MOV-1** Movement is camera-relative: stick up moves along the camera's forward, stick right along its right.
- **MOV-2** Target speed by stick length: under `move.walkStick` [0.55] it is `move.walkSpeed` [1.6]; otherwise `move.runSpeed` [4.2]. A zero stick targets 0.
- **MOV-3** Velocity moves toward its target by at most `move.accel` [30] m/s per second when speeding up or turning and `move.decel` [36] when the stick is zero.
- **MOV-4** Unlocked, the body turns toward the stick direction at `move.turnRate` [12] rad/s; with a zero stick it keeps its facing.
- **MOV-5** Sprint: while `dodge` has been held `sprint.holdSec` [0.25] or longer, the stick is not zero, stamina is above 0 and the load allows it, target speed is `move.sprintSpeed` [6.4] and the body faces the stick direction even when locked.
- **MOV-6** Locked and not sprinting, the body turns toward the target at `move.turnRate` and moves at `move.lockSpeed` [3.6] (`move.walkSpeed` under the walk threshold) in any stick direction: it strafes.

## 3. Stamina (STA)
- **STA-1** Stamina starts at `stamina.max` [100] and never rises above it.
- **STA-2** After any spend, recovery waits `stamina.regenDelaySec` [0.8], then adds `stamina.regenPerSec` [45] per second times the load tier's scale (LOAD-1).
- **STA-3** An action may start whenever stamina is above 0 and may take it below 0. At 0 or below no stamina action can start (DOD-6).
- **STA-4** Sprinting spends `stamina.sprintPerSec` [11] per second. When it reaches 0 the sprint ends, a `winded` event is emitted, and sprint cannot start again until `dodge` is released.

## 4. Equip load (LOAD)
- **LOAD-1** Tier from `setup.load`: light under `load.lightBelow` [0.3], standard under `load.heavyFrom` [0.7], heavy up to `load.overFrom` [1.0], over above it. Rolls use `load.rollDist` [4.6, 4.0, 3.0] m, `load.rollSec` [0.6, 0.7, 0.95] s and `load.rollIframeSec` [0.3, 0.22, 0.18] s by tier; recovery uses `load.regenScale` [1.1, 1.0, 0.8, 0.5].
- **LOAD-2** Over the limit there is no roll, no backstep and no sprint.

## 5. Dodging (DOD)
- **DOD-1** Releasing `dodge` before `sprint.holdSec` is a dodge request; holding it longer is a sprint and releasing then does nothing.
- **DOD-2** A dodge with the stick not zero is a roll: it costs `dodge.rollCost` [18], travels the tier's distance in the tier's time along the stick direction at the moment it starts, fastest at the start and slowing to 0, and leaves the body facing that direction.
- **DOD-3** The body cannot be hit from `dodge.iframeStartSec` [0.03] after a roll starts for the tier's invulnerable time; the state's `invuln` flag is true for exactly those ticks.
- **DOD-4** A dodge with a zero stick is a backstep: it costs `dodge.backstepCost` [10], travels `dodge.backstepDist` [2.2] m straight back from the facing in `dodge.backstepSec` [0.45] s, keeps the facing, and is invulnerable for `dodge.backstepIframeSec` [0.13] s from the same start offset.
- **DOD-5** Rolls and backsteps commit: the stick does not steer them and no other action starts until they end.
- **DOD-6** A dodge request that cannot start (stamina at 0 or below, or over the load limit) emits `dodgeRefused` with the reason and is dropped.

## 6. Lock-on (LOCK)
- **LOCK-1** Pressing `lock` with no lock picks, among targets within `lock.range` [15] m, inside `lock.coneDeg` [55] degrees of the camera's forward and in sight, the one with the lowest score: its angle in degrees plus its distance times `lock.distWeight` [2]. A `lock` event names it.
- **LOCK-2** With no such target a `lockNone` event is emitted and nothing else changes (the client recentres the camera, CAM-4).
- **LOCK-3** Pressing `lock` while locked releases it (`unlock`, reason `manual`).
- **LOCK-4** The lock breaks when the target is farther than `lock.breakRange` [20] m (`unlock`, reason `range`).
- **LOCK-5** Sight is a straight line on the ground plane that no solid as tall as `lock.eyeHeight` [1.5] m crosses. The lock breaks after `lock.losGraceSec` [1.0] s without sight (`unlock`, reason `sight`); regaining sight sooner resets the count.
- **LOCK-6** A lock is on a target that exists; resting ends it (`unlock`, reason `rest`).

## 7. Zone lock (ZONE)
- **ZONE-1** A new lock has no zone: the reticle sits at centre mass and attacks keep their natural arcs. Humanoid zones are Head, Torso, Lead Arm, Off Arm and Legs.
- **ZONE-2** A zone step moves through the ring none, Head, Torso, Lead Arm, Off Arm, Legs, none: +1 forward, -1 back.
- **ZONE-3** A flick moves the reticle on a cross with Torso at the centre, Head above, Legs below and an arm on each side. From no zone, a flick picks the outer zone in that direction. From an outer zone, a flick back toward the centre picks Torso, the same direction again clears the zone, and a sideways flick goes to that outer zone. From Torso a flick picks the outer zone in that direction. When both axes are flicked at once the vertical one wins.
- **ZONE-4** Left and right are as the camera sees the target: the arm on the camera's right is the one whose shoulder lies to the right of the target's centre from the camera. The lead arm is the target's own right arm.
- **ZONE-5** Losing or releasing the lock clears the zone. Every change emits a `zone` event.
- **ZONE-6** `query.lockPoint` returns the selected zone's point on the target (centre mass with no zone), from the target kind's measurements (`dummy.headY` [1.62], `dummy.torsoY` [1.2], `dummy.armY` [1.25], `dummy.armX` [0.42], `dummy.legsY` [0.5]).

## 8. Collision (COL)
- **COL-1** The player is a circle of `player.radius` [0.4] m. Level solids are axis-aligned boxes; after every move the circle is pushed out of any solid it overlaps, so it slides along walls.
- **COL-2** Targets are circles (`dummy.radius` [0.45]) the player cannot enter.
- **COL-3** No move in one tick is longer than the thinnest wall plus the player's radius, so nothing passes through a wall; `validate:data` checks this against the level and the fastest speed in tuning.

## 9. Muster Points (MUS)
- **MUS-1** Within `muster.radius` [1.8] m of a Muster Point, free to act, `query.hud` carries a rest prompt naming it.
- **MUS-2** Pressing `interact` there starts a rest: health is refilled to `player.hpMax` [100] and stamina to its max, the point is marked lit, the respawn point is set to it, and a `rest` event is emitted.
- **MUS-3** A rest lasts `muster.restSec` [1.6] s. During it the body does not move or act, and it ends with a `rested` event.
- **MUS-4** Pressing `interact` anywhere else, or while rolling, backstepping or resting, does nothing.

## 10. Save (SAV)
- **SAV-1** Envelope `{ game: 'plate', version, savedAt, summary, snapshot }` under the storage key `plate-save`; the snapshot is the state itself.
- **SAV-2** The game saves when a new game starts and on every `rested` event, never in between.
- **SAV-3** Continue reopens the snapshot exactly and the title names the place, the Muster Point and the time saved.
- **SAV-4** Damaged, foreign, other-version or incomplete saves are refused with a reason and an offer to discard; a browser that refuses storage is reported on the title.

## 11. Camera (CAM, client)
- **CAM-1** Free orbit round the player; pitch stays between `camera.pitchMin` [-0.6] and `camera.pitchMax` [0.5]; the boom is `camera.distance` [3.4] m from a pivot `camera.pivotHeight` [1.5] m up, offset `camera.shoulder` [0.5] m to the right.
- **CAM-2** The boom shortens so the camera never sits inside or behind a solid, down to `camera.minDistance` [0.5] m, and shorter still only when a wall is nearer than that; closer than `camera.hideBelow` [0.9] m the player's figure is not drawn.
- **CAM-3** While locked the camera turns by itself to keep the player and the target in view, and the right stick or mouse does not turn it.
- **CAM-4** On `lockNone` the camera swings behind the player's facing.

## 12. Interface (UI, HOOK)
- **UI-1** Screens: title, play, pause. Pause holds the simulation; quitting to the title asks first and returns to the last save.
- **UI-2** The HUD shows health, stamina, the load tier, the place, the rest prompt, and for a locked target its name, distance and a five-zone figure with the chosen zone marked. No text ever reads `undefined`, `NaN` or `null`.
- **UI-3** Every screen and panel fits the window with nothing cut off, overlapping or scrolling sideways, at 1920x1080, 1280x720, 1024x768, 844x390 and 390x844.
- **UI-4** A long press or a triple click never selects interface text.
- **UI-5** The stylesheet uses none of the sibling games' typefaces or palette colours.
- **UI-6** Control hints follow the device used last: pad, keyboard and mouse, or touch (where the controls themselves are on the screen and labelled).
- **HOOK-1** `window.__plate` gives tests `advance(seconds)` (steps the simulation and draws once), `freeze`, `autopilot`, `drive`, `state`, `hud`, `screen` and `camera`.

## 12a. Touch (TOUCH, client)
Every action in the build works on a phone by touch alone, in the same build that adds the action (owner, 2026-12-24: "No mobile controls = failure").
- **TOUCH-1** Touch controls show whenever touch is the device used last; a phone or tablet starts on them. No screen sends the player for a controller or a keyboard. The made-up mouse events a browser sends after a touch do not switch the device.
- **TOUCH-2** A finger landing on the left half of the view plants an analogue stick there: tilt is the distance from where it landed, full at 56 CSS px, and feeds `moveX` and `moveY`. Lifting the finger centres it.
- **TOUCH-3** A finger dragging on the right half turns the camera (CAM-1). Locked on, the same drag is a zone flick instead (ZONE-3): one flick per swipe of 28 CSS px or more, and the camera stays on the target.
- **TOUCH-4** On-screen buttons: ROLL is the dodge button (tap to roll or backstep, hold to sprint: DOD-1, MOV-4); LOCK is the lock button; the rest prompt is tapped to rest; a pause button opens the pause screen; every menu button is tapped.
- **TOUCH-5** Fingers are independent: the stick, the camera drag and a button work at the same time.
- **TOUCH-6** Every touch control is at least 48 CSS px, inside the window, on top at its own centre and overlapping no HUD card, in portrait and landscape. With touch on, the health card and the target card move to the top, away from the thumbs, and the hint card is hidden.

## 13. Invariants (INV) - checked by `sim` after every step
- **INV-1** Every number in the state is finite; `tick` rises by 1 per step.
- **INV-2** Health stays in 0..max; stamina stays between minus the dearest single cost and its max.
- **INV-3** The player stays inside the level's bounds, outside every solid and outside every target, within 1 mm.
- **INV-4** A lock names a target that exists; a zone exists only with a lock.

## 14. Pilots (SIM)
- **SIM-1** The course pilot plays like a person: it waits a reaction time before each button, steers with a wobble and overshoots waypoints. It rests at the Muster Point, sprints the corridor, locks the dummy, walks the zones, strafes, rolls and backsteps.
- **SIM-2** `npm run sim` gate: every seed finishes the course inside `sim.courseSec` [90] s with no invariant failure.

## 15. Rulings log
`RULING: <rule id> | <what we did> | <why>` and a status word (`open`, `provisional`, `owner-confirmed`). One per line, newest last.

- RULING: MOV-2 | Keyboard has no walk key in M1; it always runs | Bindings are remappable later (design section 16); the stick already walks | provisional
- RULING: DOD-1 | Roll fires on release, not on press | It is the only way one button can be both sprint and dodge; `sprint.holdSec` keeps the delay short | provisional
- RULING: LOAD-1 | Load is a setup number in M1, not computed from worn plates | Plates arrive in M2; the tiers and their rolls are already real | provisional
- RULING: ZONE-3 | Zone flick is a cross with Torso at the centre and a flick off the edge clears it | The design only says "flick to move the reticle"; a cross matches where the zones are on a body and reaches every zone in two flicks | provisional
- RULING: ZONE-4 | The lead arm is always the target's right arm | Left-handed enemies are not in the slice | provisional
- RULING: LOCK-1 | One target cannot be switched in M1 | The corridor has one dummy; switching between targets is specified with the first enemies in M2 | provisional
- RULING: SAV-2 | A new game saves at once | KB rule 22 wants Continue from the first playable minute, before the first rest | provisional
- RULING: TOUCH-3 | Zones are picked by a swipe, not by tapping the cells of the target card | The cells are smaller than 48 px and sit at the top of the screen, away from the thumbs; a swipe mirrors the right-stick flick | provisional
- RULING: IN-1 | Jump, guard, attacks and items are not inputs yet | M1 is movement, lock and rest only (PLAN M1) | provisional
- RULING: Q6 | Zone lock's attack-speed cost is not modelled | There are no attacks until M2 | open

## Sources
`docs/GAME-DESIGN.md` (2026-12-24); `PLAN.md` D3, D9-D11; KB `recipe.md` section 11, `rules.md` rules 2, 22, 24, 30.
