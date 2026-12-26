# Stage 10: Structures, Dungeons and Exploration

**Read this first.** All browser tests ran in headless Chromium on a computer without a graphics card. They show that things work and what is on the screen;
they say nothing about the frame rate on your own devices. No real phone and no real controller was used: both were imitated. I cannot hear, so sounds were
checked for being there and being played, not for how they sound. All layouts are our own: like Java's in kind, size and contents, not copied block for block.

## 1. The structures, and where they are

Every place follows from the world's seed alone. "One in" is the size of the field, in chunks of 16 blocks, in which there is at most one.

| Structure | Where | One in | What is there |
| --- | --- | --- | --- |
| Village: plains, desert, savanna, taiga, snowy | Plains, sunflower plains, meadow, desert, savanna, taiga, snowy plains | 34 | Five peoples with their own houses, workplaces, farms, paths, lamps, a meeting place with a bell; villagers, iron golem, cats, animals |
| Pillager outpost | Open land and mountains, never near a village | 32, a fifth of them | Watchtower with a chest, tents, cages, one with an iron golem, pillagers with a captain |
| Woodland mansion | Dark forest | 80 | Three floors of different rooms, hidden rooms; vindicators, evokers, vexes |
| Desert pyramid | Desert | 32 | Four chests over a pressure plate with TNT; suspicious sand |
| Jungle temple | Jungle, bamboo jungle | 32 | Tripwires with arrow dispensers, a riddle of three levers, a hidden chest |
| Witch hut | Swamp | 32 | A witch and her black cat |
| Igloo | Snowy land | 32 | Half of them with a cellar: a villager and a zombie villager with what heals it |
| Ocean monument | Deep oceans | 32 | Rooms, sponge, gold; guardians and three elder guardians |
| Shipwreck | Oceans, beaches | 24 | Whole and broken ones, upright and on their side; supplies, treasure, a treasure map |
| Ocean ruins | Oceans | 20 | Warm ones of sandstone, cold ones of stone; drowned, suspicious sand and gravel |
| Buried treasure | Beaches | 1 in 100 chunks | A chest under the sand, with a heart of the sea |
| Ruined portals | As before | as before | As before |
| Trail ruins | Taiga, snowy taiga, birch forest, jungle | 34 | A buried street with suspicious gravel |
| Mineshaft | Everywhere under the ground | 1 in 250 chunks | Tunnels, stairs, big rooms, rails, chests in carts, cave spider spawners |
| Dungeon | Caves at every height, also far below y 0 | 1 in 8 chunks | A spawner (zombie, skeleton or spider) and up to two chests |
| Treasure vault (our own) | Underground | 14 | Treasure rooms behind a danger or a riddle |
| Fossil | Desert, swamp | 8 | Bones, with coal or diamonds |
| Stronghold | 128 of them in rings round the origin, as in Java | | Corridors, library, prison, fountain, the room with the End portal's frame |
| Ancient city | Under mountains and forests, y −60 to −17 | 24 | Streets, halls, the great frame; sculk, sensors, shriekers, the warden; Swift Sneak and echo shards |
| Trial chambers | Everywhere, y −50 to −19 | 34 | Halls, corridors, trial spawners, vaults, the breeze |

No two of them overlap: where they would, the rarer one stays. Buildings stand on the ground, with foundations under them, and trees keep away. A chunk can be made first, last or in another worker: the result is the same.
`/locate structure` knows them all.

## 2. Dungeons and spawners

Spawners wake up when a player is within 16 blocks, hold at most 6 of their kind near them, keep their mob and time when saved, do nothing in Peaceful, and turn for everybody who is near.
Traps and riddles that work with real redstone: the arrow corridor and the lever riddle of the jungle temple, the plate under the pyramid, and the vaults' darts, pits and hidden doors.

## 3. Trial chambers

- **Trial spawners** notice players within 14 blocks, count them, and bring more mobs for more players. When all are beaten each player gets one reward, then the spawner rests for half an hour.
- **Vaults** open for a trial key, once for each player; everybody gets their own loot.
- **Ominous trials:** with Bad Omen from an outpost's captain the trial gets harder, things fall from above, and the ominous vaults open for ominous keys.
- **The breeze** jumps about and shoots wind that also opens doors and flips levers. **Wind charges** can be thrown, and shot by dispensers. **The mace** hits harder the farther you fall, and takes the fall's damage away.
- **Limit for maces on servers** (from your Lifesteal message): the owner sets how many can ever be made.

