# Stage 8.6: Wildlife Expansion & Deep Caves

The brief, with everything added on the way, is in [STAGE8_6_BRIEF.md](STAGE8_6_BRIEF.md).

**Read this first.** All browser tests ran in headless Chromium on a computer without a graphics card. They show that things work and
what is on the screen; they say nothing about the frame rate on your own devices. No real phone and no real controller was used: touches
and controller input were simulated through the browser's own interfaces. I cannot hear: the animals' and boats' sounds were chosen and
measured, not listened to.

**After it went live** some browsers, Safari above all, stopped at "Loading world". The host tells browsers to keep files for a year, and that
held for "this file is missing" too: whoever opened the page in the seconds in which an update was still arriving had one file remembered
as missing. It was put right the same day: files are checked anew each time, they have a new folder so that nothing remembered counts, the
page loads itself again once when a part is missing, and the one-minute limit on loading only runs while nothing arrives. You confirmed
that it works.

## 1. The thirteen animals

Health and damage are the numbers you gave (for the crocodile and the shark: my own, as you asked); the young have half of both. Sizes were mine to choose. Sprints are your numbers and the
most each ever reaches: they gather speed, run out of breath, and trot until they have it back.

| Animal | Health / young | Damage / young | One blow every | Width x height | Sprint, blocks a second | Breath | XP | Eats (to breed) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Lion | 50 / 25 | 14 / 7 | 0.9 s | 1.2 x 1.5 | 8 | 6 s | 14 | raw red meat, chicken, rabbit |
| Tiger | 54 / 27 | 17 / 8.5 | 0.9 s | 1.25 x 1.45 | 7 | 6 s | 16 | the same |
| Leopard | 26 / 13 | 10 / 5 | 0.8 s | 0.95 x 1.2 | 6 | 6 s | 9 | the same |
| Cheetah | 22 / 11 | 9 / 4.5 | 0.7 s | 0.9 x 1.35 | 10 | 5 s | 8 | the same |
| Bear | 60 / 30 | 20 / 10 | 1.8 s | 1.6 x 1.75 | 5 | 8 s | 18 | salmon, cod, sweet berries, apple, honeycomb |
| Elephant | 100 / 50 | 30 / 15 | 2.5 s | 2.9 x 3.9 | 4 | 8 s | 28 | melon slice, apple, wheat, bamboo, hay |
| Giraffe | 30 / 15 | 16 / 8 | 1.6 s | 1.6 x 5.5 | 6 | 12 s | 11 | apple, wheat, acacia leaves |
| Gorilla | 60 / 30 | 25 / 12.5 | 1.3 s | 1.3 x 1.75 | 5 | 6 s | 19 | bamboo, melon slice, apple, sweet berries |
| Hyena | 12 / 6 | 3 / 1.5 | 1.1 s | 0.8 x 1.2 | 7 | 15 s | 4 | meat, also rotten; bones |
| Bison | 85 / 42.5 | 10 / 5 | 1.9 s | 1.7 x 2.1 | 6 | 12 s | 19 | wheat, hay |
| Hippo | 70 / 35 | 21 / 10.5 | 1.6 s | 1.95 x 1.7 | 4 | 6 s | 20 | melon slice, seagrass, wheat |
| Crocodile | 65 / 32.5 | 18 / 9 | 1.4 s | 1.4 x 0.75 | 5 (water 5.5) | 4 s | 18 | raw red meat, cod, salmon |
| Shark | 60 / 30 | 20 / 10 | 1.2 s | 1.4 x 1.2 | 8 (water) | 8 s | 18 | cod, salmon, tropical fish |

Damage is what Normal deals; Easy softens and Hard sharpens it by Java's rule for all mobs. Health is shown over every wild animal within 28 blocks.

**Special attacks.** After five or six blows that landed, the next one is the animal's own special attack. It does twice the damage. You see and hear it coming for 0.3 seconds: whoever steps back in time is missed, and then it is used up.

