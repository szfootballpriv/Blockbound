# Stage 11: End Dimension and Boss Progression

**Read this first.** All browser tests ran in headless Chromium on a computer without a graphics card. They show that things work and what is on the screen;
they say nothing about the frame rate on your own devices. No real phone, no real controller, no Safari and no connection over the real internet was used: phone and controller were imitated, and the online tests ran on one computer.
**I cannot hear.** Sounds were checked for being there, being licensed and being played by the game's audio system; no human has listened to them yet.
All layouts, models and textures are our own.

## 1. What is there

### The End

- **A third world of its own**, with its own time, mobs, saves and simulation. Its land follows from the world's seed alone: the main island, the void round it, and the outer islands from about 1000 blocks out, big and small, with chorus plants.
- **The main island** has ten obsidian pillars (two of them caged), the bedrock fountain in the middle and the dragon.
- **Travel:** the stronghold's portal opens with twelve Eyes of Ender. The land on the other side is loaded first, and you are safe until your screen has it. You arrive on the obsidian slab, and go home through the fountain to your bed or the world's spawn. Animals, items and thrown things go through as well.
- **Gateways:** one opens each time a dragon falls, up to twenty. They lead to the outer islands and back. You can throw a pearl in.
- **Looks:** the dark sky with its specks, the End's own light and fog, its flashes, portal particles, and a violet veil while you travel.

### The Ender Dragon

- **A real boss**, run by the server: it circles, shoots, comes down on the fountain, breathes, roars, beats with its wings and charges. 200 health, blows count in full on the head only, and its health is in a bar for everybody near.
- **Crystals** heal it with a beam. Break one and the beam is gone, it explodes, and it hurts the dragon if that one was healing it.
- **Its death** takes ten seconds of light and gives 12,000 experience the first time (500 later), the egg (the first time only), a gateway and the way home.
- **Calling it back:** four End Crystals, one on each side of the fountain. The pillars are built again one by one with their crystals, then it comes. Break one of the four and it is off.
- **There is only ever one.** The fight belongs to the End and is saved with it, also in the middle of a fight, of the dragon's death, or of its return.

### End cities, ships, shulkers

- **Cities** stand on the outer islands: towers of different heights and forms, rooms, bridges, stairs to climb on foot, loot chests, End rods. Every one is different. Some have a **ship** with the elytra, the dragon's head at the bow, two chests and a brewing stand with healing potions.
- **Shulkers** sit on floors, walls and ceilings, open to look and shoot, and hide when hurt. Their shots follow you and lift you for ten seconds; you can strike them down. Badly hurt, they go somewhere else. They drop shells, more with Looting.
- `/locate structure end_city` finds the nearest one.

### Blocks and items

End stone and its bricks with stairs, slabs and walls; purpur blocks, pillars, stairs and slabs; chorus plants, flowers and fruit, popped fruit; End rods; dragon egg; dragon head; End Crystals; dragon's breath in bottles; shulker shells; elytra; firework stars and rockets; and **shulker boxes** in 16 colours and plain.
Everything has its recipes, tools, drops, place in the creative inventory and the recipe book.

- **Shulker boxes** keep what is in them when broken, blown up or pushed by a piston, also with a name. They cannot go into each other. Dispensers put them down, hoppers fill them, comparators read them. Two players see the same things in one; things cannot be doubled.
- **Eyes of Ender** can be thrown: they fly towards the nearest stronghold, one in five breaks.

### Elytra

- Put on in the chest slot, opened with a second jump. Gliding, steering, diving and climbing follow Java's sums, so do wear (one a second), landing and crashing.
- **Rockets** push you, for longer with more gunpowder. Stars in them hurt. They also go into crossbows and dispensers.
- Two phantom membranes on an anvil mend half of it. At its last point it folds and does not break.
- Works with keyboard and mouse, touch and controller. Other players see your wings, and your rockets.

### Asked for on the way

