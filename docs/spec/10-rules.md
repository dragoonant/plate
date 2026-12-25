# 10 - Rules Spec (Plate, M2 slice)

**The spec is the product**: the engine implements exactly this, tests are named by these ids, and every ambiguity found while building is logged in the last section as `RULING: <id> | <what we did> | <why>` with a status word. Where this spec and the design doc disagree, this spec wins. Every number in `code` is a key in `src/data/tuning.json` (default in brackets); the engine reads numbers only from data. First guesses are marked *(tune)*.

Sections 0 to 14 are the controller (M1): moving, sprinting, dodging, locking on, picking a zone, resting and saving. Sections 16 to 29 are the combat core (M2): plates, damage types, hit resolution, poise, stance, attacks, guard, parry, criticals, stims, death and one enemy Warden. Items (weapons, shields, plates, moves) are data in `src/data/gear.json`; enemy kinds are data in `src/data/enemies.json`; the numbers this spec quotes from those files are their values on the day it was written.

Source documents: `docs/GAME-DESIGN.md` sections 4 to 8, 10 and 16.

Conventions: metres, seconds, radians. The ground is the x-z plane. A yaw of 0 faces +z; the forward of yaw `a` is `(sin a, cos a)` and its right is `(-cos a, sin a)`.

---

## 0. Engine contract (ARCH)
- **ARCH-1** `createGame(setup) -> State`. `setup = { levelId, seed, load?, tuning? }`. `load`, when given, fixes worn weight over capacity instead of LOAD-3 (tests and the sim use it); `tuning` overrides defaults per group.
- **ARCH-2** `step(state, input) -> { state, events }` advances exactly one tick; there are `sim.hz` [60] ticks in a second. Pure: it never mutates its input and never throws, whatever the input holds. `stepInPlace` is the same rule set mutating a state the caller owns.
- **ARCH-3** State is plain JSON: no classes, Maps, Sets, functions or `undefined`. `JSON.parse(JSON.stringify(s))` is deep-equal to `s`, and stepping the copy gives the same result as stepping the original.
- **ARCH-4** Randomness comes only from the sfc32 state in `state.rng`. Same setup and same inputs give the same states.
- **ARCH-5** Every change a client must show or hear is an event returned by the step that caused it (`roll`, `backstep`, `dodgeRefused`, `winded`, `lock`, `lockNone`, `unlock`, `zone`, `rest`, `rested`, and from M2 `swing`, `refused`, `hit`, `dodged`, `crack`, `shear`, `parry`, `parryMiss`, `guardBreak`, `stun`, `swap`, `stim`, `aggro`, `death`, `respawn`, `felled`, `dummyReset`).
- **ARCH-6** The engine holds no rules numbers: every one is read from the resolved tuning.
- **ARCH-7** `query.hud(state)` gives every number and label the HUD shows; `query.lockPoint(state)` gives the reticle's world position. Clients do no rules maths.

## 1. Input (IN)
- **IN-1** One input record per tick: `moveX`, `moveY` (stick, each -1..1), `camYaw`, held buttons `dodge`, `lock`, `interact`, `light`, `heavy`, `guard`, `parry`, `item`, `swap`, the zone flick `zoneX`, `zoneY` (each -1, 0 or 1) and the zone step `zoneStep` (-1, 0 or 1). Missing or non-finite fields read as 0 or false; a stick longer than 1 is scaled to 1; a stick shorter than `move.deadzone` [0.12] is 0.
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
- **LOAD-1** Tier from the equip load (LOAD-3): light under `load.lightBelow` [0.3], standard under `load.heavyFrom` [0.7], heavy up to `load.overFrom` [1.0], over above it. Rolls use `load.rollDist` [4.6, 4.0, 3.0] m, `load.rollSec` [0.6, 0.7, 0.95] s and `load.rollIframeSec` [0.3, 0.22, 0.18] s by tier; recovery uses `load.regenScale` [1.1, 1.0, 0.8, 0.5].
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
- **COL-2** Targets are circles (`dummy.radius` [0.45]) the player cannot enter, and enemies are stopped by solids, the player and each other the same way. Solids win: a body squeezed between a wall and another body may overlap that body until it moves clear. The dead block nobody.
- **COL-3** No move in one tick is longer than the thinnest wall plus the player's radius, so nothing passes through a wall; `validate:data` checks this against the level and the fastest speed in tuning.

## 9. Muster Points (MUS)
- **MUS-1** Within `muster.radius` [1.8] m of a Muster Point, free to act, `query.hud` carries a rest prompt naming it.
- **MUS-2** Pressing `interact` there starts a rest: health is refilled to `player.hpMax` [100] and stamina to its max, stims are refilled, lost and damaged plates are put back, every enemy returns to its post alive and whole, dropped plates are cleared, the point is marked lit, the respawn point is set to it, and a `rest` event is emitted.
- **MUS-3** A rest lasts `muster.restSec` [1.6] s. During it the body does not move or act, and it ends with a `rested` event.
- **MUS-4** Pressing `interact` anywhere else, or while rolling, backstepping or resting, does nothing.

