# Plate: game design (working title)

Owner: **evilgouki**. Status: first draft, 2026-12-24. Owner decisions are in `PLAN.md`; open design questions are in section 20. Where this document and `docs/spec/10-rules.md` disagree, the spec wins.

**Inspiration, stated openly:** the souls-like genre (stamina combat, checkpoints that reset the world, currency dropped on death, folded levels). The mechanics may resemble the genre; no names, characters, iconography, interface or art of any existing game are used. All proper names here are placeholders.

A third-person 3D souls-like for the browser. You are a decommissioned riot enforcer climbing a sealed megablock. The hook is **locational armor**: you and every enemy wear plates that crack and shear off, and where you strike matters as much as when.

Every number in this document is a starting value and will live in a tuning file, not in code.

## 1. Pillars

1. **Where you hit matters.** Every swing is aimed at a body zone. Stripping a plate changes the fight for whoever lost it.
2. **Armor is the build.** There are no armor "sets" that are just a number. Each of five plates is a trade of weight, protection, poise and a passive.
3. **Full genre depth.** Stamina, poise, guard stability, parry and riposte, backstabs, status build-up, weapon scaling and tempering, equip load, limited healing, currency lost on death, checkpoints that reset the world, folded levels with shortcuts. None of it is simplified.
4. **Fair and readable.** Every enemy attack has a tell. Every death has a cause the player can name.
5. **Rules are data.** Combat resolution is a pure, testable module driven by a tuning file, separate from rendering.

## 2. Premise and setting

**Halcyon Block** is a three-hundred-storey arcology that sealed itself during a contagion order nine years ago. The seal never lifted. The block's enforcement corps, the Wardens, kept "order" inside long after there was anyone left to give them orders.

You are a Warden who was stood down, stripped of rank and left in a holding cell in the sub-basement. Something has opened the cell. The only way out is the roof, and every floor between is held by what the corps, the residents and the block's machines have become.

Tone: quiet, industrial, mournful. Sodium light, wet concrete, hazard paint, prayer graffiti. Story is told through item descriptions, environment and a few NPCs who talk around the truth.

## 3. Core loop

1. Leave a **Muster Point** (checkpoint) with full canisters and repaired plates.
2. Push through a district, learning enemy patterns, collecting **Tally** (currency) and salvage.
3. Open a shortcut back to the Muster Point, or find the next one.
4. Spend Tally on levels, upgrades and gear. Bolt on salvaged plates.
5. Beat the district boss. Its **Core** forges a unique weapon or plate.
6. Die along the way. Go back for what you dropped.

## 4. Attributes

Eight attributes, each raised one point per level. Soft caps at 40 and 60, hard cap 99.

| Attribute | Governs |
|---|---|
| Vigor | Maximum health |
| Wind | Maximum stamina, stamina recovery |
| Frame | Equip load, poise, resistance to Concussion |
| Might | Scaling for mauls, cleavers, tower shields; requirement for heavy gear |
| Finesse | Scaling for blades, pikes, sidearms; faster field-fitting of salvage |
| Circuit | Maximum Charge, scaling for shock and thermal gear |
| Grit | Flesh defence, resistance to Bleed, Toxin and Corrosion |
| Instinct | Critical damage (riposte, backstab), item discovery, status build-up dealt |

Level cost in Tally rises on a curve (`level.costBase`, `level.costGrowth`). Starting classes ("postings") set starting attributes and gear only; any character can become anything.

Starting postings: **Line Warden** (baton and medium shield, balanced), **Breacher** (maul, heavy plates), **Proctor** (blade and sidearm, light plates), **Lamplighter** (thermal lance, Circuit build), **Quartermaster** (pike, extra canisters), **Stood-Down** (undersuit and a pipe, level 1 in everything).

## 5. Resources

- **Health.** Flesh. Zero means death.
- **Stamina.** Spent by attacks, dodges, sprinting, guarding hits and jumping. Recovers fast when not guarding, slower with a raised shield.
- **Charge.** Spent by weapon Drills (special moves) and powered gear. Does not recover on its own.
- **Stim canisters.** Limited healing, refilled at Muster Points.
- **Weld canisters.** Restore integrity to one worn plate of your choice, or re-seat a cracked one. Refilled at Muster Points.
- **Cell canisters.** Restore Charge.