- **Bot PvP arena:** the roof is much higher, 150 blocks over the floor.
- **Mace Scenarios:** you fall, a bot is in the air somewhere at another angle each time, and you smash it. Then you are back on top with a new one.
- **Stun Slam:** the bot always holds its shield, and raises it again at once after you broke it.
- **Immortal Bot:** hit it as long as you like; it counts hits, the best one and the total.
- **Totems of Undying** in Bot PvP: 1, 3 or 5. They also work in normal worlds.
- **Wind charges and pearls** now meet as in Java: a burst pushes a pearl on its way, and a pearl can be caught in the air.
- **Name tags** are seen through and between blocks, fainter, as in Java; sneaking hides them.
- **Mace:** Density and Breach cannot be together on one, by any way.

## 2. What is not complete

- Shulker boxes and chests open without a moving lid.
- There is no view of yourself from outside, so you see your own wings only in the inventory; others see them on you.
- Nobody has listened to the new sounds.
- Raids, creepers, ravagers and snow golems are still not in the game, as before.

## 3. Where it differs from Java

- No thick fog closes in during the fight, and Night Vision does not brighten the End's fog: it glowed pink against our dark sky.
- Wings close in water. One crawls only after gliding into a low gap.
- A shulker cannot be stood on quite like a block.
- End city chests have no beetroot seeds, since there is no beetroot. The wandering trader no longer sells dragon's breath: it now comes from the dragon.
- The eye of ender leaves the hand a moment before its way is known; where there is no stronghold it comes back.
- A portal that was filled with eyes in an older version, when it still led nowhere, opens for whoever comes within three blocks of it.
- The End has one list of biomes and one kind of island land; the forms are our own.

## 4. and 5. Tests

Three complete runs were made, each on one fixed commit. A run is: all tests of the rules, all tests with a real server and database, and all browser tests.

| Complete run | Rules and server | Browser |
| --- | --- | --- |
| First | 2424 of 2426 passed | 225 passed, 3 failed, 1 skipped |
| Second | 2428 of 2428 passed | 222 passed, 2 failed, 4 did not run after a failure, 1 skipped |
| **Third and last** | **2428 of 2428 passed** (179 files, 421 s) | **227 passed, 1 failed**, 1 skipped (90 jobs: 65 desktop, 25 phone) |

**So the last complete run did not pass in full: one browser test failed.** What it was, and what was done:

- The phone test of the Nether's mobs: the player was meant to mount a strider, but died in lava. The cause was found and shown by forcing it: one ender pearl in twenty lets an endermite out, as in Java, and it bit the player and pushed them into the lava. The game did right; the test had not reckoned with it. While looking, a second piece of luck was found in the same test: the piglin may pay in ender pearls, and the test counted pearls. The test now removes the endermite and counts from what is there. It checks as much as before. It then passed four times of four, twice on the phone and twice on the desktop. These were separate runs.
- Only that test file was changed after the last complete run, nothing in the game. The complete run was not made again.
- The one skipped test is the controller test on the phone: a controller is tried on the desktop, where it passed.

**What the failures of the first two runs were:**

- Faults in the game, put right (section 9): the way home from the End into a portal, the sound of clips, the boat, and maps and Eyes of Ender when the website could not be reached for a moment.
- Faults in tests, put right: the goat and the bear, the measuring of picking things up, the bookshelf in the lost-connection test.
- One check of how fast land is made failed only because the computer was busy. It passed in the second and third run.

**Passed in the last complete run, for this stage:** the End on desktop (with controller) and on the phone, two browsers in one End with a server restart in the fight, Mace Scenarios, Stun Slam, Immortal Bot, totems, clips with sound, and everything of the earlier stages.

**Tried separately, not part of the complete runs:** the old worlds and old servers (section 7), the speed (section 8), and the server with the free host's settings.

## 6. Multiplayer and server

Everything of the End is decided by the server; the page shows it. Tested with real connections and with two separate browsers:

- Two players in one fight: the same dragon, the same bar, the same crystals. One who comes later sees the fight as it stands.
- One drops out in the middle: it goes on. **The server is stopped and started again** in the middle of the fight, after the dragon's death and halfway through its return: health, crystals, egg and gateway are as they were.
- Both strike the last blow at the same moment, twice: one death, 12,000 experience once, one egg, one gateway.
- Four crystals, two from each player: one dragon comes back.
- One player in the End and one above do not see each other and hear nothing of the fight.
- Two take the same stack out of one shulker box at the same moment: it is there once.
- One glides with rockets, the other sees them where they are, and the server puts nobody back. Somebody who flies faster than wings can is put back.

## 7. Land, old worlds, old servers

- **The same seed gives the same End**, whichever piece of land is made first, and another seed another one. Checked block for block for the islands, pillars and cities.
- **Old single-player worlds:** a world was made and saved by the live version (Update 10), then opened by this one in the same browser. All 234,608 blocks looked at were the same, and so were the chest, everything carried and the cow with a name. Redstone worked, and after saving and opening again all was still the same. A stronghold portal, filled with eyes in the old version, opened when the player came near. They went through, met the dragon and ten crystals, left the game in the End, came back there, and went home to an unchanged house.
- **Old servers:** a creative, a survival and an arena server were made by the live server program, once in a file and once in a PostgreSQL database (what yours uses), then opened by this one. Accounts, roles, what was carried, 37 diamonds in a chest and 369,820 blocks each were the same, but for some water that had flowed on (9 to 14 blocks). The owner walked through a portal into the End while the friend stayed above.
- Nothing in an old world is reset or written over: the End is a world beside the others, made when somebody first goes there.

## 8. Speed

Measured on the test computer: 4 processor cores, 16 GB, no graphics card, Node 22 and headless Chromium, nothing else running.

| Making a piece of land (16 × 16 blocks), mean of 256, two rounds | |
| --- | --- |
| Overworld, for comparison | 27.4 and 25.4 ms |
| Main island | 0.5 and 0.6 ms |
| Outer islands | 0.7 and 1.0 ms |
| Around an End city with a ship | 0.7 and 1.0 ms |

(Measured inside the test tool, which slows such loops down two or three times. As the game runs it, the Overworld takes 9 to 10 ms, the same as Update 10 on the same machine: three rounds of each, one after the other.)

| One step of the rules, for which there are 50 ms | mean | 95 of 100 under |
| --- | --- | --- |
| Dragon fight, one player, ten crystals, endermen | 1.9 ms | 2.7 ms |
| Dragon fight, four players | 2.2 ms | 3.2 ms |
| End city with shulkers shooting | 1.5 ms | 2.2 ms |