### Mace, spear and wind in fights

- **All enchantments of both:** the mace takes Density, Breach, Wind Burst, Smite, Bane of Arthropods, Fire Aspect, Unbreaking and Mending; the spear Lunge, Sharpness, Smite, Bane of Arthropods, Fire Aspect, Knockback, Looting, Unbreaking and Mending. The lists and numbers are those of the newest version's data.
- **Wind Burst** throws you up with Java's force (1.2, 1.75 and 2.2 blocks a tick for the three levels), so one smash leads to the next.
- **Attribute swapping** works as in Java, for every weapon: change and strike in the same moment (one tick, a twentieth of a second), and the blow has the damage and the speed of the weapon before with the enchantments, the smash or the lunge of the new one. Breach on a sword's blow, an axe's damage in a smash, an instant lunge with the spear. Change earlier than that and the arm begins anew.
- **PvP kits** (Bot PvP and arenas on servers): Mace (Density, Breach or both) and Wind Charges (16, 32, 64), and a ready-made kit "Mace". The bot goes up on wind charges and dives at you, hits a raised shield with the axe first, and from Hard on swaps and lunges too.

### The bot, pearls and clips (asked for on the way)

- **More critical hits:** the bot jumps into its blows much more often, on every level. Share of its blows that are critical with the Sword kit, over ten fights each: Normal 8% before, 21% now; Hard 20%, now 40 to 50%; Expert 30 to 35%, now 55 to 60%. The harder level still wins every time against the one below.
- **Ender pearls in kits:** none, 4, 8, 16, 32 or 64, for Bot PvP and arenas. They keep the motion you had, so they work together with a wind charge as in Java. The bot uses them to close in and to get away.
- **Clips have the game's sound** in every browser that can record them. Safari before version 26 cannot encode sound by itself; there the browser's own recorder is used. No Safari was at hand: that way was tried in Chromium with the usual one taken away. Both ways were tested in a browser: bells rung in the game are heard in the saved film at the moment they rang.
- **Online, a wind charge lifts you the moment it bursts**, not when the server has answered.

## 4. Villagers and golems

Villagers live by the clock: they work, meet at the bell, and sleep in beds of their own. In the tests all of a village had a bed and slept at night, and took jobs by themselves in the morning. Iron golems guard them; a bell rings them home; at night zombies may besiege a village.
Trading, breeding and farming are the ones from Stage 5, not replaced. New: the cartographer, with explorer maps.
Some houses have beds upstairs, so our villagers know how to climb ladders (in Java they do not); zombies do not.

## 5. Loot

62 tables, one or more for each structure, with the newest version's numbers: food, ores, gear with enchantments, potions, music discs, armor trims, banner patterns, maps, pottery sherds.
A chest's contents come from the world's seed. They are made once, when it is first opened or broken, and saved from then on, so nothing fills up again, and two players share what is in it. Fortress and bastion loot is as it was.

## 6. Exploring

- **Maps** are drawn while you walk, show players, can be copied, made bigger and locked at the cartography table, and are the same for everybody who holds one.
- **Treasure maps** from shipwrecks and ocean ruins lead to buried treasure; **explorer maps** from cartographers to villages, jungle temples, witch huts, monuments, mansions and trial chambers.
- **Archaeology:** a brush gets things out of suspicious sand and gravel.
- **The air of a place:** mansions, strongholds, mineshafts, temples, monuments and ancient cities have quiet sounds of their own. The deep city goes dark when a shrieker calls.

## 7. Multiplayer, saving, old worlds

- The server decides about everything: loot, trials, vaults, maps, villagers, sculk. The page only shows it.
- **Old worlds keep everything that is there.** New structures come only in land nobody has been to, and never cut in two at the edge of the known land. Old servers the same.

### Under the ground

Everything below fits into the caves, ravines and deepslate of Stage 8.6, down to y −60. Tunnels of mineshafts cross caves on wooden bridges; dungeons open into caves; ancient cities and trial chambers push the caves aside, so that no lake runs into them. Ores, giant caves and their lakes are as they were.

## 8. Looks