| Animal | Special attack | What it does besides double damage |
| --- | --- | --- |
| Tiger | bites the neck and holds on | slows you for 2 s |
| Lion | pulls its prey down | slows you for 1.5 s |
| Leopard | rakes with both forepaws | - |
| Cheetah | trips what runs | slows you for 2 s |
| Bear | stands up and slams down | throws you back |
| Elephant | rears and tramples | pushes you back |
| Giraffe | kicks with its forelegs | throws you far back |
| Gorilla | grabs and bites | slows you for 1.5 s, and you stay where you are |
| Hyena | bone-crushing bite and shake | slows you for 1.5 s |
| Bison | hooks its horns under you | tosses you up |
| Hippo | closes its jaws on you | throws you back |
| Crocodile | death roll: grabs hold and turns over and over | pulls you to it, slows you for 2 s |
| Shark | comes up from below with its jaws open | throws you up |

**Tempers**

- **Hostile:** lions and tigers hunt people as well as animals when hungry: lions as a pride by night, creeping up first; tigers alone, with a pounce. Badly hurt, both give up.
- **Crocodile:** hostile in its water. It lies in wait there and lunges at whoever comes to the edge, from farther when hungry. On land it warns you and wants to be left alone; half of the day it lies in the sun. It does not follow far.
- **Shark:** when hungry it circles a swimmer for a while and then attacks; a badly hurt swimmer is attacked at once. It lets go of whoever leaves the water, and people in boats are safe. On land it dries out.
- **Neutral:** leopard, bear, elephant, gorilla, hyena, bison, hippo. They leave you alone until hurt or crowded. Bears rear up and gorillas beat their chest as a warning; elephants and bison charge, and can be sidestepped; herds stand by each other; a hippo defends its water.
- **Peaceable:** cheetah and giraffe run. A giraffe kicks whoever hits it; a cheetah does not fight people over itself.
- **On Peaceful** none of them harms you, whatever you do, and they do not disappear. Changing the difficulty breaks off a charge at once.
- They need to see their target, lose it when it hides, and never strike through walls. Pets, named animals and those on leads are left alone.

**Herds and prides:** elephants come in groups of 3 to 5, hyenas 3 to 6, and lions, giraffes, gorillas, bison and hippos live in groups too. They keep together and stand by each other. Tigers, leopards, cheetahs and bears live alone or with their young.

**Families**

- Feed two and they have young: up to three for lion, tiger, cheetah and crocodile, up to two for leopard, hyena, bear and shark, one for the rest. Well fed and in peace they also breed by themselves, seldom, and not where there are many already.
- The young look different (cubs without a mane, calves without tusks), stay with their mother, sleep beside her, play and hide behind her. Orphans of herd animals are adopted.
- Whoever hurts a young one has its mother to deal with, and in herds the others too. Coming close, you are warned first. Once you are 18 blocks away from the young they let you go. Cheetahs and giraffes only warn, unless you hurt the young one.
- Families are saved with the world.

**XP** grows with strength; the young give none.

**Where:** savanna: lion, cheetah, hyena, leopard, elephant, giraffe, and hippo by the water (also swamps and warm rivers). Crocodile: swamps, rivers in warm country, and water in savanna and jungle. Shark: every sea but the frozen ones, most in warm water. Jungles: gorilla, tiger, leopard. Forests and taiga: bear. Plains, meadows and snowy plains: bison. **They leave** leather, bones, and what suits them (bison beef, bear fish, gorilla bamboo). Every one has a spawn egg.

## 2. The three boats

| | Motor Boat | Iron Expedition Boat | Submarine |
| --- | --- | --- | --- |
| Seats | 2 | 4 | 2 |
| Length x width | 3.1 x 1.5 | 5.2 x 2.25 | 3.7 x 1.75 |
| Top speed, blocks a second | 14 | 10 | 7.2 |
| Special | quick, runs through lily pads | 54 slots of cargo, breaks ice, deck to stand on | dives and rises, air inside |
| Made from (3 x 3) | furnace, redstone, 6 iron ingots | 2 lanterns, chest, 2 iron ingots, furnace, 3 iron blocks | 3 glass, 2 iron ingots, redstone, 2 iron blocks, furnace |

| | Keys | Touch | Controller |
| --- | --- | --- | --- |
| Get in / out | Right click / Shift | Tap / ✕ | Left trigger / B |
| Drive and steer | W A S D | D-pad | Left stick |
| Submarine up / down | Space / C | △ / ▽ | A / X |
| Cargo | E | ⋯ | Y |

