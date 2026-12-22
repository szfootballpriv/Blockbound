# Stage 7 report — XP, Enchanting & Brewing

Everything ran in this repository's own test setup: headless Chromium with
software rendering on a cloud Linux container with four processor cores. **No
real graphics card, phone or tablet was used**, and no person fought the bot in
these tests: scripted players and other bots did. The rules follow Java Edition's
newest release at the time, 26.4.1.

What the words mean here: *tested* has an automated test that passes; *partly*
says what is missing; *missing* is not in the game.

## 1. Experience — implemented, tested

- **Orbs** fall, roll, fly to a player within 8 blocks, are taken one at a time, and
  fade after 5 minutes. Eleven sizes, as in Java. Like ones merge into one without
  losing a point.
- **Sources:** monsters, animals and babies (only if a player had a hand in it);
  coal, diamond, emerald, lapis and redstone ore; smelting, paid when the output is
  taken; breeding; trading; bottles o' enchanting; the grindstone.
- **Levels** cost what Java's do: 7 points for the first, 1395 for thirty.
- **Death** leaves 7 points a level, at most 100. Dying and saving on the death
  screen brings nothing back.
- **Saving:** levels, progress and score come back; orbs wait in their chunk while it
  is unloaded and return once.
- The bar and number above the hotbar, a sound for each orb and one every five
  levels.

## 2. Enchanting table — implemented, tested

- Crafted, placed, broken and saved like any block. The book turns to whoever
  comes near and opens; letters fly from the shelves.
- Bookshelves count two blocks out, with nothing in between; fifteen give the most.
- Three offers from the item, its material, the shelves and the player's seed.
  Costs 1 to 3 levels and as much lapis. Taking the item out, or closing the table,
  does not bring other offers.
- Never offers curses, treasure, what does not fit, or two that exclude each other.

## 3. Enchantments — 31 implemented, each tested in play

| For | Enchantments |
| --- | --- |
| Swords and axes | Sharpness, Smite, Bane of Arthropods, Knockback, Fire Aspect, Looting, Sweeping Edge |
| Tools | Efficiency, Fortune, Silk Touch, Unbreaking |
| Armor | Protection, Fire, Blast and Projectile Protection, Thorns, Feather Falling, Respiration, Aqua Affinity, Depth Strider, Frost Walker |
| Bows | Power, Punch, Flame, Infinity |
| Crossbows | Quick Charge, Multishot, Piercing |
| Anything that fits | Mending, Curse of Binding, Curse of Vanishing |

Highest levels, costs, weights and what excludes what are Java's. They act for
players, the bot and mobs alike.

**Partly:** Blast Protection is calculated and tested as a formula, but nothing in the
game explodes yet.

## 4. Anvil and grindstone — implemented, tested

- **Anvil:** repairs with material (a quarter each), joins two of a kind, joins
  enchantments, takes books, names things. Costs, the price that doubles with each
  use, and the limit of 39 levels are Java's. The result is shown before it is
  paid for. It wears out 12 times in 100, in three states, and falls on whoever is
  under it.
- **Grindstone:** takes off everything but curses, joins two worn things with 5% on
  top, and gives part of the experience back.
- Sixty rounds of enchanting and grinding never gave back what they had cost.

## 5. Brewing — implemented, tested

- Stand with three bottles, one ingredient and blaze powder: 20 brews a piece, 20
  seconds a brew. It goes on with the screen closed and after its chunk was saved.
  The bottles stand in the block as they are.
- **247 brews**, each compared with Java's own recipe data. All seventeen
  ingredients of the brief are in. Java's other 45 belong to the potions of wind
  charging, weaving, oozing and infestation, which are **missing**, like the mobs and
  blocks they need.
- Nothing is brewed that Java does not brew.

## 6. Potions, effects and combat — implemented, tested

- 42 potions, each to drink, to throw and to linger.
- 26 effects: the 24 that last and the two instant ones. All of the brief are in, and
  each does what it says in play.
