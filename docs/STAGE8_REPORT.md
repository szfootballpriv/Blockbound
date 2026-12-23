# Stage 8 report — The Nether

**In one paragraph.** Behind an obsidian portal lies a second dimension with land, plants, ores, monsters, buildings and
a progression of its own, from the first portal to netherite armor. It is kept with the world, it can be played alone or
with others on a server, with desktop or touch controls, and players may be in both worlds at the same time.
It has **not** been tried on real phones, on a graphics card or over the internet, and its sounds are few on purpose:
they wait until you say so. Section 14 and 15 list every gap I know of.

## What the words mean here

| Kind of test | What it is |
| --- | --- |
| **Unit** | A piece of the game's code by itself, or the whole game server without a network or a screen |
| **Network** | Real clients without a screen, over real WebSockets, against a real server and a real database |
| **Browser** | The real page in Chromium, driven by mouse, keys or touch. For several players, each has a browser process of their own |
| **Deployed** | Over the internet, on a host: **not done** |

"Implemented" below means it is in the game and at least one of these tests uses it, unless a line says otherwise.
Everything ran on one Linux container with four cores and no graphics card.

## 1. Dimension architecture

- Each dimension of a world is a full game server of its own: land, mobs, dropped items, chests, light, spawning. They
  share the clock, the difficulty and the players' records, and never look into each other.
- A player is in one dimension or on the way, never in two. The land at the far end is loaded before they arrive.
- Single-player and the online server use the same code for this. The networking of Stage 7.5 was not rebuilt.
- Land and changes of each dimension are saved apart; worlds from before Stage 8 open as they were and gain a Nether.
- The overworld's land did not change.

## 2. Portals

Implemented: frames from 2×3 to 21×21 inside, with or without corners; lighting by flint and steel, fire charge or
spreading fire; the wait of 4 seconds (none in creative); one block there is eight here; finding a portal near the goal
or building one, in solid rock or over lava too; the same portal again on the way back; going out when the frame breaks;
mobs, items, experience and riders on their mounts pass through; zombified piglins step out of portals above.
Several people entering at once share one new portal.

## 3. Land and biomes

Caverns between a floor and a ceiling of bedrock, 128 blocks high, over a sea of lava at the usual height; lava falls,
gravel, soul sand, magma, ores by Java's counts. The same seed gives the same land, whatever order chunks are made in.

| Biome | Its own |
| --- | --- |
| Nether Wastes | netherrack, glowstone, quartz and gold; zombified piglins, ghasts, piglins, magma cubes |
| Soul Sand Valley | soul sand and soil, basalt columns, fossils, soul fire, drifting ash and souls; skeletons, ghasts, endermen |
| Crimson Forest | nylium, huge fungi, weeping vines, shroomlights, wart; hoglins, piglins |
| Warped Forest | nylium, huge fungi, twisting vines, sprouts; endermen only |
| Basalt Deltas | broken basalt and blackstone, magma, lava pools, thick ash; magma cubes |

Each has its haze, light and particles.

## 4. Blocks and resources

Everything on your list is in, with Java's hardness, tools, drops and recipes: the netherrack, brick, blackstone, basalt
and soul families with their stairs, slabs and walls, both woods with doors, trapdoors, fences, gates, buttons and
pressure plates, all plants with their growth, quartz blocks, glowstone, magma, crying obsidian, soul torches, skulls.
Bone meal grows huge fungi, nylium and vines. Buttons and plates work the door or trapdoor beside them, without redstone.

## 5. Netherite

Ancient debris (diamond pickaxe, survives explosions, floats in lava) → scrap → ingot → smithing table with an upgrade
template from a bastion → all nine pieces, and horse armor. Upgrades keep enchantments, name and wear. Armor gives
Java's 0.1 knockback resistance a piece, and nothing netherite burns. No trader sells any of it.

**A correction:** I told you earlier that netherite horse armor gives no knockback resistance. It does, 0.1, as in Java.

## 6. Mobs

Ghast, blaze, wither skeleton, zombified piglin, piglin, piglin brute, hoglin, zoglin, strider, magma cube, and the
enderman, which your brief asks for in the warped forest and which now also comes out at night above, as rarely as in
Java. All have models and textures drawn for this game, animations, health, damage, drops, spawning rules and saving.
Among what they do: fireballs that can be hit back, blazes taking off and firing threes, withering, whole groups taking
revenge, piglins minding gold and hunting hoglins, hoglins shunning warped fungus and turning into zoglins above,
striders to saddle and lead over lava, cubes falling apart, endermen carrying blocks. Ender pearls work.