Controllers were new to the game, so they now work for everything: walking, fighting, building, the inventory and every menu. The buttons are in the README.

## 3. The deep

- **The world begins at y −64** (it was 0) and still ends at 255. Bedrock covers the bottom without a gap and thins out over five blocks. Below 0 it is deepslate, with a mixed band from 0 to 8, tuff, and deepslate ores.
- **Ores are where the newest Java Edition has them.** Diamonds get more frequent all the way down: dig around y −59, just above bedrock's edge, as in Java, and beware of lava below −54.
- **Caves** follow Java's shapes: caverns with pillars, wide tunnels, narrow passages, cave mouths. Added to those: regions of giant halls, shafts through several floors, and deep ravines. Lakes with their own water level, and a sea of lava under y −54.
- It is dark down there. Monsters and bats live there, by day too; on Peaceful only the bats.

## 4. Worlds from before

- They open as they are. When a chunk is loaded it gets its depths added underneath; of the old land only the bedrock at y 0 to 4 becomes deepslate, as in Java's own upgrade. Buildings, chests, animals and what is growing stay.
- Old superflat worlds stay at their old height; new ones lie on the bottom, as in Java.
- **Tried out:** a world, changed settings and keys, an account and a server were made in the version before (`df40a21`) and opened in this one. The block that was placed, what was carried, the level, the settings, the login and the place on the server were all still there; the old world had its depths, and a tiger could live in it.
- **Where things are kept:** single-player worlds and settings in the browser, for each address of the game by itself; accounts, friends and servers in the server's database. `/health` now says whether the server saves to a database or only to a file, and it warns when a host would delete that file.
- **There is no way back:** chunks are saved in a new format that versions before this stage do not know. A world played in this version must stay with it.

## 5. Playing together

Everything is decided by the server and shown to everybody.

**Asked for along the way**

- **Kit editor on PvP servers:** in the game menu, *Edit Kit...* lays out your own kit, by mouse, keys or touch, from the next round on. The owner and administrators also have *Change Items...* there: the match starts anew and everyone comes back by themselves. Both fighters still get the same things. Setting up a server's kit no longer changes your own kit for the bot.
- **3, 2, 1, Fight!** came several times over each, because every message from the server started the animation again. Each now comes once.
- **Players jumping a few blocks:** where a slow host missed some of its beats, others stood still and then leapt. They now go on smoothly after the pause.
- **Chat** opens the moment its key goes down; on slow devices the first letters could be lost.

**Checked with two real browsers on one server, a desktop and a phone**

- The same animals in the same places with the same health and temper; babies with half the health; both see who an animal is after.
- Boats for two, their cargo, and the submarine under water.
- Blocks, caves and ores below 0, and all of it still there after coming back and after the server was stopped and started again.
- The countdown exactly "3, 2, 1, Fight!", and the kit editor on both screens.

**About the delay online:** at 80 ms of travel time a blow is felt after about 0.13 s on a full computer and 0.18 s on one with a tenth of a core, as Render's free plan has. Nobody was put back in either. What is left is distance: the server stands in the western USA, and the farther away one plays, the later everything comes. No code changes that; a server closer by would.

## 6. Test results

| What | Result |
| --- | --- |
| Rules, land, animals, storage (unit tests) | all 1,631 have passed; the last whole run had 1,629, the other two passed when run by themselves (below) |
| Online, with real connections, on both kinds of database | 91 of 91 |
| Browser tests, desktop and phone, 167 in all (138 + 29) | every one has passed on the code that went live; 139 at the first try, 23 after being repeated as they were, 5 after the test itself was put right; all are listed below |
| A world and an online server made in the version before, opened in this one | the placed block, what was carried, the level, settings, login and place on the server all there |

**What did not pass at the first try, and why**

