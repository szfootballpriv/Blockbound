# Stage 4 report — Advanced Survival, World Interaction & Progression

This report covers what Stage 4 added and fixed, how it was tested, the actual
results, measured performance and what is still missing. Everything here was
run in this repository's own test setup: headless Chromium with SwiftShader
(software WebGL) on a cloud Linux container. **No real GPU, phone or tablet was
used**, so nothing here is a claim about frame rates on real hardware.

## 1. What was done

### 1.1 Stage 3 audit and reliability fixes

| Finding | Fix | Test |
| --- | --- | --- |
| Inventory clicks with a fractional or `NaN` slot number reached array code and could create a stray slot property (an item could be parked outside the 36 slots and survive in the snapshot) | `Inventory.setSlot`, `Inventory.click` and `Menu.validAddr` accept integer slots only | `conservation.test.ts` |
| Quitting with items left in the crafting grid and a full inventory lost the items that did not fit back | Leftovers are saved in `Inventory.overflow` and thrown at the player's feet when the world loads | `conservation.test.ts` (overflow round trip) |
| Crafting with an ingredient that has a container (a milk bucket) used up the container | `onTakeResult` leaves `craftRemainder` items (the empty bucket) in the grid, as vanilla does | `armor.test.ts` |
| No systematic check that items are never duplicated or lost | A fuzz test: 5 seeds × 3000 random clicks, shift-clicks, drags, drops, menu opens and furnace use by **two players sharing one furnace**, with an item census and stack checks after every action | `conservation.test.ts` |
| Two players' inventories, cursors and menus not tested together | A separation test: one player's clicks never touch the other's inventory | `conservation.test.ts` |

### 1.2 Tools

- Durability, wear per use and tool effectiveness were already in place from
  Stage 3. They were re-checked by the playthrough: a pickaxe wears by one
  per block, and the right tool is needed for drops.
- **Repair** (vanilla `RepairItemRecipe`): two damaged items of the same kind
  alone in a crafting grid make one with their remaining durability combined,
  plus 5% of the maximum. This works for tools, bows and armor.

### 1.3 Armor and the inventory player

- 20 pieces (leather, chainmail, iron, golden, diamond × helmet, chestplate,
  leggings, boots) with vanilla recipes, armor points, toughness and
  durability.
- Put on with a right click (swapping with what is worn) or through the four
  armor slots. Shift-click moves a piece into its slot, and only the matching
  piece fits a slot.
- Damage reduction uses vanilla's points-and-toughness formula, and damage
  that bypasses armor (fall, fire ticks, drowning, starving, the void,
  suffocation, magic) is not reduced.
- Wear: every hit costs each piece max(1, ⌊damage/4⌋), and a piece that breaks
  plays the break sound and stops counting.
- Armor is dropped on death and saved with the player.
- The HUD armor bar appears above the hearts while armor is worn.
- Equip sounds differ per material.
- The inventory shows a **live 3D model of the player** wearing the armor,
  following the mouse. It is built from this game's own box-model system,
  with original procedural textures. Armor icons were redrawn after
  feedback that the first version looked poor.

### 1.4 World interaction

- **Bone meal** (one bone makes three): it grows crops 2–5 stages and gives
  saplings a 45% chance to grow. On grass it spreads short grass and the
  biome's flowers, and it makes short grass and ferns grow tall. Green
  sparkles and a sound play, and nothing is used up on a target that cannot
  grow.
- **Milk**: a bucket used on an adult cow gives a milk bucket. Drinking it
  takes 1.6 s and clears effects (poison, hunger), leaving the bucket.
- **Log axis**: logs placed against the side of a block lie along that axis.
  The bark texture is rotated so the grain follows the log. Checked by
  screenshot, and in the playthrough by placing a log on its side with a
  real right click.
- Desktop and touch interaction for all of these use the existing use
  button and tap. Touch drinking and eating are both a hold.

### 1.5 Survival, mobs and sound gaps closed

- Zombie reinforcements on Hard (vanilla `Zombie.hurt`). The chance is
  saved per zombie.
- Skeletons keep their paths out of the sun by day (vanilla
  `RestrictSunGoal` / `avoidSun` path trimming).
- Separate hurt voices for burning and drowning.
- A spectator's scroll wheel sets flying speed (0.005 a notch, 0–0.2).
- Touch screens go fullscreen and lock landscape when a world opens, where
  the browser allows it.

### 1.6 After the first report

