# Stage 8.5, Part 1: Nether completion

What Stage 8 left out, what became of each item, and what was tested. Part 2 (sound) was only begun once this was done.
Numbers of enchantments, loot, damage and the like come from the data of Minecraft Java Edition 26.4.1; every texture and
model is our own.

## 1. Built in this stage

**Wood, signs and shelves.** Stripped logs and wood of every kind, crimson and warped stems and hyphae included. Signs and
hanging signs of every wood (standing in 16 directions, on walls, under blocks, on chains), text on both sides, dyed and
glowing, waxed with honeycomb, edited on screen. Shelves of every wood that hold three stacks and show them.

**Light, metal and stone.** Lanterns and soul lanterns, chains in three directions, campfires and soul campfires that cook
four things and hurt whoever stands in them, lodestones and lodestone compasses that work between dimensions, carved
pumpkins and jack o'lanterns (one on the head fools endermen), wither skeleton skulls in 16 directions, gates lowered between
walls, mossy and cracked stone bricks, weighted pressure plates.

**Treasure.** Spectral arrows with a glowing outline, enchanted golden apples, armor trims (the Nether's two
patterns, Rib and Snout, with their templates and nine materials), spears of the game's six
tool tiers with charge and lunge, the bastion's music disc and the jukebox, banners, the loom
and patterns, the snout pattern among them. All are back in the loot and barter tables that had left them out.

**Creatures.** Dried ghasts, ghastlings and happy ghasts (harness, four riders, a platform to stand on); phantoms; endermites
from ender pearls; piglins that dance after a won hunt; piglins and hoglins stay on Peaceful, as they do since 26.2.

**Fishing.** Rod, bobber, bites, three kinds of catch, Lure and Luck of the Sea; hooks pull things and creatures. The warped
fungus on a stick is now made with a real rod. Melons and pumpkins grow, phantoms drop their membranes, and the trader's
stand-ins for both are gone.

**World and travel.** Bubble columns over soul sand and magma, underwater magma, ruined portals in both dimensions (new worlds),
falling blocks and potion clouds through portals, fast arrows that no longer skip them, logging in while standing in one,
riders and passengers together, explosions that push arrows, items and orbs, Soul Speed's particles.

**Asked for along the way**
- **Key binds**: all 27 actions can be put on any key or mouse button, with clashes marked and a reset for each.
  Number keys, offhand and drop keys now also work over inventory slots.
- **Slowness while eating, drinking, drawing or loading**: found and fixed. Java slows you to a fifth but lets a sprint
  you were already in go on; the game used to end it.
- **Knockback**: measured against Java (section 4). The formula was already right. What was too much was the ready-made
  "Full" kit, which put Knockback II on the sword; it is now a choice of its own, off by default.
- **Enchantments on hover**: the kit editor and the match setup now show everything that is on an item, as the inventory did.

## 2. Already there, and checked again

Portals (frames, lighting, linking, cooldown, safe landing), separation of the dimensions, five biomes and their features,
fossils, quartz, Nether gold and debris, smithing and netherite, all Stage 8 creatures, bartering, fortresses and bastions
with their loot and spawners, respawn anchors, beds that explode, water that evaporates, magma, fire and soul fire.

## 3. What remains, and why

| Item | Decision | Reason |
| --- | --- | --- |
| Voices and sounds of the Nether | Part 2 | It is what Part 2 is for |
| Dragon's breath from its real source | Later: the End | Only the dragon gives it. The wandering trader sells it until then |
| Shelves joined up by a signal | Later: redstone | The rest of the shelf works |
| The other 16 armor trims, amethyst and resin for them | Later: their structures | Each comes from a structure the game does not have (villages, ancient cities, the End and so on) |
| Copper spears | Later: copper tools | The game has no copper tools or armor yet |
| Bells | Later: villages | They belong to villages, which the game does not have |
| Nautilus shells, conduits | Later: ocean content | Fishing gives its other treasure |
| Carrot on a stick | Later: riding of pigs | Not a Nether item; pigs cannot be ridden |
| Iron bars | Later: block expansion | Overworld building block; bastions use chains, which exist |
| Water inside lanterns, chains, signs and walls | Later: general waterlogging | One of these under water leaves a dry cell. It needs the fluid system reworked for all blocks |
| View from behind (F5) | Later: camera | Not a Nether feature |
| Half-clear pixels in skins | Later: with the camera | Seen only on other players' outer layer |
| Patterns on a banner held in the hand | Later: texture pass | It shows its plain cloth; placed ones show everything |
| Bastions partly in rock | Kept | So in Java |
| Ruined portals in worlds made before this stage | Kept | Old worlds keep the generator they were made with, so that new land fits the old |
| Clouds through portals | Not certain | They are carried through; whether Java does so was not confirmed |

## 4. Knockback, measured

Someone standing still on flat ground is hit once. Blocks thrown, from the game's own physics; each agrees with a separate
calculation of Java's motion to within a thousandth of a block.

| Armor | Plain hit | Sprint hit | Sprint hit with Knockback II |
| --- | --- | --- | --- |
| None, leather, gold, chainmail, iron, diamond | 1.99 | 3.62 | |
| Full netherite | 1.03 | 2.17 | 5.27 |

Only netherite resists, 10% for each piece, in Java and here. The last column is what the "Full" kit used to give.

## 5. Tests

Run on commit `b44926f`, in this order, after the last change to Part 1.

| Tests | Result |
| --- | --- |
| Unit | 1,308 of 1,308 passed (90 files) |
| Network (real servers, sockets and databases) | 81 of 81 passed (16 files) |
| Browser, online play, two pages | 35 of 35 passed |
| Browser, desktop | 19 of 19 passed |
| Browser, phone emulation | 23 of 23 passed |
| Every browser spec, at the end of the stage | 153 run: 150 passed at first, 3 after their tests were corrected (causes in the Part 2 report) |
| Type checks and builds (page and server) | clean |

The browser is headless Chromium, which draws in software; the phone is one that Chromium imitates. These browser runs cover
Part 1 and what it touches. The remaining browser specs were run on an earlier commit of this stage (`1c149e9`) and passed,
apart from the one failure listed below; all of them run again on the finished stage.

## 6. What failed, and what it was

- **Text typed on a sign was never kept**: one field of the message overwrote its type. Fixed.
- **Tapping a log with an axe hit it instead of stripping it** (phones). A tap now uses an item that works on the block.
- **Items, orbs and arrows stood still on screen while they moved on the server**, since Stage 3. Fixed.
- **Text on straight signs was hidden** inside the board. Fixed.
- **Creatures holding an item could freeze.** Fixed.
- **`structures.spec` counted eleven piglins after loading where there had been eight**: three were wild ones that had come
  near. The bastion's own eight were identical. The test now compares those.
- **An arrow in the online test hit a player at once**: a mistake in the test, which put it inside them.

## 7. Not tested

Real phones and tablets, a real graphics card, Safari and Firefox, play over the internet.