| Test | What it was |
| --- | --- |
| Texture atlas | The two pictures it compares had different sizes: Dynamic Resolution had stepped in on the busy test computer. The test now switches it off. |
| Screens at every window size (2) | Ran out of time, nothing else. The first passed by itself; the second has had one more screen (the loom) to go through since the last stage and never got more time for it. It has 6 minutes now instead of 4. Compared with the version before: not slower. |
| Bartering with a piglin | The test walked the player after the piglin into the rock beside its platform, where they suffocated. There is a fence round the platform now. 5 of 5. |
| A chest two people have open | One stone too many. Shown on purpose: whoever holds the button on after the block is out goes on into the floor, and that is cobblestone too. Nothing is duplicated. The test now lets go at once and counts the floor. |
| 3, 2, 1, Fight! | "Fight!" stands there for 0.9 seconds and the test looked once a second. It now reads the list of all that popped up. |
| Walking | 1.07 blocks instead of 1.2 in half a second while the computer was busy. 3 of 3 by itself. |
| Turtle eggs | One click of a hand did not lay the second egg. Five times in a row fine afterwards. |
| 6 online tests | Not run at first: each follows on from one of the two online tests above that had stopped. All run and passed since. |
| 14 more | The web server the tests get the page from had reached its time limit and was gone for a minute. All repeated. |
| 5 unit tests | Four take 3 to 5 seconds and the limit was 5; the test computer's own speed went up and down threefold. They have 20 seconds now and check the same. The fifth measures how fast a piece of land is made: 25.2 ms with other tests beside it, where 25 is allowed. By itself it passed 3 of 3, and side by side with the build before it was as fast. |

**Found by these tests and put right before going live:** where much water was flowing, drawing it again took all the helpers that also make new land, so that new land did not come for 20 seconds and more. The version before had this too. Now all land around is there within 10 seconds in the same place where 181 pieces were still missing after 70.

**Not tested:** real phones, real computers with graphics cards, and real controllers (a simulated one was used).

## 7. Speed and memory

Measured in Chromium **without a graphics card** (everything drawn by the processor, 4 cores). These numbers compare versions with each other. They say nothing about a real phone or computer.

| Flying over new land (one run each, one after the other) | Before | Now |
| --- | --- | --- |
| The whole journey, until all land is there | 61 s | **26 s** |
| Usual frame | 50 ms | 50 ms |
| Slow frames (1 in 20) | 66.7 ms | **50 ms** |
| Draw calls / triangles | 107 / 105,158 | **92 / 87,056** |
| Memory for the land on screen | 48 MB | **39 MB** |
| Most memory used by the page | 259 MB | 313 MB |

- **New land comes more than twice as fast**, although there is a quarter more of it and it is full of caves.
- **More memory** at the highest moment; it goes back down again (175 MB at the end) and does not pile up.
- **Crowds:** 47 mobs take 2.7 ms of each 50 ms beat of the server (before 2.0), 138 mobs 5 ms (before 3 to 3.6).
- **Water and lava** in new land come to rest after about a minute. Before, they never did.
- **Until then new land costs more:** water pours into the new caves, and every change draws a piece of land again. The next update (branch `fps`) works on that.

## 8. Known limits

- The sky still ends at 255 (Java: 319), and there are no lush or dripstone caves and no Deep Dark: not part of this stage.
- Boats are not in Java Edition in this form; their looks, speeds and recipes are this game's own.
- Very large animals lying down or grazing sink up to a quarter of a block into the ground.
- Sounds: not heard by me (see above).
- Controllers need a browser that offers them as "standard"; most do. Firing several at once for several players on one screen is not supported.

## 9. Files

Against the version before (`df40a21`): 40 new files, 134 changed. The commit is the one named "Stage 8.6 report and results", the newest on `main` when this stage went live.

**New**