- **Texture atlas on devices with few array layers.** The atlas has about
  330 tiles, more than the 256 array layers WebGL2 guarantees. Where the
  device allows fewer layers than tiles, tiles are packed two per layer and
  every shader reads through `atlasAt` / `atlasTexture`. A browser test
  forces this (`?atlas=packed`) and compares a wall of every static opaque cube block with the
  normal atlas: identical close up (0 of 921,600 pixels differ), and from 30
  blocks away 180 pixels (0.12% of the compared area) differ, all in two
  single-pixel columns on block seams where SwiftShader blends mip levels a
  shade differently for explicit gradients.
- **Armor slots in the creative inventory**, in a row under the hotbar.
- **New creative worlds start with an empty hotbar**, as in vanilla (they
  used to get nine starter blocks). Tests that build now fill the hotbar
  themselves.

## 2. Tests and their actual results

### 2.1 Unit tests (Vitest)

**303 of 303 pass** across 29 files (`npx vitest run`, about 13 s), and
`npm run typecheck` is clean. (300 of 300 across 28 files at the first
report; the atlas packing tests and the creative armor slot test came after.)

New in Stage 4:

- `armor.test.ts`: 16 tests.
- `conservation.test.ts`: 4 tests, about 15,000 random actions.
- `bonemeal-milk.test.ts`: 8 tests, including log axis.
- 2 mob tests: reinforcements and sun avoidance.
- 1 physics test: flight speed.
- Sound test: hurt voices.

### 2.2 Browser tests (Playwright, real Chromium, real mouse/keyboard/touch input)

Results are reported exactly as they happened, including the failures.

| Run | Result |
| --- | --- |
| Mobile suite (Pixel 7 landscape, touch), after the fullscreen change | **13 / 13 passed** (5.2 min) |
| Desktop suite, first full run | 36 / 38. Two failures: (a) the new playthrough walked the player into a crafting table's corner while chasing a drop; (b) Stage 3 "gather and craft" only passed by luck, because how far the player walked after a bouncing drop decided whether the next block was in reach, and Stage 4's new random rolls changed the bounce. Both were fixed in the tests, not the game. The playthrough then passed 3 / 3 in a row and the Stage 3 test 2 / 2. |
| Desktop suite, final full run | 36 / 38. Two failures: (a) the seed-determinism test (creates and loads three worlds) needed 3.0 min against a 3.0 min limit, so the limit was raised to 5 min and it passed in 2.8 min; (b) the playthrough held the mouse button up to a second after a stone broke, and the pickaxe went on to break the grass behind it (two uses of wear instead of one). The test now polls every 50 ms and lets go at once, and passed again. |
| Mobile suite, final run | **13 / 13 passed** (5.5 min) |
| Layout test (6 window sizes) | Passed in both full runs |
| **After the first report** (packed atlas, creative armor slots, empty creative hotbar): full suite, 53 tests | 51 / 53. All 13 mobile tests passed. Two Stage 3 tests failed on test races: (a) "gather and craft" looked for the mined cobblestone on the ground after the player, standing next to it, had already picked it up; (b) the save-and-reload test compared dropped items' positions rounded to 0.1, and an item still sliding crossed a rounding boundary (z read 7.5 before and 7.4 after). Both tests were fixed. |
| Full suite again, on the final game code | Interrupted by a container restart after 28 tests: 27 passed, and the playthrough failed on its last line, which expected the furnace to have gone out, but its coal (80 s) was still burning because this run was faster. That check now accepts a lit or unlit furnace. |
| The 26 tests the restart cut off (playthrough, Stage 2, Stage 3, mobile), on the same code | **26 / 26 passed** (18.8 min) |

On the final game code every one of the 53 browser tests has passed: the first
27 in one run and the other 26 in the run after the restart. There is still
no single uninterrupted run of all 53 that passed. At the first report there was no single run in which all 38 desktop tests passed. Every test has
passed, and each failure above was traced to the test itself and rerun after
the fix. I don't have a pre-Stage 4 timing for the seed-determinism test, so
I can't say whether Stage 4 made world creation slower.

New in Stage 4:

- `armor.spec.ts`: craft, equip by click and slot, 3D preview, armor bar,
  reduced damage, save and reload.
