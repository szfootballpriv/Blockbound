# Stage 12: Advanced World Generation, Caves and Exploration

**Read this first.** All browser tests ran in headless Chromium on a computer without a graphics card. They show that things work and what is on the screen;
they say nothing about the frame rate on your own devices. No real phone, no real controller, no Safari and no connection over the real internet was used: the phone was imitated, and the online tests ran on one computer.
**I cannot hear.** Sounds were checked for being there, being licensed and being played; no human has listened to the new ones.
**BLOCKBOUND does not yet hold everything Java has.** What is missing is listed by name in [PARITY.md](PARITY.md), and the numbers are in section 2.
All shapes of buildings, all models and all textures are our own. Numbers come from the game data of Java 26.4.1 where they are data; where they had to be remembered, found elsewhere or chosen, section 3 says so.

## 1. What is there

### The land (new worlds only)

- **Java's own shape.** Climate, height, hills, rivers and surface follow Java's own data and sums, up to y 320 and down to bedrock at −64. The climate was compared with Java's at 54,000 places and agrees within rounding.
- **All 68 biomes**: 52 on the surface, the cave biomes, the Nether's five and the End's. Every one on the surface was looked for and checked for what belongs in it.
- **Underground:** deepslate below 0, giant caverns, long winding and thin caves, ravines, pillars, underground lakes and rivers, lava lakes deep down, ore veins of copper and iron, ore heights as in Java.
- **Cave biomes:** lush caves (moss, azalea, glow berries, dripleaf, spore blossoms, clay pools, axolotls), dripstone caves, sulfur caves with green springs, ice caves, and the deep dark with sculk, veins, sensors, shriekers, catalysts and the warden. They are where Java's climate puts them, and colour the water and the haze.
- **Amethyst geodes:** smooth basalt, calcite, amethyst, budding amethyst, three sizes of buds and clusters that grow, chime and give shards; a budding block cannot be taken home.
- **Seas:** coral reefs in five colours, kelp, sea pickles, icebergs.
- **Structures** stand in the biomes Java gives them, now with abandoned camps. In hilly land they look up to 40 blocks aside for level ground.
- The new land takes about as long to make as the land before it (section 7).

### Blocks, plants and woods

- **Five new woods:** cherry, pale oak, mangrove, poplar, bamboo, and what each needs: planks, stairs, slabs, doors, signs, shelves and the rest.
- Pale moss, resin, eyeblossoms, leaf litter, wildflowers, bushes, dripleaves, hanging roots, powder snow with leather boots to walk on it, flowering azalea, mycelium, mud, froglights, sulfur and cinnabar with their building blocks, glow lichen.
- **Pointed dripstone** drips water into cauldrons, falls, and hurts. **The calibrated sculk sensor** listens for one kind of sound only, set by redstone.
- **Copper tools, spear and armor**; copper chests that turn green and can be waxed.

### Creatures

- **Creeper** (charged by lightning, put off by cats), **the Wither** with its bar, skulls and blast, creaking and its heart, ravager, snow golem, parched, frostbite, camel husk, zombie horse, illusioner, giant.
- **Sulfur cubes** that swallow a block and then bounce, slide, drift or explode after its kind; **copper golems** that sort chests; **allays**; **sniffers** with their eggs and plants; **nautiluses** to tame, armor and ride; mooshrooms.
- **Asked for on the way:** rhino, jaguar (one in fifty is black), anaconda, orca, eagle and a giant blue whale with 300 health. Leopards and cheetahs stand their ground.
- Every biome has Java's list of who lives there, and the wild animals live where they would.

### Brewing

- **Every potion of Java's**: 48 kinds, each to drink, to throw and to linger, and as **tipped arrows**. All 292 brews of Java's are there. New are Infestation, Oozing, Weaving, Wind Charging and Freezing.

### From the stages before, gone over against the brief