You carry a fixed total of canisters (starts at 4, up to 14) and split them between Stim, Weld and Cell at any Muster Point. **Canister Housings** found in the world raise the total; **Reagent** raises potency (up to +10).

## 6. The plate system

### 6.1 Zones

Every humanoid, the player included, has five zones: **Head, Torso, Lead Arm** (weapon side), **Off Arm** (shield side) and **Legs**. Non-humanoid enemies define their own zones (a hound has Head, Body, Forelegs, Hindlegs; a loader frame has Cab, Chassis, two Arms, two Tracks).

### 6.2 Plate stats

| Stat | Meaning |
|---|---|
| Integrity | The plate's own hit points |
| Absorption | Percent of each damage type the plate keeps off your flesh while intact |
| Hardness | Flat amount removed from each hit before Integrity is damaged; weak hits chip nothing |
| Weight | Counts toward equip load |
| Poise | Added to your total poise while the plate is worn |
| Passive | One effect (for example: Visor, immune to flash; Ram Pauldron, sprint attacks break guard) |

### 6.3 Plate states

1. **Intact.** Full Absorption and Poise.
2. **Cracked** (Integrity at or below 30%). Absorption halved, Poise halved, passive disabled. Visible fractures and sparks.
3. **Sheared** (Integrity zero). The plate leaves the body as a physical object and stays in the world. The zone is **Exposed**.

### 6.4 Exposed-zone effects

| Zone | While Exposed |
|---|---|
| Head | Hits to it are critical (x1.5) and build Concussion; lock-on indicator flickers when Concussed |
| Torso | Poise cut by a further 25%; all status build-up taken +30% |
| Lead Arm | Attack stamina cost +20%; hits to it can make you fumble a charged attack |
| Off Arm | Guard stability -40%; parry window shortened |
| Legs | Dodge invulnerability shortened, sprint speed down, hits to them cause a stumble |

The same table applies to humanoid enemies, and that is the point: shear a shield-bearer's Off Arm and its guard collapses; shear a charger's Legs and it can no longer charge. Bosses change or lose moves when specific plates go.

### 6.5 How a hit resolves

1. The weapon's hit volume touches a zone collider. The first zone touched is the zone hit (shields count as a zone in front of the Off Arm when raised).
2. If the zone is plated: damage of each type is split by Absorption. The absorbed part, minus Hardness, damages Integrity. The rest reaches flesh.
3. If the zone is Exposed: all damage reaches flesh, modified by flesh defence and the zone's effect.
4. Poise damage, status build-up and stamina damage are then applied.

### 6.6 Aiming

- **Natural arc.** Each attack has a native height and side: overheads land on the Head, sweeps on the Legs, thrusts on the Torso, horizontal swings on whichever arm they meet first.
- **Zone lock.** While locked on, flick the right stick (or roll the mouse wheel) to move the reticle between the target's zones. Your character adjusts stance and swing angle toward that zone at a small cost in attack speed. Unlocked play still works through natural arcs and positioning.
- **Flanks.** Standing on a target's weapon side or shield side decides which arm a horizontal swing reaches.

### 6.7 Damage types against plate