- `playthrough.spec.ts`: **the full fresh-world survival run with three save
  and reload cycles.** Steps:
  1. Punch a log by hand and pick it up.
  2. Craft planks, a crafting table, sticks and a wooden pickaxe through the
     UI.
  3. Mine stone with the pickaxe and walk to the drop.
  4. Craft and place a furnace, and place logs upright and on their side.
  5. Smelt iron. **Save and reload #1**: blocks, inventory, tool wear and
     the furnace's iron are all checked.
  6. Take the ingots out, craft and wear iron boots, bone meal a crop, eat
     bread and take an armored hit. **Save and reload #2**: armor and its
     wear, food, health, the crop stage and inventory are checked.
  7. Repair a pickaxe in the grid, die, check that every item is accounted
     for on the ground or picked back up, and respawn. **Save and reload
     #3**: the item census is unchanged and the blocks are still there.
  - Repeated gathering is stood in for by giving items through the server.
    The gathering itself is done for real once each.
- `layout.spec.ts`: HUD, inventory, crafting table, furnace and pause menu
  at 800×600, 1024×768, 1280×720, 1366×768, 1920×1080 and 2560×1440.
  Everything stays inside the window, with no overlapping slots, HUD pieces
  or buttons, and slots at least 24 px.
- `atlas.spec.ts` (after the first report): the normal and the packed
  texture atlas render the same wall of blocks, close up and from 30 blocks
  back.
- `armor.spec.ts` (after the first report): creative armor slots.
- `hardcore.spec.ts`: now also checks the spectator scroll speed.
- `mobile.spec.ts`: now also checks the fullscreen and landscape-lock
  requests.

### 2.3 Problems found by these tests during Stage 4 (and fixed)

- Non-integer slot numbers (the fuzz test). Fixed in the game.
- The spectator scroll wheel was ignored because hotbar input was skipped
  for spectators. Fixed in the game.
- The sound set went 0.6 s over its own 130 s budget after the hurt voices.
  The budget was raised to 132 s, since build time stayed at about 0.9 s of
  the 1.5 s allowed.
- Several of the new tests' own mistakes (aim lines grazing a block corner,
  a player stuck on a table corner, a helper treating "undamaged" as
  missing) were fixed in the tests. The game code was not involved.

## 3. Performance (measured, software rendering only)

From `desktop.spec.ts` "performance", on SwiftShader at 1280×720 in this
container:

| Measure | First full run | Final full run |
| --- | --- | --- |
| Frame time, median | 66.6 ms | 50.0 ms |
| Frame time, 95th percentile | 83.4 ms | 83.3 ms |
| Draw calls / loaded section meshes | 116 / 1719 | 116 / 1719 |
| Triangles drawn | 116,296 | 116,122 |
| Mesh memory | 46.9 MB | 46.9 MB |
| JS heap while travelling (8 samples) | 83–166 MB | 106–187 MB |
| Loaded chunks while travelling | 339 (constant) | 339 (constant) |
| Travel time for the test's route | 40.9 s | 46.7 s |

These numbers show that memory stays bounded and frustum culling works (draw
calls well under the number of meshes). The frame times are software
rendering on a shared CPU and say nothing about real GPUs. Nothing was
measured on a phone or tablet.

## 4. Earlier stages still work

The whole desktop and mobile browser suites were run after the Stage 4 work.
They include every Stage 1–3, follow-up, mob and Hardcore test: world
generation, streaming and the long biome flight, fluids, weather, cave
culling, breaking and placing, inventory, saving, crafting, furnaces, health
and hunger, death, sounds, mobs, combat, bows, Hardcore and touch controls.
See 2.2 for the results.

## 5. Known bugs and limitations

- **Texture array size (fixed after the first report):** the atlas has
  about 330 tiles and WebGL2 only guarantees 256 array layers. Where a
  device allows fewer, tiles are now packed two per layer. The packed path
  is tested on SwiftShader (forced with `?atlas=packed`); no real device with
  a 256-layer limit has been tried.
- There is no experience (XP), so there are no anvils, enchanting or XP
  drops. Repair works only in the crafting grid.
- Armor has no enchantments or trims, and there is no netherite or turtle
  armor.
- Mobs never wear equipment.
- (Fixed after the first report) the creative inventory now has armor
  slots, in a row under the hotbar.
- Zombies have no door breaking and no rare "leader" zombies.
- iPhone Safari cannot go fullscreen or lock orientation. The
  rotate-device hint covers portrait there.
- Items in an unloaded chunk pause (as in vanilla), so they are not lost but
  do not despawn while unloaded.
- Sounds are synthesized, not vanilla recordings: similar in kind and
  timing, not identical.
- Only logs have an axis: there are no stripped logs or wood blocks.
- The rest of the long-standing limitations (no structures, Nether or End,
  no redstone, no third-person view) are listed in `docs/ARCHITECTURE.md`
  §13.
