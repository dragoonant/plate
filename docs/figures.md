# Figures

How Plate's characters are made, and the style every new one follows. Decided by the owner (evilgouki) on 2026-12-25:
realistic adult proportions, about 7.5 head-heights, matte painted armour over a dark undersuit.

## Style
- **Proportions:** an adult about 1.85 m tall and 7.5 head-heights. The head is about 13% of the height, shoulders
  about 0.51 m across the armour, legs about half the height. The Breacher is the same figure scaled to 1.1.
- **Materials:** concrete-grey painted steel plate with chipped edges and bare steel at the corners; a matte black
  quilted undersuit; black boots and gloves. One sodium-amber stripe marks the player's kit. Enemy kits are the same
  plates under another paint: oxide red for Wardens, pale grey for the Breacher, each kind from `query.look`.
- **Finish:** matte, worn, wordless and unmarked. Nothing glows.
- **Residents (scavengers):** no plate. A tan cloth head wrap, goggles and a dust mask over a brown undersuit, and a
  length of pipe.
- **Hounds:** a lean guard dog about 0.7 m at the shoulder with one steel skull plate.

## How a figure is built
A figure is not one mesh. It is a hierarchy of joints (`src/client/figure.ts`) with one rigid part on each bone:

| Bone | Under-layer | Plate (zone) |
|---|---|---|
| Head | `head` (or `scavhead`) | `helm` (Head) |
| Spine | `torso` | `cuirass` (Torso) |
| Shoulder | limb | `pauldron` (Lead Arm, Off Arm) |
| Elbow | `forearm` | `vambrace` (Lead Arm, Off Arm) |
| Hip | limb | `cuisse` (Legs) |
| Knee | `boot` | `greave` (Legs) |
| Lead hand | `baton`, `blade`, `maul`, `catchpole`, `thrower` | |
| Off forearm | `shield`, `towershield` | |

Because every plate is its own mesh on its own bone, a plate can crack (a dark crack sheet is laid over it) and shear
(the mesh leaves the body and lies in the world as a pickup). The poses in `figure.ts` are the animation: each move
keys the joints, so one skeleton serves the player and every enforcer kind.

## How a part is made
1. A prompt per part in `tools/models/parts.json` (enemy parts in `parts-enemies.json`), written in plain
   measurements and materials. The banned figure words in the global instructions are never used.
2. `node tools/models/gen-concepts.mjs` asks the local Flux Studio for four candidates per part; a contact sheet is
   saved beside them and one is picked.
3. `node tools/models/hunyuan-queue.mjs <id>:<pick>:<triangles>` sends the pick to the local Hunyuan Studio, one job
   at a time, and saves the textured model.
4. The model is copied to `public/models/`, `npm run models:optimize` compresses it, and the part is listed in
   `src/data/parts.json` (with an alignment hint for long thin things).
5. `?gallery` shows every part on a wall chart; `?gallery=figure` shows the assembled figure, with `&pose=`,
   `&weapon=`, `&bare=` and `&cracked=` to check poses and plate states, and `&kind=<enemy kind>` to dress it from
   that enemy's own kit.

A part that fails to load leaves its stand-in box, so a missing model never breaks the game; the gallery marks it
`(failed)`.

## Budgets
About 2,000 to 8,000 triangles per part and one texture of 512 or 1,024 px. A whole enforcer is about 45,000
triangles. Phones draw at most about a dozen figures at once in the slice.

## Runs
| Date | Parts | Notes |
|---|---|---|
| 2026-12-25 | `helm`, `cuirass`, `pauldron`, `vambrace`, `cuisse`, `greave`, `head`, `torso`, `forearm`, `boot`, `baton`, `maul`, `blade`, `shield`, `dummy` | 15 jobs, about 5 minutes each, none failed. One out-of-memory error on `torso` because the image studio still held the GPU; freeing it and retrying worked. |
| 2026-12-25 | `hound`, `houndplate`, `scavhead`, `catchpole`, `thrower`, `towershield` | 6 jobs, none failed. |

All 21 parts together are 69,000 triangles; the largest is the cuirass at 8,000 (spec FIG-2 limits: 12,000 a part,
90,000 in all).

## Not judged by the owner yet
Every part was picked from four candidates and checked in the gallery and in play by the build, not by the owner.
Things worth a look: the blade is very pale; the hound's skull plate sits a little large; held weapons are carried
across the body at the hip when idle.