Mineshafts, dungeons, strongholds, trial chambers, ancient cities, outposts, fortresses with blaze spawners, bastions with piglins and their gold, End islands, cities, ships, shulkers, chorus and elytra were there since Stages 8, 10 and 11.
Their tests were run again, those of the Overworld in the old land and in the new. Their chests now also hold what they lacked before.

## 2. What is not complete

| | Here | Java 26.4.1 |
| --- | --- | --- |
| Blocks | 1104 | 1311 |
| Items | 1426 | 1686 |
| Creatures and other entities | 128 | 163 |
| Biomes, structures, potions, trims, professions | all | 68, 52, 48, 18, 15 |
| Effects | 38 | 41 |
| Enchantments | 39 | 43 |
| Game rules | 47 | 59 |
| Commands | 51 | 94 |
| Music discs | 13 | 23 |

These numbers count names. That a name is there does not say that every detail of it was compared.

- **The largest gaps:** wooden boats and rafts, tridents, raids and patrols, beacon and conduit, beds in all colours, candles, cake, concrete, glazed terracotta, stained panes, item frames, paintings, armor stands, bundles, cushions, ender chests, crafter, copper lanterns, chains and bars, advancements.
- Chest lids do not move. Cauldrons hold water only, no lava and no snow.
- Glow lichen does not run on across the edge of a chunk. A pale moss carpet set by hand does not climb.
- A music of its own for each biome is not there.
- Bots do not know the new blocks and creatures by name.

## 3. Where it differs from Java

- **Caves** are carved by BLOCKBOUND's own sums under Java's land. The kinds are the same, the caves of a seed are not. So the climate and biomes of a Java seed agree with Java's; heights follow its sums but could not be held against the real game; the caves are others.
- **From memory, with Java's numbers where they are data:** badlands' bands and spires, icebergs, reefs, ice spikes, mega spruces, dripstone clusters, moss patches, fallen trees, boulders.
- **Our own:** the poplar's shape, the layouts of the camps, the forms of the sulfur pools, the strength of the haze in caves, strays in ice caves, where our own wild animals live in the new lands.
- **Not found in any source, chosen:** Freezing lasts 0:45 (long 1:30), its colour, and that leather armor keeps it out; the climate of the dappled forest; some of the frostbite's numbers.
- **Taken from guides or remembered, not from game data:** the sulfur cube's splitting and shears, the frostbite's 24 health, the nautilus's numbers, details of the copper golem and the sniffer, the odds of copper armor on monsters. Copper armor sounds like iron.
- Kept as you asked before: calmer caves, and skeletons weaker than Java's.

## 4. Tests

**Rules, server and network** (vitest, with a real PostgreSQL): 201 files, 2927 tests. The full run had 2926 pass; one failed: "generates a chunk quickly" took 25.7 ms against a limit of 25, with three test workers side by side. Run again by itself it passed twice.

**In a real browser** (headless Chromium with software drawing, so a simulated phone and controller, no real devices): 96 groups of tests on desktop and phone sizes. In the full run 90 passed and 6 failed. What it was:

| Group | Cause | What was done |
| --- | --- | --- |
| farm | A mangrove swamp never came to rest: growing plants and loose vines | Put right in the game |
| onlineLobby | A late answer changed the screen after stopping your own server | Put right in the game; the test now makes the answer late on purpose |
| onlineStage12 | The test took a forest on the surface for a cave land | Test corrected |
| animals | The test set the parrot inside a tree top | Test corrected |
| stage2 | The test counted memory not yet swept up; its pond froze in a world that is now snowy | Test corrected; the limit is now 120 MB after a sweep instead of 450 |
| onlineExplore | A key put into a vault was not taken within 20 seconds, in a world chosen at random. The cause is not known | Repeated in 11 more random worlds: the vault took every key in the 10 that got that far. In one the test looked for a dungeon's chest before the land had arrived; it now waits, and passed three times out of three. (495 dungeons were made and looked at: each has a chest; and all 61 vaults of 14 trial chambers can be reached.) |