## 10. Save (SAV)
- **SAV-1** Envelope `{ game: 'plate', version, savedAt, summary, snapshot }` under the storage key `plate-save`; the snapshot is the state itself.
- **SAV-2** The game saves when a new game starts and on every `rested` event, never in between.
- **SAV-3** Continue reopens the snapshot exactly and the title names the Muster Point last rested at (the place, before a first rest) and the time saved.
- **SAV-4** Damaged, foreign, other-version or incomplete saves are refused with a reason and an offer to discard; a browser that refuses storage is reported on the title.

## 11. Camera (CAM, client)
- **CAM-1** Free orbit round the player; pitch stays between `camera.pitchMin` [-0.6] and `camera.pitchMax` [0.5]; the boom is `camera.distance` [3.4] m from a pivot `camera.pivotHeight` [1.5] m up, offset `camera.shoulder` [0.5] m to the right.
- **CAM-2** The boom shortens so the camera never sits inside or behind a solid, down to `camera.minDistance` [0.5] m, and shorter still only when a wall is nearer than that; closer than `camera.hideBelow` [0.9] m the player's figure is not drawn.
- **CAM-3** While locked the camera turns by itself to keep the player and the target in view, and the right stick or mouse does not turn it.
- **CAM-4** On `lockNone` the camera swings behind the player's facing.

## 12. Interface (UI, HOOK)
- **UI-1** Screens: title, play, pause and the Muster Point sheet. Pause holds the simulation; quitting to the title asks first and returns to the last save.
- **UI-2** The HUD shows health, stamina, the load tier, the weapon in hand, stims left, the place, the rest prompt, and for a locked target its name, distance and a five-zone figure with the chosen zone marked. No text ever reads `undefined`, `NaN` or `null`.
- **UI-3** Every screen and panel fits the window with nothing cut off, overlapping or scrolling sideways, at 1920x1080, 1280x720, 1024x768, 844x390 and 390x844.
- **UI-4** A long press or a triple click never selects interface text.
- **UI-5** The stylesheet uses none of the sibling games' typefaces or palette colours.
- **UI-6** Control hints follow the device used last: pad, keyboard and mouse, or touch (where the controls themselves are on the screen and labelled).
- **UI-7** The health card shows a pip for each of the player's five plates: whole, cracked (hatched) or gone (struck through). The target card shows the target's health, its Stance when it has one, the same three states on its five zone cells, and OPEN while a critical is on offer. Every value comes from `query.hud`.
- **UI-8** Figures show plates as they stand: a cracked plate darkens and shows crack marks, a sheared plate leaves the body and lies on the floor where it fell. The weapon in hand and the shield are shown. `query.pose` gives a figure everything it draws.
- **UI-9** The HUD also shows unspent Tally (and what lies in a tag), the level, the canister in use with its count, plates carried, a field-fit's progress, the name of the place the player is in, and during the boss fight a strip with the boss's name, health and how many of its wall stand.
- **UI-10** The scene shows what `query.scene` lists: shut doors as shutters, bars or wall, things to take as lit cases or the plate itself, the locker tag, and bolts in flight.
- **UI-11** Each kind of enemy is drawn from `query.look`: its figure, height, paint, weapon and shield. Worn salvage keeps the paint of the kit it came from.
- **UI-12** No more than six lamps are lit at once: the ones nearest the player, the farthest fading as the next takes over.
- **HOOK-1** `window.__plate` gives tests `advance(seconds)` (steps the simulation and draws once), `freeze`, `autopilot`, `drive`, `state`, `hud`, `screen` and `camera`.

## 12a. Touch (TOUCH, client)
Every action in the build works on a phone by touch alone, in the same build that adds the action (owner, 2026-12-24: "No mobile controls = failure").
- **TOUCH-1** Touch controls show whenever touch is the device used last; a phone or tablet starts on them. No screen sends the player for a controller or a keyboard. The made-up mouse events a browser sends after a touch do not switch the device.
- **TOUCH-2** A finger landing on the left half of the view plants an analogue stick there: tilt is the distance from where it landed, full at 56 CSS px, and feeds `moveX` and `moveY`. Lifting the finger centres it.
- **TOUCH-3** A finger dragging on the right half turns the camera (CAM-1). Locked on, the same drag is a zone flick instead (ZONE-3): one flick per swipe of 28 CSS px or more, and the camera stays on the target.
- **TOUCH-4** On-screen buttons: ROLL is the dodge button (tap to roll or backstep, hold to sprint: DOD-1, MOV-4); LOCK is the lock button; the rest prompt is tapped to rest; a pause button opens the pause screen; every menu button is tapped.
- **TOUCH-5** Fingers are independent: the stick, the camera drag and a button work at the same time.
- **TOUCH-7** Every fighting action has its own button under the right thumb: HIT (light attack, or the critical when one is on offer), HEAVY (hold to charge), GUARD (held), PARRY, STIM (with the count left) and SWAP. A whole duel can be fought by touch alone. A tap that begins and ends between two frames still counts as one press.
- **TOUCH-8** The context prompt is tapped for every context action (CTX-1); a small button under the canister button switches stim and weld; NEXT moves the lock (LOCK-9). The Muster Point sheet is worked by tapping.
- **TOUCH-6** Every touch control is at least 48 CSS px, inside the window, on top at its own centre and overlapping no HUD card, in portrait and landscape. With touch on, the health card and the target card move to the top, away from the thumbs, and the hint card is hidden.