- A stronger effect hides a longer weaker one, which comes back afterwards.
- Icons with their time in the corner, and names and times in the inventory. Milk
  clears them; they are saved with the player.
- Splash potions weaken with distance and pass armor as in Java. Clouds hang for
  30 seconds and shrink with each one they take hold of. The undead are hurt by
  healing and healed by harming.
- **Against the bot:** kits have enchantments (none, light, strong, maximum), healing
  potions, drinks and potions to throw, and a new preset, Potions. The bot gets your
  kit and nothing else. It heals when low, drinks before the fight, throws what
  harms you, and takes the time to open its inventory and refill its hotbar.
- **Levels still rank:** Normal beat Easy 6–0, Hard beat Normal 6–0, Expert beat Hard
  12–4 with everything and 13–1 with potions.

## 7. Items, inventory and saving — tested

- Four runs of 4,000 random clicks, drops, renames and hand swaps over all four
  stations: no thing was made, lost or changed.
- Enchantments, names, wear and repair cost stay through a chest, the ground, an
  unloaded chunk, death and a save.
- Everything is in the creative inventory; a search finds every level of every book.
- **In the world:** librarians, with a lectern to work at, sell enchanted books;
  weaponsmiths, toolsmiths and armorers sell enchanted goods; zombies and
  skeletons may wear them.
- Nether wart, blaze rods, ghast tears, soul sand, phantom membranes and dragon
  breath come from the wandering trader. **This is not in Java**: it stands in until
  there is a Nether and an End, so that brewing can be done in survival.

## 8. Tests on desktop and mobile

@TESTS@

"Mobile" is Chromium imitating a Pixel 7 with touch, not a real phone.

## 9. Performance

@PERF@

## 10. Bugs found and fixed

**In what was there before**

| Fault | Now |
| --- | --- |
| Arrows could be drawn black: their shader missed a value | Fixed |
| A click that missed blocked every click for half a second, so fast clicking hardly worked | As in Java, letting go of the button ends that. Every click swings; one in half a second lands, for about a fifth of the damage |

**Made and found during this stage**

| Fault | Now |
| --- | --- |
| Two brews for Luck that Java does not have | Removed; the whole list is compared with Java's data |
| "Everything" with the highest enchantments made fights that hardly ended | That preset uses strong ones |
| The bot threw away its flint and steel to make room for potions before using it | It gives up empty bottles and such instead |
| Effect icons sat 3 pixels low; their times overlapped on narrow screens | Fixed |
| The anvil's name field was too big on phones | Fixed |
| In the kit editor a long name made the panel wider and moved the slots from under the pointer | Long names wrap |
| On a phone, a tap with a potion to throw hit whoever stood in front instead | The item button throws it, and eggs and snowballs too |
| In the creative inventory each slot named its item twice, so tools that look for an item found two | Fixed |

**Older tests that were changed, and why:** one now switches monsters off, because
one woke the sleepers it was watching; one allows a witch among night monsters, which was
always possible; the trader test knows its new goods; the name tag test names its tag
at the anvil, since that is now the way; the kit test counts potions too; the test that compares textures now empties the bee nests, because a bee had flown into one of its pictures. No limit was
loosened to get a pass.

## 11. Limitations

- Haste, Health Boost, Luck and Bad Luck work, but nothing in survival gives them:
  Java's sources are beacons, commands and loot that this game does not have.
- No enchanted golden apples, tipped arrows, or enchantments for equipment that is
  not in the game (tridents, maces, spears, fishing rods), as the brief asked.
- Soul Speed and Swift Sneak are missing. They come from places the game lacks.
- There are no melon plants, so melon slices come from the wandering trader.
- The lectern is a work block and holds no book. Its recipe, and the grindstone's,
  use planks and stone where Java uses slabs, which the game does not have.
- Potions, crossbow bolts and stations use existing or small synthesized sounds.

## 12. Not verified

- Real phones, tablets, graphics cards and other browsers than Chromium.
- How potions and enchantments feel to a person fighting the bot.