| Type | Against plate | Against flesh | Notes |
|---|---|---|---|
| Blunt | Excellent: high Integrity damage, ignores some Hardness | Modest | The plate-breaker; high poise damage |
| Slash | Poor: mostly absorbed | Excellent | Builds Bleed on Exposed zones only |
| Pierce | Partial bypass: a share always reaches flesh | Good | Bonus on counter-hits (hitting during an enemy's attack) |
| Thermal | Heats the plate: wearer takes damage over time until it cools | Good | Heated plates have reduced Hardness |
| Shock | Conducts: stronger on plated zones than Exposed ones | Modest | Drains stamina and Charge |
| Caustic | Lowers the plate's maximum Integrity until repaired at a Muster Point | Modest | Builds Corrosion |

This gives the core rhythm: open a zone with Blunt or Caustic, then punish it with Slash or Pierce. A single weapon can do both halves poorly; a build chooses how it solves the problem (weapon swapping, a blunt shield bash plus a blade, Thermal softening, Pierce to skip the question).

### 6.8 Salvage and fitting

- Plates sheared from enemies can be picked up.
- **Field-fit** (a few seconds, interruptible): wear it now at 50% maximum Integrity with no passive. It is lost when you rest.
- **Bolt on** at a Muster Point: the plate joins your armory at full stats.
- Plates are upgraded with **Rivet stock** (+0 to +10) and can be **Lined** with one lining (insulated, grounded, sealed, padded) that shifts Absorption between types.

### 6.9 Your own lost plates

- A plate you lose stays where it fell. Pick it up and field-fit it, or carry it to a Muster Point to restore it.
- Resting restores Integrity on plates you are **wearing**. It does not bring back plates left in the world.
- If you die, you respawn with whatever you were still wearing. Plates left in the world stay there for one more life, next to your dropped Tally. Die again before reaching them and they return to the armory as **Wrecked**, which costs Tally and Rivet stock to reforge. Plates are never destroyed for good.

## 7. Combat

### 7.1 Actions

Light attack, heavy attack (can be held to charge), running attack, jump attack, plunging attack, backstep, dodge roll, guard, guard counter (heavy attack just after blocking), parry (off-hand tool), kick or shield bash (guard break), weapon Drill (special move, costs Charge), two-hand toggle, item use, weapon swap (two slots per hand).

Combo chains are per weapon class. Attacks commit: no animation cancelling except into a dodge during recovery frames marked for it.

### 7.2 Stamina

Every action above has a stamina cost. Stamina can go negative from a single action; while negative you cannot act until it recovers past zero. Blocking a hit costs stamina scaled by the attack and your **Guard Stability**; reaching zero while guarding is a **guard break** and leaves you open to a critical.

### 7.3 Poise and stagger

- **Poise** is a pool from Frame plus worn plates. Incoming poise damage drains it; at zero you stagger and the pool resets. It refills after a few seconds without being hit.
- **Hyper-armor:** heavy weapons multiply poise during the active frames of their attacks, so they trade blows instead of being interrupted.
- **Stance:** enemies and bosses have a separate Stance meter. Heavy attacks, guard counters, jump attacks and hits to Exposed zones drain it. At zero the target is **Floored** and open to a critical.

### 7.4 Criticals

- **Riposte** after a parry, **backstab** from behind an unaware or slow-turning target, **execution** on a Floored target.
- Critical damage uses the weapon's Critical rating and Instinct.
- A critical is always aimed: you choose the zone, and it deals triple Integrity damage to a plate there. Criticals are the fastest way to strip a boss.

### 7.5 Dodging and equip load

| Load (worn weight / capacity) | Roll | Stamina recovery |
|---|---|---|
| Under 30% | Fast, longest invulnerability, longest distance | +10% |
| 30% to 70% | Standard | normal |
| 70% to 100% | Heavy: short, slow recovery | -20% |
| Over 100% | Cannot roll or sprint | -50% |

Losing plates in a fight makes you lighter. A Breacher stripped to the undersuit rolls like a Proctor, with none of the Proctor's damage. This is deliberate and creates comeback play.

### 7.6 Guarding and parrying

- Shields have Absorption per damage type and a Guard Stability rating. Small shields parry with a wide window; medium shields parry with a narrow one; tower shields cannot parry but can bash and can be braced (planted, near-total stability, no movement).
- Parry tools without a shield: the off-hand baton, the hooked blade, the shock gauntlet (parry drains the attacker's stamina).
- Some attacks cannot be parried (glowing tell) or cannot be blocked (grab tell).

### 7.7 Status effects

Each fills a meter; when full the effect triggers and the meter empties.

| Status | Trigger effect | Typical source |
|---|---|---|
| Bleed | Burst of percent-of-max-health damage | Slash on Exposed zones |
| Burn | Damage over time; worn plates heat | Thermal |
| Jolt | Stamina emptied, brief lock | Shock |
| Corrosion | All worn plates lose maximum Integrity; flesh defence down | Caustic |
| Toxin | Slow health drain for a long time | Gas, spores |
| Concussion | Lock-on lost, camera sways, stamina recovery halved | Blunt to an Exposed Head |

Resistances come from Grit, Frame, plates and linings.

### 7.8 Ranged and thrown

Sidearms and riot launchers use ammunition bought or crafted (slugs, baton rounds, gas shells, flares). They are support tools: low damage, strong utility (baton rounds do Integrity and Stance damage at range; gas shells build Toxin). Thrown items: firebombs, shock pucks, caustic flasks, lures, chalk markers.

## 8. Weapons

### 8.1 Classes

| Class | Primary type | Character |
|---|---|---|
| Batons | Blunt | Fast, low reach, strong guard counters |
| Mauls and rams | Blunt | Slow, hyper-armor, plate-breakers |
| Blades | Slash | Quick, high flesh damage, Bleed |
| Cleavers | Slash / Blunt | Heavy slashing, some plate damage |
| Pikes and catch-poles | Pierce | Reach, can attack from behind a raised shield |
| Hooks and picks | Pierce | Short, high Critical, parry tools |
| Shock gauntlets | Shock / Blunt | Fists, fast build-up, parry drains stamina |
| Thermal lances | Thermal | Charge-fed, softens plate |
| Small, medium and tower shields | Blunt (bash) | See 7.6 |
| Sidearms and launchers | varies | See 7.8 |

Each class has its own moveset. Unique weapons (boss Cores, hidden finds) have unique heavy attacks or Drills. Two weapons of the same class, one per hand, unlock a paired moveset.

### 8.2 Scaling and requirements

Weapons list attribute requirements and scaling grades (S, A, B, C, D, E) for Might, Finesse, Circuit and Instinct. Two-handing counts Might as 1.5 times its value.

### 8.3 Upgrades and tempering

- Standard weapons go +0 to +10 with **Bar stock** (four tiers found progressively higher in the block). Unique weapons go +0 to +5 with **Core slag**.
- **Tempering** changes scaling and damage split: Heavy (Might), Keen (Finesse), Balanced, Galvanic (adds Shock, Circuit), Scorched (adds Thermal, Circuit), Etched (adds Caustic, Instinct), Serrated (adds Bleed build-up), Blunted (converts some damage to Blunt).
- **Drills** are swappable on standard weapons: found as training slates and fitted at a Muster Point.

## 9. Other equipment

- **Undersuit:** the layer beneath the plates. Sets flesh defence and has no weight tiers; three or four exist, each with a passive.
- **Citations:** four slots. Medals and badges with passives (the ring analog). Examples: stamina recovery up while a zone is Exposed; Tally gained from stripped plates; longer parry window but lower health.
- **Belt:** quick items (canisters, throwables, tools), ten slots.
- **Tools:** lamp, pry bar (opens some shortcuts, also a weapon), master tags (keys).

## 10. Checkpoints and hub

**Muster Points** are old Warden duty stations: a locker, a cot, a working light.

Resting at one: refills canisters, repairs worn plates, restores health and Charge, **respawns all standard enemies**, and sets your respawn point. From the menu: level up, split canisters, bolt on or swap plates, fit Drills, travel between lit Muster Points (available from the start; decision logged in section 20).

**The Armory** is the hub, a sealed precinct on the 40th floor. NPCs gather there as you meet them: the Armorer (upgrades, tempering, reforging Wrecked plates), the Quartermaster (shop, stock expands with **Requisition Books**), the Chaplain (levels you up, resets attributes for a rare item), the Cutter (linings, undersuits), and others whose questlines can remove them.

## 11. Death

- You drop all unspent Tally where you died, in a **locker tag** you must touch to reclaim. Die again first and that Tally is gone.
- Plates follow section 6.9.
- No other penalty. No health cap reduction.

## 12. World structure

Halcyon Block is a vertical world. Districts stack and interlock around four lift shafts and a hollow central atrium that lets you see where you have been and where you are going.

| # | District | Floors | Character |
|---|---|---|---|
| 0 | Holding | Sub-basement | Tutorial cells and the first Muster Point |
| 1 | The Undercroft | B1 to 10 | Flooded service levels, pumps, hounds |
| 2 | Night Shift | 11 to 39 | Residential stacks, barricades, residents turned feral |
| 3 | The Armory | 40 | Hub |
| 4 | Assembly | 41 to 80 | Factory floors, loader frames, presses that crush |
| 5 | The Gardens | 81 to 120 | Overgrown hydroponics, spores, Toxin |
| 6 | Chancery | 121 to 170 | Courts and archives, Proctors and their judges |
| 7 | The Furnace | Core shaft | Optional. Thermal hazards, the block's reactor |
| 8 | High Halcyon | 171 to 299 | Executive spires, the elite Wardens still on duty |
| 9 | The Roof | 300 | Final boss |

Level-design rules: each district has two or three Muster Points and at least two shortcuts that open from the far side (shutters, lifts, dropped ladders, a pry-bar door). At least one hidden area per district behind a false panel or a risky drop. Districts 1, 2 and 4 are reachable in any order after Holding; later districts need two **Override Keys** from bosses.

Hazards: presses, steam vents (Thermal), live flooring (Shock), gas pockets, darkness (lamp occupies the off hand or a belt slot), falls.

## 13. Enemies

Factions: **Residents** (unarmored, fast, weak to everything, dangerous in groups), **Wardens** (fully plated humanoids who fight by the same rules as you), **Machines** (hard plates, weak joints, Shock-vulnerable), **Growth** (no plates, regenerating flesh, Thermal-vulnerable).

Vertical-slice roster (district 2):

| Enemy | Plates | Teaches |
|---|---|---|
| Scavenger | none | Basic spacing, group management |
| Line Warden | all five, medium shield | Guard break, zone lock on the Off Arm |
| Catch-pole Warden | light | Reach, punishing thrusts, counter-hits |
| Breacher | heavy, tower shield | Flanking, Blunt versus Slash, stamina management |
| Hound | Head plate | Low attacks, Legs zone |
| Marksman | Head and Torso | Closing distance, line-of-sight breaks |

Bosses (one per district, each a lesson in the plate system):

- **The Turnkey** (Holding): tutorial boss, one enormous Off Arm plate. Break it or go around it.
- **Mother of Pumps** (Undercroft): Growth, no plates. Teaches that your plate-breaker is the wrong tool sometimes.
- **Sergeant-at-Arms Voss and the Shield Wall** (Night Shift): a commander behind four shield-bearers. Strip the wall.
- **Foreman Unit 9** (Assembly): loader frame. Each sheared Arm removes attacks; each sheared Track changes its movement.
- **The Gardener** (Gardens): sheds its own plates on purpose as it grows; gets faster and more fragile by phase.
- **The Bench** (Chancery): three judges, one health bar, each immune until a specific plate on another is gone.
- **Reactor Warden** (Furnace, optional): Thermal. Its plates are always hot; yours will be.
- **Commandant Ilse Harrow** (High Halcyon): a mirror fight. She salvages plates you lose mid-fight and wears them.
- **The Seal** (Roof): final boss.

## 14. NPCs and quests

Six to eight NPCs with questlines advanced by finding them in the world, resolved by player action or inaction, several with outcomes that close a vendor or open a unique item. No quest log; a notes page records what NPCs told you, in their words.

**Hunters:** named hostile Wardens who track the player into specific areas at certain progression points (the offline stand-in for invasions). They drop unique plates.

## 15. New game plus

After the final boss you may start again with level, gear and armory intact. Enemy health, damage and Integrity scale per cycle; cycle 2 onward adds new enemy placements and upgraded Citations.

## 16. Camera and controls

Third-person, over the shoulder, free orbit. Lock-on centres the target and strafes the player around it; zone lock as in 6.6. The camera pulls in near walls, fades geometry that would block the view, and never clips into the player.

| Action | Gamepad | Keyboard and mouse |
|---|---|---|
| Move / camera | Left stick / right stick | WASD / mouse |
| Light / heavy attack | RB / RT | Left click / Shift + left click |
| Guard / parry or Drill | LB / LT | Right click / Ctrl |
| Dodge, sprint (hold) | B | Space |
| Jump | A | F |
| Interact | X | E |
| Use belt item | Y | R |
| Lock on / zone select | R3 / right-stick flick | Q / mouse wheel |
| Swap weapons, belt | D-pad | 1 to 4 |
| Two-hand toggle | Hold Y + RB | T |

All bindings remappable. Gamepad is the reference input.

## 17. Art and audio

- **Look:** heavy industrial armor, matte paint worn to bare metal at the edges, hazard striping, stencilled unit marks. Plates must read as separate objects so damage states are obvious: hairline cracks, then glowing fractures, then a bare undersuit with torn straps.
- **Readability rules:** each zone's state is legible at fighting distance without a HUD. Enemy tells use silhouette first, sound second, light third.
- **HUD:** health, stamina, Charge, canisters, and a small five-zone figure showing your own plate states. Locked target shows the same figure.
- **Audio:** each damage type has a distinct impact on plate and on flesh. A shearing plate is the loudest, most satisfying sound in the game.
- Figures are realistic adult proportions (about 7.5 head-heights), set once in `docs/figures.md` with a reference image before the first generation run. Image prompts describe figures in measurements and materials only (knowledge base rule 23).

## 18. Technical approach

Follows the 3D knowledge base (`C:/Claude Code Projects/3d-game-generation`): `recipe.md` section 11 (real-time variant) and the project-vanguard entry, the closest sibling.

- **Stack:** Vite, TypeScript (strict), plain three.js (no React: a fixed-step action loop does not need it), Vitest, Playwright. HUD and menus are DOM over one canvas.
- **Engine:** a pure `step(state, input)` at a fixed 60 Hz in `src/engine/`, with no DOM or three.js imports. State is plain JSON with the seeded RNG inside it, so a save is the state. Collision is the engine's own (capsules, zone boxes, level walk ground), not a physics library, so the headless sim and the browser agree exactly.
- **Numbers:** every number is a key in `src/data/tuning.json`; the HUD shows only what the engine reports. Tests are named by rule id.
- **Moves as data:** hit windows, invulnerability, hyper-armor and cancel windows are frame ranges on each move in data. Animation clips follow the engine, never the other way round.
- **Saving:** autosave at every Muster Point rest and on quitting to the title, with Continue on the title screen. Storage key `plate-save`.
- **Characters:** made on the owner's PC. Concept images from Flux Studio, each body segment and each plate generated as its own Hunyuan part, fitted to one shared humanoid skeleton by a Blender script, every vertex bound to a single bone, textures packed into one atlas. Plates stay separate objects in the client so they can crack, shear off and be picked up.
- **Animation:** keyed in the Blender rig script (no GPU), exported as clips on the shared skeleton. Layered poses (lean, aim, zone-lock stance) restart from the clip pose every frame.
- **Test hooks:** `advance(seconds)`, `freeze`, an autopilot, and a person-like sim pilot (late reactions, imperfect dodges) that every encounter is balanced against.
- **Automated tests:** rule-id unit tests, a headless duel simulator (weapon class versus plate loadout), end-to-end play through the hooks, and multi-window layout checks for every screen from the first playable.

### Main risks

1. **Animation volume.** Third-person melee needs many clean clips per weapon class, all keyed by script. Mitigation: one skeleton shared by the player and every Warden, three weapon classes in the slice, movesets reused across enemies.
2. **Camera and collision** in tight interiors. Mitigation: build the camera first, against a test corridor, before any content.
3. **Zone hit detection** feeling arbitrary. Mitigation: generous zone colliders, natural arcs that reliably hit their zone, clear hit feedback per zone.
4. **Browser performance.** Mitigation: instanced environment kits, baked lighting, a strict draw-call budget per room.

## 19. Vertical slice

One district (a cut of Night Shift), built to prove the hook.

- Player with full movement, lock-on and zone lock, three weapon classes (baton, maul, blade), medium shield, one sidearm.
- The complete plate system: five zones, three states, Exposed effects, salvage, field-fit, Weld canisters.
- Six enemy types from section 13 and one boss (Voss and the Shield Wall).
- Two Muster Points, two shortcuts, one hidden area.
- Levelling, Tally and plate loss on death, one upgrade tier.

Milestones: **S0** camera, controller and a test corridor. **S1** rules core with tests and a duel simulator. **S2** one enemy, full hit resolution, plate visuals. **S3** the roster and the level. **S4** boss, checkpoints, death loop, HUD. **S5** tuning and playtest build.

## 20. Open decisions

| # | Question | Draft position |
|---|---|---|
| D-1 | Final title | "Plate" is a working title |
| D-2 | Travel between Muster Points from the start, or earned mid-game | From the start |
| D-3 | Does zone lock slow attacks, or is it free | Small speed cost |
| D-4 | Fall damage and lethal drops | Yes, with a visible safe-height rule |

Settled decisions are recorded in `PLAN.md`.