## 13. Invariants (INV) - checked by `sim` after every step
- **INV-1** Every number in the state is finite; `tick` rises by 1 per step.
- **INV-2** Health stays in 0..max; stamina stays between minus the dearest single cost and its max.
- **INV-3** The player and every enemy stay inside the level's bounds and outside every solid, within 1 mm; living bodies never overlap by more than the smaller radius (COL-2). A plate on the floor lies inside the level and outside every solid.
- **INV-4** A lock names a target that exists; a zone exists only with a lock.
- **INV-5** Every fighter's health, stamina and Stance stay in range, and a worn plate's Integrity is above 0 and at most its maximum.
- **INV-6** What a fighter is doing and its record agree: an attack record exists exactly while attacking, a stun record exactly while stunned, and the dead have no health.

## 14. Pilots (SIM)
- **SIM-1** The course pilot plays like a person: it waits a reaction time before each button, steers with a wobble and overshoots waypoints. It rests at the Muster Point, sprints the corridor, locks the dummy, walks the zones, strafes, rolls and backsteps.
- **SIM-2** `npm run sim` gate: every seed does every part of the course, inside `sim.courseSec` [90] s plus `sim.duelSec` [150] s for the duel, with no invariant failure.
- **SIM-3** After the course the pilot walks into the holding yard and fights the Warden the way a person does: it reacts late, mistimes some rolls and parries, is sometimes simply caught, guards and counters, breaks the lead-arm plate with the baton, swaps to the blade for the bare arm, takes criticals when they are on offer, uses stims, and walks back from the duty station after a death. Gate over 50 or more seeds: the Warden is felled in at least 60% of games, and in no more than 85% without a death.
- **SIM-4** The slice pilot plays the whole slice like a person: it finds its way with a path search, takes what it passes, breaks the false panel, opens the shortcuts, rests and spends Tally at both Muster Points, field-fits and welds, and fights whatever notices it. `npm run slice` gate: inside `sim.sliceSec` [1500] s of game time a seed must light the second Muster Point with no invariant failure, and the pilot must beat the boss in a share of seeds (the band is in the tool).
- **SIM-5** The early fights are the lesson, not the wall: everything up to the rest at the second Muster Point (the dummy, the first Warden). `npm run slice` gate over 20 or more seeds: the slice pilot lights the second Muster Point in at least 90% of games and in at least 50% without dying once. It fails the run otherwise.

## 16. Fighters (BODY)
- **BODY-1** The player and every enemy are fighters with the same parts: health, stamina, a poise pool, five plates (Head, Torso, Lead Arm, Off Arm, Legs), weapons, a shield, and at most one of: an attack under way, a stun, a roll or backstep, a parry, an item use. Every rule in sections 17 to 26 applies to both sides unless it says otherwise.

## 17. Plates (PLATE, LOAD)
- **PLATE-1** A plate has Integrity, Absorption per damage type (0 to 1), Hardness, weight and Poise (the Line set: helm 55 Integrity, cuirass 110, braces 50 each, greaves 80). A kit names the plate on each zone; a zone with no plate is Exposed.
- **PLATE-2** A plate is Intact, Cracked or gone (the zone is Exposed). These are the only three states.
- **PLATE-3** A plate is Cracked at or below `plate.crackAt` [0.3] of its Integrity.
- **PLATE-4** A Cracked plate absorbs `plate.crackedAbsorb` [0.5] of what it did and gives `plate.crackedPoise` [0.5] of its Poise. Crossing the line emits `crack`.
- **PLATE-5** At 0 Integrity the plate shears: it leaves the body, the zone is Exposed, a drop is added to the world `plate.dropDist` [0.9] m away, and `shear` is emitted. The plate slides there from the body and stops at walls: it never lies inside a solid, beyond one, or outside the level.
- **PLATE-6** A rest puts every lost or damaged plate of the player's back and clears the drops (MUS-2).
- **LOAD-3** Equip load is the weight of worn plates, carried weapons and the shield over `player.capacity` [60]. Losing a plate makes its wearer lighter at once, and the roll follows the new tier.

## 18. Damage types (DT)
- **DT-1** Blunt breaks plate: the part a plate absorbs is multiplied by `dtype.bluntPlate` [1.6] against Integrity and ignores `dtype.bluntHardnessIgnore` [0.5] of Hardness; what reaches flesh is multiplied by `dtype.bluntFlesh` [0.85].
- **DT-2** Slash cuts flesh: the absorbed part is multiplied by `dtype.slashPlate` [0.35] against Integrity, and what reaches flesh by `dtype.slashFlesh` [1.35].
- **DT-3** Pierce finds gaps: `dtype.pierceBypass` [0.35] of it goes past a plate untouched; the rest is split as usual, with `dtype.piercePlate` [0.7] against Integrity and `dtype.pierceFlesh` [1.1] against flesh.