**In the browser** (render distance 6, small window; the page's own work for one picture, middle and what 95 of 100 stay under):

| | Picture | Step of the rules | Memory |
| --- | --- | --- | --- |
| Overworld, at the start | 19.5 / 53 ms | 3.3 / 12.5 ms | 148 MB |
| The dragon fight | 4.4 / 13 ms | 1.5 / 2.8 ms | 103 MB |
| End city | 4.8 / 10 ms | 1.4 / 4.4 ms | 112 MB |
| A flight of 4000 blocks over the outer islands | 1.2 to 2.8 / 5 to 11 ms | 1.1 to 1.5 / 2.4 to 5.5 ms | 102 to 110 MB |
| Back at the fight | 4.7 / 12 ms | 1.7 / 3.9 ms | 112 MB |

Nothing piles up in memory. The way into the End took 4.4 s until everything was drawn.

**The server with the free host's settings** (its memory limit, one thread, at most 500 pieces of land), four players, two at the dragon and two far out on different islands, one of them flying: at most 322 MB, 7 to 18% of one core of the test computer. The host gives 512 MB and a much slower core.

## 9. Known faults and limits

**Found by the complete runs of this stage and put right** (all but the first are in Update 10 as well):

- Coming home from the End could put a player into an open End portal, if one stood where the world begins, and so straight back into the End.
- Clips: on a busy computer the sound ran 0.4 to 0.7 s ahead of the picture. Now within 0.1 s in Chrome, Edge and new Safari. The older way, for Safari before version 26, was about 0.35 s late and is now about 0.2 s late, tried in Chromium, not in Safari.
- Treasure maps and Eyes of Ender could fail if the website could not be reached at the moment they were first used. What they need is now loaded with the game.
- Somebody who stepped off a boat into the water beside it was sometimes put back a step by a busy server.

**Still so:**

- What section 2 and 3 name.
- What a graphics card has to do is not measured; the free server's settings were tried on the test computer, not on the server itself, since this version is not there yet.
- The free server is small. The fight keeps 169 pieces of land awake while somebody is at the middle of the End; it has room for 500.

## 10. and 11. Files and commit

Branch `stage-11`, measured from Update 10 (`71b962e`). The commit is the one that holds this report; its number is in the message that came with it. Every file (A: new, M: changed):

```
M	README.md
M	docs/ARCHITECTURE.md
M	docs/AUDIO_CREDITS.md
M	docs/MULTIPLAYER.md
M	docs/ROADMAP.md
A	docs/STAGE11_BRIEF.md
A	docs/STAGE11_REPORT.md
A	docs/STAGE12_BRIEF.md
M	playwright.config.ts
M	server/room.ts
M	src/audio/MusicPlayer.ts
M	src/audio/Soundscape.ts
M	src/audio/UiSounds.ts
A	src/audio/bank/end.mp3
M	src/audio/bank/index.json
M	src/audio/effects.ts
M	src/audio/music.ts
A	src/audio/music/far_shore.mp3
A	src/audio/music/last_wing.mp3
M	src/audio/names.ts
M	src/audio/voices.ts
M	src/bot/Brain.ts
M	src/bot/ShieldDummy.ts
M	src/clips/ClipRecorder.ts
M	src/engine/AmbientFx.ts
A	src/engine/EndLight.ts
M	src/engine/HeldItem.ts
M	src/engine/ItemEntities.ts
M	src/engine/Particles.ts
M	src/engine/PotionClouds.ts
M	src/engine/Renderer.ts
M	src/engine/TexturePainter.ts
A	src/engine/endTiles.ts
A	src/engine/fireworks.ts
M	src/engine/materials.ts
M	src/engine/mesher.ts
M	src/engine/mobs/MobRenderer.ts
A	src/engine/mobs/endBeings.ts
M	src/engine/mobs/leads.ts
M	src/engine/player/PlayerRenderer.ts
M	src/engine/player/playerModel.ts
A	src/engine/player/wings.ts
M	src/engine/structureItemTiles.ts
M	src/engine/tiles.ts
M	src/engine/weaponTiles.ts
M	src/game/App.ts
M	src/game/Game.ts
M	src/game/GameSounds.ts
M	src/game/gamerules.ts
M	src/game/protocol.ts
M	src/interaction/InteractionController.ts
M	src/interaction/breaking.ts
M	src/inventory/Inventory.ts
M	src/inventory/creativeTabs.ts
M	src/inventory/enchantments.ts
A	src/inventory/endItems.ts
M	src/inventory/items.ts
M	src/inventory/recipes.ts
M	src/inventory/stations.ts
M	src/inventory/structureItems.ts
M	src/inventory/trims.ts
M	src/mobs/defs.ts
A	src/mobs/dragon.ts
M	src/mobs/effects.ts
M	src/mobs/trades.ts
M	src/net/RemoteLink.ts
M	src/net/bag.ts
M	src/net/ghosts.ts
M	src/net/pickup.ts
M	src/net/shadow.ts
M	src/net/validate.ts
A	src/player/glide.ts
M	src/player/physics.ts
M	src/pvp/PvpSession.ts
M	src/pvp/arena.ts
M	src/pvp/kit.ts
M	src/pvp/training.ts
M	src/server/BlockUses.ts
M	src/server/Dimensions.ts
M	src/server/GameServer.ts
M	src/server/PlayerStats.ts
M	src/server/WorldSim.ts
M	src/server/anvils.ts
M	src/server/arrows.ts
M	src/server/blockEntities.ts
M	src/server/clouds.ts
M	src/server/commands/args.ts
M	src/server/commands/beings.ts
M	src/server/commands/list/world.ts
M	src/server/commands/locating.ts
M	src/server/containers.ts
A	src/server/dragonFight.ts
M	src/server/enchantHits.ts
A	src/server/end.ts
A	src/server/endGates.ts
A	src/server/endStrikes.ts
M	src/server/entities.ts
M	src/server/explosions.ts
A	src/server/eyes.ts
M	src/server/fire.ts
A	src/server/fireworks.ts
M	src/server/fishing.ts
M	src/server/maps.ts
M	src/server/menus.ts
M	src/server/mobs/Mob.ts
A	src/server/mobs/dragon.ts
M	src/server/mobs/manager.ts
A	src/server/mobs/shell.ts
A	src/server/mobs/shulker.ts
M	src/server/mobs/spawner.ts
M	src/server/moveGuard.ts
M	src/server/placement.ts
M	src/server/playerSync.ts
M	src/server/portals.ts
M	src/server/pvp.ts
M	src/server/redstone/dispensers.ts
M	src/server/redstone/engine.ts
M	src/server/redstone/host.ts
M	src/server/spears.ts
M	src/server/structureLoot.ts
M	src/server/structureUses.ts
M	src/server/thrown.ts
M	src/server/trials.ts
M	src/server/wind.ts
M	src/styles.css
M	src/ui/Hud.ts
M	src/ui/MatchHud.ts
M	src/ui/PlayerPreview.ts
M	src/ui/PvpMenus.ts
M	src/ui/effectIcons.ts
M	src/ui/icons.ts
M	src/ui/itemText.ts
M	src/ui/playerDoll.ts
M	src/version.ts
M	src/world/biomes.ts
M	src/world/blocks.ts
A	src/world/boxLid.ts
A	src/world/chorus.ts
M	src/world/dimensions.ts
A	src/world/endBlocks.ts
M	src/world/gen/ArenaGenerator.ts
A	src/world/gen/EndGenerator.ts
M	src/world/gen/TerrainGenerator.ts
A	src/world/gen/end/places.ts
A	src/world/gen/end/shape.ts
A	src/world/gen/structures/endCity.ts
M	src/world/gen/structures/page.ts
M	src/world/mapColors.ts
M	src/world/moving.ts
M	src/world/props.ts
M	src/world/rules.ts
M	src/world/shapes.ts
M	src/world/structureBlocks.ts
M	src/world/uses.ts
M	tests/e2e/animals.spec.ts
M	tests/e2e/clipSound.spec.ts
A	tests/e2e/drills.mobile.spec.ts
A	tests/e2e/drills.spec.ts
M	tests/e2e/helpers.ts
M	tests/e2e/netherMobs.spec.ts
A	tests/e2e/onlineEnd.spec.ts
M	tests/e2e/onlineFeel.spec.ts
M	tests/e2e/onlineLine.spec.ts
M	tests/e2e/pvp.spec.ts
A	tests/e2e/theEnd.spec.ts
M	tests/e2e/update.spec.ts
A	tests/net/end.test.ts
M	tests/net/friends.test.ts
A	tests/unit/dragon-fight.test.ts
A	tests/unit/drills.test.ts
A	tests/unit/elytra.test.ts
A	tests/unit/end-city.test.ts
A	tests/unit/end-items.test.ts
A	tests/unit/end-travel.test.ts
A	tests/unit/ends.ts
A	tests/unit/eyes.test.ts
A	tests/unit/mace-rule.test.ts
M	tests/unit/move-guard.test.ts
M	tests/unit/nether-blocks.test.ts
M	tests/unit/pvp-match.test.ts
M	tests/unit/sound.test.ts
M	tests/unit/stage7-world.test.ts
M	tests/unit/stage85-wild.test.ts
A	tests/unit/totems.test.ts
M	tests/unit/villagers.test.ts
A	tests/unit/wind-pearls.test.ts
M	tools/sounds/build.py
A	tools/sounds/compose.py
M	tools/sounds/music.json
M	tools/sounds/music.py
A	tools/sounds/recipes/end.py
```