All of them passed when repeated on the final version, with the groups the last changes touch (companions, new land on desktop and phone, playing online). The other groups were not run again after those last changes.

## 5. Multiplayer and server

The server makes the land and decides everything; the page shows it. Tested with real connections and with two separate browsers:

- **Two players in one new world:** two pieces of land, block for block the same on both screens and on the server, and as the seed has them (up to 2 in 100 may differ, where water had begun to flow). Both are told of the same cave biome and see the same creature in it.
- Village, dungeon chest, trial, vault and maps for two, now in the new land: a chest gives nothing twice, a vault opens once for each.
- **Old servers:** a creative, a survival and an arena server were made by the live server program, once in a file and once in a PostgreSQL database (what yours uses), then opened by this one. Accounts, roles, what was carried, 37 diamonds in a chest and 369,820 blocks each were the same, but for some water that had flowed on (11 or 12 blocks). Redstone and the End worked there.
- Page and server have to be of the same version, as always. Both update by themselves, some minutes apart.

## 6. Old worlds

- **Worlds from before keep their own land.** Their newly walked parts are made by the same rules as before, so there is no edge between old and new. The old rules were checked against fingerprints taken before this stage.
- They do get the new creatures, items, recipes and potions, but not the new biomes, geodes, reefs or camps. For those, make a new world.
- **Tried:** a world was made and saved by the live version, then opened by this one in the same browser. All 234,608 blocks looked at were the same, and so were the chest, everything carried, the cow with a name and the time of day. Redstone worked, the portal led to the End and back, and after saving and opening again only three grass blocks had grown.
- A new world is not meant to be opened with an older version of the game.

## 7. Speed

Measured on the test computer: 4 processor cores, 16 GB, no graphics card, Node 22 and headless Chromium, nothing else running, live and new in turns. The same measurement varies by up to half from one time to the next. "Live" is the version that is online now.

| | Live | Stage 12 |
| --- | --- | --- |
| Making a piece of land (16 × 16) in eight worlds, middle / mean, measured in turns | 14.4 to 14.8 / 17.5 to 18.0 ms | 14.7 to 15.2 / 18.9 to 19.1 ms |
| Server, four players walking: step of the rules, mean; share of one core; memory | 12.7 to 13.6 ms; 36 to 54 %; 290 MB | 15.1 to 16.0 ms; 28 to 58 %; 316 to 322 MB |
| Server, four players flying over new land | 19.2 to 22.2 ms; 77 to 78 %; 322 to 339 MB | 20.1 to 27.5 ms; 83 to 98 %; 352 to 354 MB |
| Server, the four standing still after walking: share of one core | 26 % | 24 % |
| Server with nobody on it: memory | 133 to 138 MB | 167 to 171 MB |
| Triangles about the player at three places, 6 pieces of land far | 0.78 to 1.03 million | 0.95 to 1.41 million |

- **The new land is up to a third heavier to draw** where it is thick with forest, because its forests have as many trees as Java's. Whether you feel that on your devices could not be measured here. A smaller render distance helps most.
- **The server** has somewhat more to do when people explore new land; walkers also get about half as far again in the new world in the same time. Standing still costs the same.
- **Memory of the server:** the many new blocks had doubled the size of the block tables. What looks alike is now kept once, which halved them again.
- The host gives 512 MB and a much slower core.

## 8. Known faults and limits

**Found while testing and put right:**

- A new world could begin on a small desert island without a tree. It now begins well inside a land, as Java's rule asks. 55 worlds were tried: 54 have trees within three pieces of land (48 blocks) of the start. One, seed 73, begins in badlands by the sea without any, as can happen in Java.
- Companion bots were not up to flooded caves, low ceilings and thick forests: they got stuck, dug under water until they drowned, or swam for minutes. They now go round, keep their breath, and come to your side when they are shut in without air. A tunnel stops when water comes in, and the bot says so.
- The server needed twice the memory for the block tables (section 7).
- Vines in new mangrove swamps and jungles could hang on nothing and fell off one after another. They now grow only where something holds them. On the seam between two pieces of land one can still come loose (under 3 in 100 in the swamp that was tested).
- Stopping your own server and going on quickly could throw you from the lobby back to the server's page. You now stay where you are.
- A mangrove swamp kept the computer redrawing whole pieces of land for a single growing plant. Growing plants far off are now drawn together, every five seconds.