## 19. Hit resolution (HIT)
- **HIT-1** A strike resolves once per swing per fighter reached (ATK-7), in this order: invulnerability, parry, guard, then plate or flesh, then poise, Stance and the exposed-zone effects.
- **HIT-2** The zone is the attacker's locked zone if one is set; otherwise the move's arc decides: overhead Head, sweep Legs, thrust Torso, horizontal the arm on the side the swing comes from (the attacker's weapon side).
- **HIT-3** Damage offered, per type, is the weapon's damage of that type times the move's multiplier, the charge multiplier (ATK-6) and, for a critical, the critical multiplier (CRIT-3).
- **HIT-4** On a plated zone each type is split by the plate's Absorption for it. The absorbed parts (weighted by DT-1 to DT-3), less Hardness, come off Integrity; the rest goes to health.
- **HIT-5** On an Exposed zone everything goes to health, weighted by type.
- **HIT-6** Then the move's poise damage comes off the defender's poise pool (POISE) and its stance damage off the Stance meter (STANCE).
- **HIT-7** A defender at 0 health is dead (DEATH); no stagger or stun is applied to the dead.
- **HIT-8** A defender struck during the wind-up or the strike of their own attack takes Pierce times `dtype.pierceCounter` [1.25].
- **HIT-9** Every strike emits one `hit` event carrying the whole sum: attacker, defender, move, zone, blocked, critical, damage offered by type, plate state before and after, Integrity removed, health removed, poise and stance damage, stamina taken by a block, and whether it killed.

## 20. Exposed zones (EXP)
- **EXP-1** Head: health damage there is multiplied by `exposed.headCrit` [1.5].
- **EXP-2** Torso: the poise pool is multiplied by `exposed.torsoPoise` [0.75].
- **EXP-3** Lead Arm: attacks cost `exposed.leadArmCost` [1.2] times the stamina, and a hit there while charging a heavy attack fumbles it (a stun of `exposed.fumbleSec` [0.6] s).
- **EXP-4** Off Arm: Guard Stability is multiplied by `exposed.offArmStability` [0.6] and the parry window by `exposed.offArmParry` [0.6].
- **EXP-5** Legs: dodge invulnerability is multiplied by `exposed.legsIframe` [0.6], sprint speed by `exposed.legsSpeed` [0.8], and a hit there that does not stagger makes the defender stumble for `exposed.legsStumbleSec` [0.35] s.

## 21. Poise, Stance and stuns (POISE, STANCE, STUN)
- **POISE-1** The poise pool is a base (`poise.base` [10] for the player, the kind's own for an enemy) plus the Poise of worn plates (PLATE-4, EXP-2).
- **POISE-2** When poise damage empties the pool the defender staggers for `poise.staggerSec` [0.7] s and the pool refills.
- **POISE-3** The pool refills after `poise.resetSec` [4] s without a hit, and never holds more than its current maximum.
- **POISE-4** While a move's strike is active the attacker takes poise damage divided by the move's hyper-armour (the Warden's overhead: 2).
- **STANCE-1** Enemy kinds may have a Stance meter (the Warden: 60); the player has none. It refills after `stance.resetSec` [5] s without a hit.
- **STANCE-2** Each move has stance damage; on an Exposed zone it is multiplied by `stance.exposedMult` [1.5].
- **STANCE-3** At 0 the enemy is Floored for `stance.flooredSec` [3] s, open to a critical (CRIT-1), and the meter refills.
- **STUN-1** A stun (stagger, stumble, fumble, parried, guard broken, floored, held) ends the fighter's attack, guard and invulnerability. A longer stun replaces a shorter one, never the reverse.
- **STUN-2** A stunned fighter does nothing until it ends.

## 22. Attacks (ATK, SWAP)
- **ATK-1** A move has a wind-up, a strike and a recovery, in seconds, with a reach, an arc and a lunge. The attacker turns toward its target during the wind-up at `attack.turnRate` [7] rad/s and not after.
- **ATK-2** An attack needs stamina above 0 and may take it below 0 (STA-3); it costs the move's stamina (EXP-3). With none, `refused` is emitted.
- **ATK-3** Light and heavy are edge-triggered and a press is kept for `attack.bufferSec` [0.3] s.
- **ATK-4** After the move's cancel time into its recovery, a buffered dodge or attack cuts the recovery short. A light pressed then is the next link of the weapon's light chain; the chain starts over after the last link or once the recovery has ended.
- **ATK-5** An attack aimed with a zone lock winds up `attack.zoneAimSlow` [1.1] times as long (PLAN Q6).
- **ATK-6** A heavy held at the end of its wind-up charges for up to `attack.chargeSec` [0.8] s, rising to `attack.chargeMult` [1.35] times the damage and poise damage. Letting go releases it.
- **ATK-7** While the strike is active it reaches every living fighter of the other side within the move's reach of their edge and inside its arc, once each.
- **SWAP-1** The swap button changes to the next carried weapon when free. The player carries a duty baton (Blunt 24), a Proctor's blade (Slash 22, Pierce 6) and a breaching maul (Blunt 40, two-handed), in that order.

## 23. Guard, parry and criticals (GUARD, PARRY, CRIT)
- **GUARD-1** Guard is held, and is up only while free with a shield. Guarding, a fighter moves at no more than `guard.moveSpeed` [1.6] m/s and recovers stamina at `guard.regenScale` [0.35] times the rate.
- **GUARD-2** A strike from within `guard.arcDeg` [75] degrees of the guard's facing is blocked: the plates are untouched and health loses only what the shield's Absorption lets through (duty shield: Blunt 0.9, Slash 1.0, Pierce 0.8).
- **GUARD-3** A block costs the move's guard stamina times (1 minus Guard Stability/100) (duty shield: 55; EXP-4).
- **GUARD-4** A block that empties stamina breaks the guard: a stun of `guard.breakSec` [1.6] s, open to a critical.
- **GUARD-5** A heavy pressed within `guard.counterWindowSec` [0.5] s of a block is the weapon's guard counter, a fast move with high stance damage.
- **GUARD-6** A two-handed weapon guards and parries with itself while it is in hand: the maul's haft has Guard Stability 38, absorbs less than the shield and has a parry window of 0.09 s. The shield's numbers return when a one-handed weapon is swapped in.
- **PARRY-1** Parry is edge-triggered, needs a shield and stamina above 0, and costs `parry.cost` [12].
- **PARRY-2** The window opens `parry.startSec` [0.05] s in and lasts the shield's parry window (duty shield: 0.14 s; EXP-4), followed by `parry.recoverSec` [0.45] s in which the fighter is open. A parry that catches nothing emits `parryMiss`.
- **PARRY-3** A parryable strike from the front that lands inside the window does nothing; the attacker is stunned for `parry.stunSec` [1.8] s, open to a critical.
- **CRIT-1** A light attack becomes a critical when a foe within `crit.reach` [2.0] m and `crit.frontDeg` [60] degrees of the attacker's facing is open (parried, guard broken or floored), or is an enemy with its back turned (the attacker outside `crit.backArcDeg` [50] degrees either side of straight behind does not count) and not attacking.
- **CRIT-2** A critical cannot miss or be blocked, costs no stamina, and holds its victim in place until it lands.
- **CRIT-3** It deals the weapon's critical multiplier times `crit.mult` [1.6], aimed at the locked zone or else the Torso, and its Integrity damage is multiplied by `plate.critIntegrity` [3].
- **CRIT-4** The attacker cannot be hurt during a critical.

## 24. Stims and death (STIM, DEATH)
- **STIM-1** The item button uses a stim when free. With none left, or at full health, `refused` is emitted and nothing is spent.
- **STIM-2** A stim takes `stim.useSec` [1.1] s and heals `stim.heal` [45] at `stim.healAtSec` [0.6] s in; a hit before that wastes nothing but the time.
- **STIM-3** The player carries `stim.count` [4] to begin with (WELD-4), refilled by a rest, and moves at guard speed while using one.
- **DEATH-1** At 0 health the player dies: `death` is emitted, the lock is dropped, and nothing can be done.
- **DEATH-2** After `death.fadeSec` [2.5] s the player stands at the last Muster Point rested at (or the level start), and `respawn` is emitted.
- **DEATH-3** A respawn puts back what a rest does (MUS-2), but saves nothing (SAV-2). Neither brings back a plate of the player's that lies in the world (DEATH-6).
- **DEATH-4** An enemy at 0 health is felled: `felled` is emitted, it lies where it fell, blocks nobody, and cannot be locked or struck. It stands again at the next rest or respawn.
- **LOCK-7** A lock on a target that dies is dropped, and the dead are never picked as a target.
- **STA-5** Enemies have their own stamina and recovery; an enemy does not start an attack it cannot pay half of, and drops its guard at 0.

## 25. The drill dummy (DUMMY)
- **DUMMY-1** The dummy wears the Line set, never acts, cannot be staggered or killed, and takes hits like any fighter.
- **DUMMY-2** Left alone for `dummy.resetSec` [6] s, a damaged dummy is re-plated and `dummyReset` is emitted.

## 26. The Warden (AI)
- **AI-1** A Warden stands at its post until the player is within its aggro range (9 m), inside its leash and in sight; then it fights and `aggro` is emitted.
- **AI-2** It gives up when the player dies or goes further than its leash (14 m) from the post, and walks home.
- **AI-3** Fighting, it faces the player, closes to its keep range or to just inside its first swing's reach, whichever is nearer, then circles with its shield up or down as it last decided.
- **AI-4** Every think interval in reach it starts a two-swing chain or an overhead (weights 5 to 2); out of reach, between 3 and 5.5 m, it may lunge (weight 3).
- **AI-5** The second swing of a chain follows at once if the player is still in reach and it has stamina.
- **AI-6** Seeing the player's swing start, it may raise its shield (chance 0.65) if it has the stamina.
- **AI-7** A player who starts a stim inside lunge range is usually (0.8) answered with a lunge.

## 27. Doors, the context button and things to take (DOOR, CTX, PICK)
- **CTX-1** One button (interact) does whatever the place offers, in this order: open a shortcut from its handle, report a door that will not open, take the nearest thing in reach, rest at a Muster Point, field-fit a carried plate. `query.hud().context` names it and the prompt shows its label.
- **DOOR-1** A level's doors are solids while shut: they block bodies, sight and bolts. `state.doors` lists the open ones. A boss gate starts open.
- **DOOR-2** A shortcut opens from its handle, within `door.reach` [1.6] m, and stays open for good (it is saved). From the other side the button emits `doorRefused` and nothing changes.
- **DOOR-3** A false panel has no handle. Any attack of the player's whose active part reaches it breaks it (`door`, how `broken`), for good.
- **PICK-1** A pickup within `salvage.reach` [1.3] m is taken with the context button, once per game: Rivet stock, Bar stock, a canister housing (one more canister, WELD-4) or a plate (carried as salvage).

## 28. Salvage and field-fitting (SALV)
- **SALV-1** A sheared plate lying within `salvage.reach` is taken with the context button and carried: an enemy's as salvage, the player's own as its own. Carried plates weigh nothing. A hound's skull plate cannot be worn and cannot be taken.
- **SALV-2** With a bare zone and a carried plate for it, the context button starts a field-fit: the player kneels for `salvage.fitSec` [3.0] s (less `salvage.finesseFit` [0.03] per point of Finesse over the base, never under 40%), and the plate goes on with `salvage.fitIntegrity` [0.5] of its Integrity.
- **SALV-3** Any hit that lands during a field-fit ends it (`fitStopped`); the plate is lost with the attempt.
- **SALV-4** A rest or a respawn takes off a field-fitted plate that was never the player's; the player's own field-fitted plate stays on and is made whole.
- **SALV-5** At a rest or a respawn every carried plate is bolted on: the player's own goes back on its zone if that is bare, anything else joins the armory. Then every zone that is bare, and was not left bare by choice (a plate stowed at the menu), takes the armory's stoutest plate for it.
- **SALV-6** At a Muster Point an armory plate can be worn (the plate it replaces goes to the armory) and a worn plate stowed, at full Integrity. Worn weight counts toward equip load as before.

## 29. Weld canisters (WELD)
- **WELD-1** With the weld canister chosen, the item button starts a weld when a worn plate is damaged; with none left, or every worn plate whole, `refused` is emitted and nothing is spent.
- **WELD-2** A weld takes `weld.useSec` [1.6] s and at `weld.atSec` [1.1] s restores `weld.restore` [0.6] of its maximum Integrity to the most damaged worn plate. A cracked plate brought back over the threshold is whole again.
- **WELD-3** The other-canister button switches the item button between stim and weld (`itemPick`).
- **WELD-4** The player carries `stim.count` stims and `weld.count` [1] weld to begin with. At a Muster Point the split can be changed, one for one. A canister housing adds one to the total. A rest refills both to the split.

## 30a. Packs and bolts (AI, SHOT, LOCK)
- **AI-8** Enemies of one pack wake together: when one notices the player, all of them fight.
- **AI-9** No more than `ai.maxAttackers` [2] ordinary enemies have an attack under way at once; the rest hold their swing until one finishes. A boss is not counted and does not wait.
- **SHOT-1** A marksman further than its minimum range stands still, aims for its aim time and looses a bolt; it walks closer when it cannot see the player or is out of range, and waits its cooldown between bolts. Inside its minimum range it fights with what it carries.
- **SHOT-2** A bolt flies straight at its speed for `shot.rangeSec` [1.6] s, stops at any solid `shot.height` [1.2] m or taller, and strikes the player when it passes within `shot.radius` [0.25] m of their body. It is resolved like any hit (it can be dodged and blocked) but cannot be parried.
- **LOCK-8** When the locked foe is felled, the lock moves to the nearest foe that is fighting, in range and in sight; with none, it is dropped.
- **LOCK-9** Locked on, the next-target button moves the lock to the next foe by bearing, clockwise, among those in range and in sight. The zone lock is cleared.

## 31. The Sergeant-at-Arms (BOSS)
- **BOSS-1** A level may have an arena with a gate and a boss. When the player is `boss.enterDepth` [2.0] m inside it and the boss lives, the gate shuts, `bossStart` is emitted and the fight is on.
- **BOSS-2** The boss is a commander: while `boss.engageBelow` [1] or more of its pack stand and the player is out of its reach, it holds its post with its guard up and every `boss.orderSec` [6] s orders the wall forward (`bossOrder`: each of the pack thinks at once). The wall strikes in turn: no more than `boss.wallAttackers` [1] of it has an attack under way.
- **BOSS-7** When the wall is down the boss takes `boss.stepDownSec` [8] s to step down from its post before it comes for the player, unless the player comes within its reach first.
- **BOSS-3** At or under `boss.rageAt` [0.4] of its health the boss thinks `boss.rageThink` [0.6] times as often.
- **BOSS-4** Until the fight is on, nothing posted inside the arena notices the player.
- **BOSS-5** Felling the boss wins: `bossWon` is emitted, the gate opens for good, and neither the boss nor its pack stands again at a rest.
- **BOSS-6** If the player dies in the fight, the gate opens, and the boss and its pack are whole again when the player returns.

## 32. Tally, the death loop and progression (TALLY, DEATH, LVL, UPG)
- **TALLY-1** Felling an enemy pays its Tally to the player (`tally`).
- **DEATH-5** Dying leaves all unspent Tally in a locker tag where the player fell (`tagDropped`). Walking within `tally.tagReach` [1.2] m takes it back (`tagTaken`). Dying again first loses the old tag for good (`tagLost`).
- **DEATH-6** The player's own sheared plates stay where they fell through one death. A plate still lying at a second death comes back Wrecked (`wrecked`): it leaves the world for the armory, and until it is reforged it has `upgrade.wreckedMult` [0.5] of its Integrity.
- **DEATH-8** An enemy kind marked `once` (the Breacher) does not stand again once felled: a rest, a respawn and a reload all leave it down.
- **DEATH-7** A Wrecked plate is reforged at a Muster Point for `upgrade.reforgeTally` [80] Tally: it is whole again, worn or stored, keeping the share it had left.
- **LVL-1** A level costs `level.costBase` [120] Tally times `level.costGrowth` [1.12] for each level already gained, rounded, and raises one attribute by one. All eight start at `level.base` [10] and stop at `level.cap` [99].
- **LVL-2** Vigor adds `level.vigorHp` [6] health a point; Wind adds `level.windStamina` [3] stamina and `level.windRegen` [0.6] recovery a second.
- **LVL-3** Frame adds `level.frameCapacity` [2] carry capacity and `level.framePoise` [0.5] poise a point.
- **LVL-4** A weapon's damage is multiplied by 1 plus, for each attribute it scales with, its grade (`level.grades`, E 0.2 to S 1.2) times the points over the base times `level.scale` [0.025].
- **LVL-5** Grit takes `level.gritFlesh` [0.012] off flesh damage a point (never under 20% left); Instinct adds `level.instinctCrit` [0.02] to critical damage a point; Finesse shortens a field-fit (SALV-2).
- **UPG-1** At a Muster Point a weapon is worked for one Bar stock and `upgrade.weaponTally` [200] Tally, and a worn or stored plate hardened for one Rivet stock, each up to `upgrade.maxTier` [1].
- **UPG-2** Each weapon tier multiplies its damage by `upgrade.weaponMult` [1.15].
- **UPG-3** Each plate tier multiplies its Integrity by `upgrade.plateMult` [1.25]; a worn plate keeps the share it had left.

## 33. The Muster Point menu (MUS, CMD, TRAVEL, MENU)
- **MUS-5** A finished rest opens the Muster Point to the player; walking out of its radius, dying or travelling closes it. Its choices are refused anywhere else.
- **CMD-1** `command(state, cmd)` applies one menu choice and returns the new state: travel, level, wear, stow, split, upgrade or reforge. It never throws and never changes the state it was given.
- **CMD-2** A command that cannot be done returns `ok: false` with a reason in plain words, and the state unchanged. `query.muster` says for every choice whether it can be made and why not.
- **TRAVEL-1** From a Muster Point the player may travel to any other lit one, from the first (D-11). Arriving is a rest there. Travel is refused during a boss fight.
- **MENU-1** The Muster Point sheet has five tabs (Level, Plates, Bench, Canisters, Travel), works by touch, pad and keys, shows Tally, level, stock and load, greys what cannot be done with its reason, and saves after every choice.

## 34. Sound (AUD)
Sound is made on the owner's PC with Audio Studio from `src/data/audio.json` and played by the client; the engine knows nothing of it.
- **AUD-1** Sound starts with the first touch, click or key (a browser will not play before one). An entry plays only when it is `enabled` in the manifest, and every enabled entry's file is in `public/`. `?audio=none` keeps the game silent.
- **AUD-2** Every event a player should hear has a cue: swings (light and heavy), hits on plate, on bare zones by baton and by blade, blocks, parries, a plate cracking and shearing, a broken guard, rolls, stims and welds, falls, bolts fired and landing, doors, the gate, pickups, salvage, fitting, resting, Tally, the tag, the whistle and a refusal. A cue names a manifest entry.
- **AUD-3** What others do is heard from where they stand, by distance and pan from the camera; what the player does is heard at the ear. Footsteps follow the player's stride, longer at a sprint, and stop when the player is not walking.
- **AUD-4** Music follows the moment: none on the title, the Muster track in the sheet, the boss track in the boss fight, a short piece after the boss falls and after a death, the fight track while anybody fights the player, and the quiet track otherwise. Tracks crossfade.
- **AUD-5** The pause menu has a SOUND switch that works by touch, pad and keys, and is remembered.
- **AUD-6** `sounds.html` ships with the game: every effect and track of the manifest with a button for each file, the event it is for, its prompt and whether it is switched on, so the owner can judge them by ear. It fits a phone.

## 35. The tuning panel (TUNE)
- **TUNE-1** With `?tune` in the address a panel lists every number in `tuning.json` by group. A changed number takes effect on the engine's next tick, is kept for new duties in that browser, and is marked. COPY gives the changed numbers as JSON, RESET puts every number back. The panel works by touch and fits the window. Without `?tune` nothing of it is in the page and no stored change is applied.

## 36. Figures and parts (FIG, client)
- **FIG-1** Every fighter is drawn from the generated parts listed in `src/data/parts.json`, fitted to one shared skeleton of joints ([docs/figures.md](../figures.md)). A part whose file does not load is drawn as its plain box and named in `__plate.parts().failed`; a shipped build has no failed part.
- **FIG-2** `?gallery` shows every part on a wall chart and `?gallery=figure` the dressed figure (`weapon`, `pose`, `bare`, `cracked`, `yaw`, `kind`). It reports each part's triangle count: no part is over 12 000 triangles and all parts together are under 90 000, so a phone can draw a room of fighters.

## 30. Rulings log
`RULING: <rule id> | <what we did> | <why>` and a status word (`open`, `provisional`, `owner-confirmed`). One per line, newest last.

- RULING: MOV-2 | Keyboard has no walk key in M1; it always runs | Bindings are remappable later (design section 16); the stick already walks | provisional
- RULING: DOD-1 | Roll fires on release, not on press | It is the only way one button can be both sprint and dodge; `sprint.holdSec` keeps the delay short | provisional
- RULING: ZONE-3 | Zone flick is a cross with Torso at the centre and a flick off the edge clears it | The design only says "flick to move the reticle"; a cross matches where the zones are on a body and reaches every zone in two flicks | provisional
- RULING: ZONE-4 | The lead arm is always the target's right arm | Left-handed enemies are not in the slice | provisional
- RULING: LOCK-1 | One target cannot be switched in M1 | The corridor has one dummy; switching between targets is specified with the first enemies in M2 | provisional
- RULING: SAV-2 | A new game saves at once | KB rule 22 wants Continue from the first playable minute, before the first rest | provisional
- RULING: TOUCH-3 | Zones are picked by a swipe, not by tapping the cells of the target card | The cells are smaller than 48 px and sit at the top of the screen, away from the thumbs; a swipe mirrors the right-stick flick | provisional
- RULING: IN-1 | Jump, kick, two-handing and the Drill are not inputs yet | The slice plan adds them with the first district (PLAN M4) | provisional
- RULING: Q6 | Aiming with a zone lock makes the wind-up 10% longer | The design asks for a small cost so aiming is a choice; the duel sim's pilot aims every swing and still wins | provisional
- RULING: PLATE-6 | A rest and a respawn re-seat lost plates for free | Salvage, the second-death wreck and the Fitter's bench need the district and its economy (PLAN M4); until then a lost plate must not be lost for good | provisional
- RULING: HIT-2 | Zones are chosen by the move's arc or the zone lock, not by tracing the weapon through the body | Generated models and their hit volumes arrive in M3; the arc rule is the design's "natural arc" and is deterministic | provisional
- RULING: HIT-2 | A horizontal swing lands on the arm nearest the attacker's weapon side | The design says "the nearer arm"; from the front that is the side the swing comes round from, and circling changes it | provisional
- RULING: DT-1 | Thermal, Shock, Caustic and the status effects (Bleed, Concussion) are not in the slice | The duel has no source of them; the first district's enemies bring them (PLAN M4) | provisional
- RULING: CRIT-1 | A backstab needs the enemy not to be attacking, and the dummy cannot be backstabbed | An attacking enemy is turning toward its target; the dummy is for drilling zone damage, not criticals | provisional
- RULING: CRIT-2 | A critical holds its victim with a stun instead of a paired animation | Paired animations need the M3 skeleton; the rule outcome is the same | provisional
- RULING: STANCE-1 | The player has no Stance meter | The design gives it to enemies only; the player's equivalent is the guard break | provisional
- RULING: COL-2 | Solids win over bodies | An enemy pinned to a wall by the player was pushed into the wall; a brief body overlap is the lesser fault | provisional
- RULING: LOAD-3 | Capacity is a single number, not an attribute | Attributes and levelling are in the design's sections 4 and 5 and arrive after the slice's combat is proven | provisional
- RULING: AI-4 | The Warden's numbers live in the enemy data file, not in tuning | Each enemy kind will have its own; the validator checks the file's shape | provisional
- RULING: SAV-4 | M1 saves (version 1) are refused with a reason | The state gained fighters, plates and drops; an M1 save is a few minutes of a test corridor | provisional

- RULING: DEATH-6 | "Lost plates stay in the world for one more life" is counted in deaths; a Wrecked plate comes back at half strength, is Wrecked by kind (every plate of that name), and is reforged for Tally only | A plate that vanished until paid for left a player who had just lost their Tally fighting bare, and each death made the next more likely; the pilot could not climb out | provisional
- RULING: SALV-3 | A field-fit that is interrupted loses the plate | The kneel has to be a risk, or fitting mid-fight is free | provisional
- RULING: SALV-4 | Field-fitted salvage comes off at a rest and joins the armory through SALV-5 only if it was still carried | The design says a field-fit is a stopgap; keeping it would make the armory step pointless | provisional
- RULING: AI-9 | The attacker limit counts attacks under way, not enemies near | A simple count keeps three scavengers from swinging on the same tick without any slot bookkeeping in the state | provisional
- RULING: BOSS-2 | The wall is ordinary Shield-bearers of the boss's pack | The design's Shield Wall is the boss's gimmick: break the wall's plates or go round it | provisional
- RULING: LVL-4 | Circuit does nothing in the slice | No Shock weapon or device is in the slice; the attribute is kept so saves and the sheet do not change shape later | provisional
- RULING: UPG-1 | One upgrade tier | PLAN M5 asks for one tier | provisional
- RULING: SIM-4 | The slice pilot's gate is on reaching and beating the early fights, with a floor on boss wins | A person-like pilot loses boss fights; the gate checks the game can be finished and is not a coin flip | provisional

- RULING: SIM-5 AI-1 | The first Warden has 235 health, rests 0.7 s between strings and chains 62% of the time; Line Wardens further in keep the M2 numbers | The person-like slice pilot died 0.9 times a game to the first enemy and two seeds in forty never passed it (one of those was a plate lost through a wall, fixed under PLATE-5); with these numbers it lights the second Muster Point in 40 of 40 games, 28 without dying, and the duel pilot stays inside the SIM-3 band (85% without dying) | provisional, owner to judge by hand

## Sources
`docs/GAME-DESIGN.md` (2026-12-24); `PLAN.md` D3, D9-D11; KB `recipe.md` section 11, `rules.md` rules 2, 22, 24, 30.