- `docs/`: LIFESTEAL_BRIEF.md, STAGE8_6_BRIEF.md, STAGE8_6_REPORT.md
- `src/audio/bank/`: vehicles.mp3, wildlife.mp3
- `src/engine/`: deepTiles.ts
- `src/engine/mobs/`: healthPlates.ts
- `src/engine/mobs/craft/`: models.ts, pose.ts
- `src/engine/mobs/wild/`: beasts.ts, cats.ts, giants.ts, pose.ts, rig.ts, swimmers.ts
- `src/input/`: Gamepad.ts
- `src/mobs/`: crafts.ts
- `src/server/mobs/`: craft.ts, family.ts, wild.ts
- `src/world/`: deepBlocks.ts, deepen.ts, restless.ts
- `src/world/gen/`: caves.ts, deep.ts, proto.ts
- `tests/e2e/`: onlineStage86.spec.ts, pad.ts, stage86.mobile.spec.ts, stage86.spec.ts
- `tests/unit/`: crafts.test.ts, deep-life.test.ts, deep.test.ts, wild-family.test.ts, wild-sizes.test.ts, wild.test.ts, worker-pool.test.ts
- `tests/unit/__snapshots__/`: deep.test.ts.snap
- `tools/`: duelnet.tool.ts
- `tools/sounds/recipes/`: wildlife.py

**Changed**

- top folder: README.md, package-lock.json, package.json, playwright.config.ts
- `docs/`: ARCHITECTURE.md, AUDIO_CREDITS.md, HOSTING.md, ROADMAP.md
- `server/`: app.ts, arenaHost.ts, chunkTasks.ts, hub.ts, main.ts, room.ts, roomChunks.ts
- `src/`: styles.css
- `src/audio/`: blocks.ts, names.ts, voices.ts
- `src/audio/bank/`: blocks.mp3, index.json
- `src/engine/`: ChunkRenderer.ts, EnchantBooks.ts, Renderer.ts, TexturePainter.ts, findTiles.ts, netherTiles.ts, tiles.ts
- `src/engine/mobs/`: MobRenderer.ts
- `src/engine/player/`: PlayerRenderer.ts, pose.ts
- `src/game/`: App.ts, Game.ts, GameSounds.ts, protocol.ts, settings.ts
- `src/input/`: KeyboardMouse.ts, TouchControls.ts
- `src/interaction/`: InteractionController.ts, breaking.ts
- `src/inventory/`: items.ts, recipes.ts
- `src/mobs/`: defs.ts
- `src/net/`: playback.ts, validate.ts
- `src/save/`: chunkCodec.ts
- `src/server/`: GameServer.ts, WorldSim.ts, arrows.ts, enchantHits.ts, entities.ts, explosions.ts, fire.ts, menus.ts, netherPlants.ts, placement.ts, plants.ts, portals.ts, thrown.ts, xpOrbs.ts
- `src/server/mobs/`: Mob.ts, bat.ts, enderman.ts, frog.ts, goals.ts, happyGhast.ts, manager.ts, monsters.ts, pathfinding.ts, piglin.ts, places.ts, spawner.ts, tamable.ts, trader.ts
- `src/ui/`: Hud.ts, MatchHud.ts, Menus.ts, PvpMenus.ts
- `src/world/`: Chunk.ts, ChunkManager.ts, WorkerPool.ts, World.ts, blocks.ts, bubbles.ts, chunk.worker.ts, constants.ts, dimensions.ts, fluids.ts, light.ts, netherBlocks.ts, portalShape.ts, ticks.ts
- `src/world/gen/`: ArenaGenerator.ts, ChunkGenerator.ts, FlatGenerator.ts, NetherGenerator.ts, OverworldGenerator.ts, TerrainGenerator.ts, lattice.ts
- `src/world/gen/features/`: ores.ts
- `src/world/gen/legacy/`: OverworldV1.ts
- `tests/e2e/`: asked.spec.ts, atlas.spec.ts, layout.spec.ts, netherMobs.spec.ts, online.spec.ts, onlineJoin.spec.ts
- `tests/net/`: arena.test.ts, nether.test.ts, restart.test.ts, stage85.test.ts, structures.test.ts, wire.test.ts
- `tests/unit/`: berries-food.test.ts, chunk-mesher.test.ts, culling.test.ts, fluids.test.ts, helpers.ts, legacy-generator.test.ts, mobs.test.ts, nether-structures.test.ts, nether-terrain.test.ts, portals.test.ts, ruins.test.ts, stage8-together.test.ts, stage85-asked.test.ts, stage85-passage.test.ts, survival.test.ts, turtle.test.ts, worldgen-stage2.test.ts, worldgen.test.ts, worldsim.test.ts
- `tools/sounds/`: build.py
- `tools/sounds/recipes/`: blocks.py