**Still so:**

- What sections 2 and 3 name.
- The page itself holds 50 to 55 MB after travelling, the live version 44 to 49 MB (seed `perf`, render distance 8, after the browser's own sweep). It does not keep growing.
- **Companion bots:** asked for wood, a stone pickaxe and two iron in 15 worlds on the final version, they brought all of it in every one. Iron took up to seven and a half minutes where the caves are full of water.
- Pools of sulfur springs freeze over in cold lands.
- The new arrows and effect pictures were looked at as sheets of pictures, not each in play.
- What a graphics card has to do is not measured. The free server's settings were tried on the test computer, not on the server itself, since this version is not there yet.

## 9. Sources and files

Sources beside the game data:
[Copper golem](https://www.minecraft.net/en-us/article/copper-golem) ·
[sulfur cube](https://beebom.com/minecraft-sulfur-cube-mob-guide/) and [more on it](https://www.bisecthosting.com/blog/minecraft-sulfur-cube-guide-block-absorption-breeding-more) ·
[nautilus](https://www.g-portal.com/wiki/en/minecraft-nautilus/) ·
[zombie horse](https://feedback.minecraft.net/hc/en-us/articles/41809981427213-Minecraft-Java-Edition-1-21-11-Mounts-of-Mayhem) ·
[frostbite](https://www.bisecthosting.com/blog/minecraft-26-4-update-release-date-patch-notes-winter-game-drop-snapshots-ice-caves-frostbite-zombie) ·
[Freezing](https://www.technerdiness.com/minecraft/minecraft-potion-of-freezing/) ·
[abandoned camps](https://allthings.how/abandoned-camps-in-minecraft-where-they-spawn-and-what-s-inside/) and [Mojang on them](https://www.minecraft.net/en-us/article/minecraft-26-3-snapshot-7), [more](https://modbay.org/guides/7209-abandoned-camps-in-minecraft-everything-you-need-to-know.html) and [more](https://gurugamer.com/pc-console/minecraft-abandoned-camps-guide-biomes-loot-and-mysterious-lore-26963) ·
sulfur cube also [here](https://www.pcgamer.com/games/survival-crafting/minecraft-sulfur-cube-everything-you-need-to-know-about-the-games-newest-multifunctional-mob) and [here](https://zap-hosting.com/en/tools/minecraft/mobs/sulfur_cube) ·
climate of the sulfur and ice caves: [Minecraft Wiki](https://minecraft.wiki/w/World_generation), read through a search, not checked against game data.

Branch `stage-12`, measured from the version that is live now (`e12435f`). The commit is the one that holds this report; its number is in the message that came with it. Every file (A: new, M: changed, D: gone):

```
M	.gitignore
M	README.md
M	docs/ARCHITECTURE.md
A	docs/PARITY.md
M	docs/ROADMAP.md
A	docs/STAGE12_REPORT.md
M	playwright.config.ts
A	src/audio/bank/creatures1.mp3
A	src/audio/bank/creatures2.mp3
A	src/audio/bank/creatures3.mp3
M	src/audio/bank/index.json
A	src/audio/bank/stage12.mp3
A	src/audio/bank/stage12b.mp3
A	src/audio/bank/stage12c.mp3
M	src/audio/bank/vehicles.mp3
M	src/audio/blocks.ts
M	src/audio/effects.ts
M	src/audio/names.ts
M	src/audio/voices.ts
M	src/buddies/Body.ts
M	src/buddies/Buddy.ts
M	src/buddies/battle.ts
M	src/buddies/jobs.ts
M	src/buddies/know.ts
M	src/buddies/plans.ts
M	src/buddies/route.ts
M	src/buddies/talk.ts
M	src/engine/AmbientFx.ts
M	src/engine/ChunkRenderer.ts
M	src/engine/MapSheets.ts
M	src/engine/Particles.ts
M	src/engine/PotionClouds.ts
M	src/engine/Renderer.ts
M	src/engine/TexturePainter.ts
A	src/engine/ancientTiles.ts
M	src/engine/armorShapes.ts
A	src/engine/caveTiles.ts
A	src/engine/copperTiles.ts
M	src/engine/craftTiles.ts
A	src/engine/creatureTileNames.ts
A	src/engine/creatureTiles.ts
M	src/engine/findTiles.ts
A	src/engine/groveTiles.ts
A	src/engine/headArt.ts
A	src/engine/headTiles.ts
M	src/engine/itemModels.ts
M	src/engine/materials.ts
M	src/engine/mesher.ts
M	src/engine/mobs/MobRenderer.ts
M	src/engine/mobs/camel.ts
M	src/engine/mobs/eldritch.ts
M	src/engine/mobs/horse.ts
M	src/engine/mobs/illagers.ts
A	src/engine/mobs/keepers.ts
A	src/engine/mobs/nautilus.ts
A	src/engine/mobs/newcomers.ts
A	src/engine/mobs/sniffer.ts
A	src/engine/mobs/sulfurCube.ts
M	src/engine/mobs/wild/cats.ts
M	src/engine/mobs/wild/pose.ts
A	src/engine/mobs/wild/wilder.ts
A	src/engine/mobs/wither.ts
M	src/engine/monsterTiles.ts
M	src/engine/mountTiles.ts
M	src/engine/player/playerModel.ts
M	src/engine/tiles.ts
M	src/engine/weaponTiles.ts
M	src/engine/wildMeat.ts
M	src/game/App.ts
M	src/game/Game.ts
M	src/game/GameSounds.ts
M	src/game/maps.ts
M	src/game/protocol.ts
M	src/interaction/breaking.ts
M	src/inventory/Inventory.ts
M	src/inventory/brewing.ts
M	src/inventory/creativeTabs.ts
M	src/inventory/enchantments.ts
M	src/inventory/items.ts
M	src/inventory/potions.ts
M	src/inventory/recipeBook.ts
M	src/inventory/recipes.ts
M	src/inventory/stations.ts
A	src/inventory/stew.ts
M	src/inventory/trims.ts
M	src/inventory/wildMeat.ts
M	src/mobs/defs.ts
M	src/mobs/effects.ts
A	src/mobs/sulfurCube.ts
M	src/mobs/trades.ts
M	src/net/boarding.ts
M	src/player/physics.ts
M	src/pvp/kit.ts
M	src/server/BlockUses.ts
M	src/server/GameServer.ts
M	src/server/PlayerStats.ts
M	src/server/WorldSim.ts
M	src/server/anvils.ts
M	src/server/arrows.ts
M	src/server/blockEntities.ts
A	src/server/bossBars.ts
A	src/server/caveLife.ts
A	src/server/caveWorks.ts
M	src/server/clouds.ts
M	src/server/commands/args.ts
M	src/server/commands/beings.ts
M	src/server/commands/list/logic.ts
M	src/server/commands/list/players.ts
M	src/server/commands/list/world.ts
M	src/server/commands/locating.ts
M	src/server/commands/selectors.ts
M	src/server/commands/spawned.ts
M	src/server/composting.ts
A	src/server/copperWork.ts
M	src/server/enchantHits.ts
M	src/server/end.ts
M	src/server/endGates.ts
M	src/server/entities.ts
M	src/server/explosions.ts
M	src/server/fire.ts
M	src/server/fishing.ts
A	src/server/groveLife.ts
A	src/server/lastEffects.ts
M	src/server/mobs/Mob.ts
A	src/server/mobs/allay.ts
M	src/server/mobs/camel.ts
A	src/server/mobs/copperGolem.ts
A	src/server/mobs/creaking.ts
A	src/server/mobs/creeper.ts
M	src/server/mobs/dragon.ts
M	src/server/mobs/family.ts
M	src/server/mobs/finalize.ts
M	src/server/mobs/frog.ts
M	src/server/mobs/goals.ts
M	src/server/mobs/golem.ts
M	src/server/mobs/horse.ts
M	src/server/mobs/illagers.ts
M	src/server/mobs/manager.ts
M	src/server/mobs/monsters.ts
A	src/server/mobs/nautilus.ts
A	src/server/mobs/nautilusRide.ts
M	src/server/mobs/panda.ts
M	src/server/mobs/piglin.ts
M	src/server/mobs/rabbit.ts
A	src/server/mobs/ravager.ts
M	src/server/mobs/reins.ts
M	src/server/mobs/shulker.ts
M	src/server/mobs/slime.ts
A	src/server/mobs/sniffer.ts
A	src/server/mobs/snowFolk.ts
M	src/server/mobs/spawner.ts
A	src/server/mobs/sulfurCube.ts
M	src/server/mobs/turtle.ts
M	src/server/mobs/villager.ts
M	src/server/mobs/wild.ts
A	src/server/mobs/wilder.ts
A	src/server/mobs/wither.ts
M	src/server/moveGuard.ts
M	src/server/netherPlants.ts
A	src/server/newcomers.ts
M	src/server/placement.ts
M	src/server/plants.ts
M	src/server/portals.ts
M	src/server/pvp.ts
M	src/server/redstone/dispensers.ts
M	src/server/redstone/host.ts
M	src/server/redstone/pistons.ts
M	src/server/sculk.ts
M	src/server/spears.ts
M	src/server/structureLoot.ts
M	src/server/structureUses.ts
M	src/server/thrown.ts
M	src/server/trials.ts
M	src/server/wind.ts
M	src/styles.css
M	src/ui/Hud.ts
M	src/ui/InventoryScreen.ts
M	src/ui/OnlineMenus.ts
M	src/ui/PvpMenus.ts
M	src/ui/effectIcons.ts
M	src/ui/icons.ts
M	src/ui/itemText.ts
M	src/world/World.ts
A	src/world/ancientPlants.ts
M	src/world/biomes.ts
M	src/world/blockData.ts
M	src/world/blocks.ts
M	src/world/buildingBlocks.ts
A	src/world/caveBlocks.ts
M	src/world/constants.ts
A	src/world/copperBlocks.ts
A	src/world/crops.ts
M	src/world/dimensions.ts
M	src/world/fluids.ts
M	src/world/gen/OverworldGenerator.ts
M	src/world/gen/TerrainGenerator.ts
M	src/world/gen/caves.ts
M	src/world/gen/deep.ts
A	src/world/gen/features/geodes.ts
A	src/world/gen/features/groves.ts
A	src/world/gen/features/hollows.ts
A	src/world/gen/features/lush.ts
M	src/world/gen/features/ores.ts
A	src/world/gen/features/patches.ts
A	src/world/gen/features/plants.ts
A	src/world/gen/features/seas.ts
M	src/world/gen/features/trees.ts
A	src/world/gen/java/curves.ts
A	src/world/gen/java/ground.ts
A	src/world/gen/java/land.ts
A	src/world/gen/java/layout.ts
A	src/world/gen/java/noise.ts
A	src/world/gen/java/random.ts
M	src/world/gen/lattice.ts
M	src/world/gen/legacy/OverworldV1.ts
A	src/world/gen/structures/camps.ts
M	src/world/gen/structures/city.ts
M	src/world/gen/structures/depths.ts
M	src/world/gen/structures/index.ts
M	src/world/gen/structures/kinds.ts
M	src/world/gen/structures/raiders.ts
M	src/world/gen/structures/temples.ts
M	src/world/gen/structures/trials.ts
M	src/world/gen/structures/village.ts
A	src/world/groveBlocks.ts
A	src/world/growths.ts
A	src/world/headBlocks.ts
M	src/world/mapColors.ts
M	src/world/netherBlocks.ts
M	src/world/portalShape.ts
M	src/world/props.ts
M	src/world/rules.ts
A	src/world/sharing.ts
M	src/world/signals.ts
M	src/world/structureBlocks.ts
M	src/world/uses.ts
M	tests/e2e/animals.spec.ts
M	tests/e2e/atlas.spec.ts
M	tests/e2e/buddies.spec.ts
M	tests/e2e/core.spec.ts
M	tests/e2e/desktop.spec.ts
M	tests/e2e/explore.spec.ts
M	tests/e2e/helpers.ts
M	tests/e2e/mobile.spec.ts
M	tests/e2e/onlineExplore.spec.ts
M	tests/e2e/onlineLobby.spec.ts
A	tests/e2e/onlineStage12.spec.ts
M	tests/e2e/pvp.spec.ts
A	tests/e2e/stage12.spec.ts
M	tests/e2e/stage2.spec.ts
M	tests/e2e/stage86.spec.ts
M	tests/unit/__snapshots__/deep.test.ts.snap
M	tests/unit/animals.test.ts
M	tests/unit/atlas.test.ts
M	tests/unit/brewing.test.ts
M	tests/unit/buddies.test.ts
A	tests/unit/camps.test.ts
A	tests/unit/cave-blocks.test.ts
A	tests/unit/cave-life.test.ts
A	tests/unit/cave-water.test.ts
M	tests/unit/chests.test.ts
M	tests/unit/commands.test.ts
A	tests/unit/copper-gear.test.ts
M	tests/unit/crew.ts
M	tests/unit/crowd.test.ts
M	tests/unit/culling.test.ts
M	tests/unit/deep.test.ts
M	tests/unit/dispensers.test.ts
M	tests/unit/drills.test.ts
M	tests/unit/end-items.test.ts
M	tests/unit/farming.test.ts
M	tests/unit/frog.test.ts
A	tests/unit/geodes.test.ts
A	tests/unit/grove-blocks.test.ts
M	tests/unit/helpers.ts
A	tests/unit/hollows.test.ts
A	tests/unit/keepers.test.ts
M	tests/unit/mobs.test.ts
M	tests/unit/monsters.test.ts
A	tests/unit/nautilus.test.ts
A	tests/unit/new-land.test.ts
A	tests/unit/newcomers.test.ts
M	tests/unit/potions.test.ts
A	tests/unit/risen.test.ts
A	tests/unit/seas.test.ts
M	tests/unit/server.test.ts
A	tests/unit/sharing.test.ts
M	tests/unit/smithing.test.ts
A	tests/unit/sniffer.test.ts
M	tests/unit/stage5-items.test.ts
M	tests/unit/structures.test.ts
A	tests/unit/sulfurCube.test.ts
A	tests/unit/tipped.test.ts
M	tests/unit/villagers.test.ts
M	tests/unit/wild-family.test.ts
M	tests/unit/wild-sizes.test.ts
M	tests/unit/wild.test.ts
A	tests/unit/wilder.test.ts
A	tests/unit/wither.test.ts
M	tests/unit/worldgen.test.ts
A	tools/biomespots.tool.ts
A	tools/campspots.tool.ts
A	tools/cavelook.tool.ts
A	tools/errand.tool.ts
A	tools/headart.tool.ts
A	tools/java/names.json
A	tools/kin.tool.ts
A	tools/land.tool.ts
A	tools/loot.tool.ts
A	tools/newland.tool.ts
A	tools/parity.tool.ts
A	tools/prof.tool.ts
M	tools/sounds/build.py
A	tools/sounds/recipes/creatures.py
A	tools/sounds/recipes/stage12.py
M	tools/sounds/recipes/wildlife.py
A	tools/visits.tool.ts
```