New blocks, items and mobs have textures, models and pictures of our own: pillager, vindicator, evoker, vex, iron golem, guardian, elder guardian, warden, breeze; copper in all ages, prismarine, sculk, tuff bricks, trial spawner and vault, and many more. All 18 armor trims now have their own pattern.

## 9. Faults found by the tests, and mended

- A far flight over an ocean monument stopped the game with an error: tens of thousands of blocks of water were looked at in one moment. Now only water that can really flow is looked at. For nine kinds of structures it was checked that the end is the same, block for block.
- Villagers with a bed upstairs stood all night in front of the ladder.
- A spectator inside rock saw nothing of the caves around. Now it is as in Java.
- The set-up screen of Bot PvP had grown too tall for a screen.
- Some browser tests stumbled over chance: an animal that walked in front of the hand, leaves that fell in the meantime, the light of the early morning. The tests were made steady, not weaker.

## 10. Tests

| | |
| --- | --- |
| **Rules and network, complete run** | 2323 of 2323 passed, in 168 files (the last run, after the last change) |
| **Browser, complete run** | 213 tests in 85 parts: 202 passed, 3 failed, and 8 did not run because the one before them had failed. All three failures were faults of the tests. After mending them the parts concerned, and two more with the same change, were run again: 31 of 31 passed. So each of the 213 has passed, but not all in one single run |
| **Type checks, builds** | Clean; page and server build |

In the complete run before the last one, one network test failed (a boat over a line with 280 ms: the server put the rider in place once more than expected). It passed in the last complete run and in 31 further runs of its own, also with seven at once, so its cause was not found.

The sixteen points of the brief:

1. and 2. The complete suites: above. 3. Type checks and builds: above.
4. **Every kind of structure** is looked for, drawn and checked: in its biome, made of blocks there are, its chests known, and the same whichever chunk comes first.
5. **Several seeds:** another seed gives other places; the browser tests use worlds of their own.
6. **Spacing and chunk borders:** no two buildings meet, whichever kinds they are.
7. **Heights:** on hills, at the sea's floor, on beaches, in snow, and in the depths.
8. **Below y 0:** dungeon, ancient city, trial chambers and vaults.
9. **Loot and chests:** the same for the same seed, made once, still there after saving and loading, shared by two players.
10. **Spawners and dungeons**, 11. **trial chambers** with one player and with two, ominous ones too, 12. **villagers and villages** with work, beds, trade, children, golems and a siege.
13. **Separate browsers:** two players at one spawner, one chest and one village on a real server.
14. **Old worlds:** a world was made and saved by the version that is live now (9.5), then opened by this one in the same browser. All 234,792 blocks looked at were the same, and so were the chest, the things carried and the cow with a name. A village stood in new land 865 blocks away, with 16 villagers and a golem.
15. **Computer, phone, controller:** all three, the phone and the controller imitated.
16. **Speed:** next.

## 11. Speed

Measured on the test computer: 4 processor cores, 16 GB, no graphics card, headless Chromium, nothing else running.