## 7. Structures

- **Fortresses**: bridges on legs, crossings, towers, corridors, stairs, wart gardens, blaze spawners, chests. They are
  one connected building: a test walks from the gate to every part. Wither skeletons and blazes appear only there.
- **Bastions**: treasure hall, housing, hoglin stables and bridge, with piglins, brutes, hoglins, gold and chests.
  They follow Java's four kinds and rules, but **their floor plans are my own**, not copies of Mojang's.
- **Fossils** of bone blocks in soul sand valleys.
- Spacing is Java's, so none overlap. Loot follows the newest version's tables; what the game does not have is left out.
- What a structure holds is made once. Looting, leaving, saving and restarting neither refills nor doubles it.

## 8. Bartering

Piglins take a thrown or handed ingot, look at it for six seconds and throw something back, by the newest table's
weights and amounts. One ingot, one thing, also when they are hit or die over it, or the world is saved meanwhile. They
leave whoever wears gold alone, until gold is mined or a chest opened near them.
The trader's stand-ins for Nether goods are gone.

## 9. Environment

Explosions with Java's rays, shelter and drops; beds blow up; respawn anchors charge, bring back, and blow up above;
magma, soul fire (twice as hot), water that boils away, lava that runs faster and further, fire charges, fire that never
goes out on netherrack. Fire Resistance, Protection, Blast Protection, Feather Falling, Frost Walker and Soul Speed were
checked against these.

## 10. Several players

- Players in different dimensions neither see nor hear nor touch each other, even at the same spot.
- Both see the same mobs, barter, spawner, blast and chest. Two who reach for one stack at once: one gets it.
- Leaving, a cut line and a restart of the server in the Nether, or in the middle of a journey, bring everyone back
  where they were. Tried with the file database and with PostgreSQL.

@@TESTS@@

@@PERF@@

## 13. Bugs found and fixed

- Upper bridges of a fortress stood with their legs on the way of lower ones.
- On a server, the Nether looked for its fortresses in the wrong places, so nothing of theirs would have spawned.
- Two spots in bastions could not be reached on foot.
- The smoke of a spawner was far too thick.
- One click could place or break two blocks.
- Water did not wash webs away around one's head, and the bot now uses both webs and water in a fight.
- A forest from another world stood in the PvP arena; Create World sometimes did nothing.
- Hits on a block from inside another one struck the far side.

**Also added at your request:** netherite, full enchantments (never Thorns), Java's knockback and splash potions for PvP
kits, and the Skins screen: draw your own or bring one in as a PNG; others online see it.

## 14. Known limitations

- **Sound:** new mobs have no voices; portals, anchors, spawners and bartering are silent; explosions borrow the crack of
  lightning. All this waits for the sound work.
- Bubble columns over magma and soul sand are missing, and explosions do not push arrows.
- Skulls turn in four directions instead of sixteen; gates between walls are not lowered.
- Falling blocks and potion clouds do not pass portals; very fast arrows only sometimes do.
- Someone who logs in while standing in a portal has to step out of it first.
- Piglins do not dance; Soul Speed has no particles; nothing comes of an ender pearl but a fall (no endermites).
- Piglins vanish on Peaceful; a carved pumpkin to fool endermen does not exist.
- Bastions can be partly buried in rock, as in Java.
- Skins have no half-clear pixels, and one sees one's own only as an arm, in the inventory and in the profile, for the
  game has no view from behind.

## 15. Not implemented, not verified

**Not implemented:** stripped stems, signs, shelves, lanterns, soul campfires, lodestone and chains; spectral arrows,
armor trims, diamond spears, the bastion's music disc, banner pattern and enchanted golden apple (all left out of loot
and barter); dried ghasts. The fishing rod does not exist, so a warped fungus on a stick is made with sticks and string.
Phantom membranes, dragon's breath and melons still come from the trader, for the game has no other source yet.

**Not verified:** real phones and tablets, a real graphics card, Safari and Firefox, and play over the internet.

**Not begun**, as you asked: the End, redstone, commands, Stage 8.5 and the later minigames.