| | Before (9.7's land) | Stage 10 |
| --- | --- | --- |
| Making a chunk, mean of 256, two rounds | 21.1 and 19.3 ms | 22.3 and 20.5 ms |
| The slowest twentieth takes at least | 24 to 26 ms | 26 to 36 ms |

One step of the game's rules, for which there are 50 ms, with one player there (mean, and what 95 of 100 stay under):

| Open land | Village | Mansion | Ocean monument | Ancient city | Trial chambers | Mineshaft |
| --- | --- | --- | --- | --- | --- | --- |
| 1.6 / 3.2 ms | 4.3 / 7.5 ms | 2.0 / 3.1 ms | 1.3 / 3.1 ms | 4.3 / 6.8 ms | 1.8 / 2.8 ms | 1.4 / 2.4 ms |

**In the browser**, render distance 6, a tour of 17 kinds of structures one after the other: the page's own work for a picture was 3 to 26 ms (open land: 11 to 19 ms), and steps of the rules 1 to 5 ms. Memory stayed between 127 and 202 MB and was 131 MB at the end, back in open land: nothing piles up.
What the graphics card has to do is not in these numbers. On the free server itself nothing was measured, since this version is not there yet.

## 12. What is missing or not known

- Not tried: a real phone, a real controller, a real graphics card, Safari.
- The End: a stronghold's portal takes eyes of ender, but leads nowhere yet.
- Raids and ravagers are not in the game. Outposts have no patterned banners. There are no nitwits.
- Villages show at any time a few doors opening and closing, and each redraws a piece of the picture; on a slow computer a village costs more than open land.
- While land is still loading on a slow computer, animals and villagers can be seen for a moment before the ground under them is drawn.
- The boat test named above.
- In a world from before, structures stand only where nobody has been, so one may have to walk for a while.

## 13. Files and commit

Branch `stage-10`, measured from Update 9.7. The commit is the one that holds this report; its number is in the message that came with it. Every file changed:

```
M docs/ARCHITECTURE.md
M docs/AUDIO_CREDITS.md
M docs/ROADMAP.md
A docs/STAGE10_REPORT.md
M playwright.config.ts
M server/chunkTasks.ts
M server/directory.ts
M server/hub.ts
M server/room.ts
M server/workers.ts
M src/audio/Soundscape.ts
M src/audio/bank/index.json
A src/audio/bank/structures.mp3
M src/audio/blocks.ts
M src/audio/effects.ts
M src/audio/names.ts
M src/audio/voices.ts
M src/bot/BotClient.ts
M src/bot/Brain.ts
M src/bot/skill.ts
M src/clips/ClipRecorder.ts
A src/clips/fragments.ts
M src/engine/BlockDecor.ts
M src/engine/ChunkRenderer.ts
M src/engine/HeldItem.ts
M src/engine/ItemEntities.ts
A src/engine/MapSheets.ts
M src/engine/Particles.ts
M src/engine/Renderer.ts
M src/engine/TexturePainter.ts
M src/engine/findTiles.ts
M src/engine/mesher.ts
M src/engine/mobs/MobRenderer.ts
A src/engine/mobs/breeze.ts
A src/engine/mobs/eldritch.ts
A src/engine/mobs/guardian.ts
A src/engine/mobs/illagers.ts
A src/engine/mobs/ironGolem.ts
M src/engine/mobs/villager.ts
A src/engine/mobs/warden.ts
M src/engine/player/PlayerRenderer.ts
M src/engine/player/playerModel.ts
A src/engine/player/trimMarks.ts
A src/engine/structureItemTiles.ts
A src/engine/structureTiles.ts
M src/engine/tiles.ts
M src/game/App.ts
M src/game/Game.ts
M src/game/GameSounds.ts
M src/game/activeEffects.ts
M src/game/gamerules.ts
A src/game/maps.ts
M src/game/protocol.ts
M src/interaction/InteractionController.ts
M src/interaction/breaking.ts
M src/inventory/Inventory.ts
M src/inventory/bannerPatterns.ts
M src/inventory/creativeTabs.ts
M src/inventory/discs.ts
M src/inventory/enchantments.ts
M src/inventory/items.ts
M src/inventory/recipes.ts
M src/inventory/stations.ts
A src/inventory/structureItems.ts
M src/inventory/trims.ts
M src/mobs/defs.ts
M src/mobs/effects.ts
M src/mobs/trades.ts
M src/net/RemoteLink.ts
M src/net/bag.ts
M src/net/shadow.ts
M src/net/wire.ts
M src/player/physics.ts
M src/pvp/kit.ts
M src/save/WorldStorage.ts
M src/server/BlockUses.ts
M src/server/GameServer.ts
M src/server/PlayerStats.ts
M src/server/WorldSim.ts
M src/server/blockEntities.ts
M src/server/commands/list/world.ts
M src/server/commands/locating.ts
M src/server/entities.ts
M src/server/explosions.ts
M src/server/loot.ts
A src/server/lootLines.ts
A src/server/maps.ts
M src/server/menus.ts
M src/server/mobs/Mob.ts
A src/server/mobs/breeze.ts
M src/server/mobs/finalize.ts
M src/server/mobs/goals.ts
A src/server/mobs/golem.ts
A src/server/mobs/guardian.ts
A src/server/mobs/haunts.ts
A src/server/mobs/illagers.ts
M src/server/mobs/manager.ts
M src/server/mobs/pathfinding.ts
M src/server/mobs/piglin.ts
M src/server/mobs/spawner.ts
A src/server/mobs/village.ts
M src/server/mobs/villager.ts
A src/server/mobs/warden.ts
A src/server/mobs/wardenMind.ts
M src/server/moveGuard.ts
M src/server/placement.ts
M src/server/pvp.ts
M src/server/redstone/dispensers.ts
M src/server/redstone/engine.ts
M src/server/redstone/host.ts
A src/server/sculk.ts
M src/server/spears.ts
M src/server/stationMenus.ts
A src/server/structureLoot.ts
A src/server/structureUses.ts
M src/server/thrown.ts
A src/server/trials.ts
A src/server/wind.ts
M src/styles.css
M src/ui/Hud.ts
M src/ui/InventoryScreen.ts
M src/ui/OnlineMenus.ts
M src/ui/PvpMenus.ts
M src/ui/effectIcons.ts
M src/ui/icons.ts
M src/ui/itemText.ts
M src/ui/stationPanels.ts
M src/version.ts
M src/world/Chunk.ts
M src/world/WorkerPool.ts
M src/world/blockData.ts
M src/world/blocks.ts
M src/world/chunk.worker.ts
M src/world/gen/ChunkGenerator.ts
M src/world/gen/OverworldGenerator.ts
M src/world/gen/TerrainGenerator.ts
M src/world/gen/nether/structures/draw.ts
M src/world/gen/random.ts
M src/world/gen/ruins.ts
A src/world/gen/structures/city.ts
A src/world/gen/structures/depths.ts
A src/world/gen/structures/ground.ts
A src/world/gen/structures/grow.ts
A src/world/gen/structures/haunts.ts
A src/world/gen/structures/index.ts
A src/world/gen/structures/kinds.ts
A src/world/gen/structures/monument.ts
A src/world/gen/structures/page.ts
A src/world/gen/structures/patches.ts
A src/world/gen/structures/raiders.ts
A src/world/gen/structures/seas.ts
A src/world/gen/structures/stronghold.ts
A src/world/gen/structures/temples.ts
A src/world/gen/structures/trials.ts
A src/world/gen/structures/village.ts
A src/world/mapColors.ts
M src/world/netherBlocks.ts
M src/world/props.ts
M src/world/rules.ts
M src/world/shapes.ts
M src/world/signals.ts
A src/world/structureBlocks.ts
M src/world/ticks.ts
M src/world/uses.ts
M tests/e2e/atlas.spec.ts
A tests/e2e/clipSound.spec.ts
A tests/e2e/explore.spec.ts
M tests/e2e/helpers.ts
A tests/e2e/mace.spec.ts
M tests/e2e/magic.spec.ts
M tests/e2e/online.spec.ts
M tests/e2e/onlineBlow.spec.ts
A tests/e2e/onlineExplore.spec.ts
M tests/e2e/onlineFeel.spec.ts
M tests/e2e/onlineRedstone.spec.ts
M tests/e2e/pvp.spec.ts
M tests/e2e/stage2.spec.ts
M tests/e2e/update.spec.ts
M tests/net/lifesteal.test.ts
A tests/net/maps.test.ts
M tests/net/player.ts
M tests/unit/afar.ts
A tests/unit/attribute-swap.test.ts
A tests/unit/clipSound.test.ts
M tests/unit/dispensers.test.ts
M tests/unit/enchantments.test.ts
M tests/unit/far-use.test.ts
M tests/unit/fighters.ts
A tests/unit/haunts.test.ts
A tests/unit/ladder-climb.test.ts
A tests/unit/maps.test.ts
M tests/unit/nether-blocks.test.ts
M tests/unit/netherite-pvp.test.ts
A tests/unit/outlaws.test.ts
A tests/unit/pearls.test.ts
M tests/unit/physics.test.ts
A tests/unit/places.ts
M tests/unit/pvp-combat.test.ts
M tests/unit/sound.test.ts
M tests/unit/stage85-items.test.ts
A tests/unit/still-water.test.ts
A tests/unit/structure-blocks.test.ts
A tests/unit/structures.test.ts
A tests/unit/traps.test.ts
A tests/unit/trials.test.ts
A tests/unit/village-life.test.ts
A tests/unit/warden.test.ts
M tools/sounds/build.py
M tools/sounds/licences.py
A tools/sounds/recipes/structures.py
M README.md
```

(A: new, M: changed.)
