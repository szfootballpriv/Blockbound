# Stage 9: Redstone, Commands and Automation

With it, as one update: Lifesteal and Hardcore servers, team fights and Shield Training against bots, the recipe book, and online play that hides the way to the server.

**Read this first.** All browser tests ran in headless Chromium on a computer without a graphics card. They show that things work and what is on the screen;
they say nothing about the frame rate on your own devices. No real phone and no real controller was used: both were imitated. I cannot hear, so the new
sounds were checked for being there and being played, not for how they sound. The speeds below are from this computer, which is faster than the free server.

## 1. Redstone

All of it runs on the server, with Java's timing, also in single-player. Nothing is a ready-made machine: doors, clocks and sorters come out of how the parts work.

| Part | What it does |
| --- | --- |
| Redstone dust | 15 blocks far, one weaker with each; climbs blocks; lies as a line, a cross or a dot; powers what it points at |
| Redstone torch (floor and wall), block of redstone | Gives power; the torch goes out when its block is powered, and burns out when it flickers |
| Lever, buttons (stone 20 ticks, wood 30), pressure plates (stone, wood, and the two that weigh) | Switches |
| Repeater | Four delays, locks from the side |
| Comparator | Compare and subtract; reads chests, barrels, furnaces, hoppers, droppers, dispensers, cauldrons, composters, hives, carts, command blocks |
| Observer | One pulse when what it looks at changes |
| Target, daylight detector, tripwire with hooks, trapped chest, jukebox | Signals from an arrow, the sun, a walker, an open chest, a playing disc |
| Lamp, note block (instruments by the block under it), TNT, iron door and iron trapdoor, wooden doors, gates and trapdoors | Answer a signal |

**Pistons.** Piston and sticky piston push up to 12 blocks one cell in three ticks, also up and down. Slime and honey take along what they touch, but not each other. Slime throws people up,
honey slows them and holds them at its side. Weak things (torches, crops) break and drop once. Obsidian, bedrock, chests and whatever else holds something stay. People and animals are pushed, also online.

**Hoppers, dispensers, droppers.** A hopper moves one thing every 8 ticks, stops while powered, feeds and empties chests (double ones too), barrels, furnaces of all kinds, brewing stands, composters, jukeboxes and
carts, and picks up what falls on it. A dispenser shoots arrows, eggs, snowballs, potions and fire charges, fills and empties buckets and bottles, lights fires and TNT, spreads bone meal, shears, hatches eggs, puts on armor, and
sets down boats and carts. A dropper throws anything out as it is or hands it on.

**Rails and minecarts.** Rails with corners and slopes, powered, detector and activator rails. Minecart, and with chest, furnace, TNT, hopper or command block. One can ride, push, link up with a furnace cart, and send carts by redstone.

**Machines built and tried in the tests:** automatic doors, a four-block piston door, a drawbridge, a combination lock, repeater, comparator, observer and hopper clocks, a pulse maker, NOT, OR, AND and XOR, a memory of two torches, an item sorter, a furnace that
feeds itself, a water harvester, a sugar cane cutter, a cart that fills up and unloads by itself, and a flying machine.

## 2. Commands

Type `/` in the chat. There are colours, suggestions while you type, Tab, and messages that say what is wrong and where. The page only sends text; the server reads and does everything.

`help gamemode defaultgamemode gamerule difficulty time weather tp teleport spawnpoint setworldspawn kill damage effect give clear enchant item xp experience locate summon ride rotate setblock fill clone particle playsound stopsound say me tell msg w
tellraw title execute scoreboard trigger tag random spreadplayers seed list kick ban pardon banlist op deop`

- **Selectors:** `@a @p @r @s @e @n` with conditions such as `[type=cow,distance=..10,limit=3]`. Positions with `~` and `^`.
- **Game rules:** 45, under their newest names (the older names are understood too), and they really act: the clock, weather, growth, fire, drops, TNT, sleep, spawning, damage, portals.
- **Who may:** in single-player when Allow Commands is on (chosen when the world is made). On a server players may only use the harmless ones (help, list, tell, me, trigger), administrators most, the owner all of them. The owner can set the rank for every single command
  in the server's settings, and switch command blocks off.

## 3. Command blocks

Impulse, repeating and chain; conditional or not; Needs Redstone or Always Active; delay in ticks; six directions; previous output; success count, which a comparator reads. A chain runs in order within one tick, each block at most once, and stops after `max_command_sequence_length`, so
no ring of them can run without end. Only operators in Creative can place, open or set them, checked by the server. They run with the rank of command blocks: no bans, no kicks, no ranks.

## 4. Creative and Survival

- The creative inventory has pages (Building, Coloured, Natural, Functional, Redstone, Tools, Combat, Food, Ingredients, Spawn Eggs, Operator) besides the search.
- Everything can be made or found in Survival with the newest version's recipes, and drops itself. Command blocks are for operators only, as in Java.

## 5. The rest of the update

- **Lifesteal servers:** kill a player and you gain a heart, they lose one; other deaths cost nothing; 20 hearts at most; at 0 you are banned from that server (the owner watches as a spectator instead). **Hardcore servers:** Hard, one life, then you watch.
- **Border** (blocks each way, every height, every dimension) and **combat logging** (15 seconds, with a warning and a small timer) as server settings.
- **On the screen**, each can be shown or hidden: combat timer, how long potions last, armor durability on the left, low fire.
- **Bot PvP:** 1v1 to 3v3 with bots beside you. **Shield Training:** a bot in plain diamond that always shields, or shields in a beat (slow, medium, fast), without rounds; when it dies it comes back.
- **Recipe book**, as in Java: every recipe, those you can make and those you cannot; one click lays it out.
- **Online:** your blows show at once instead of after the trip to the server and back; blocks you break no longer come back on a bad line; others move more evenly when the server is slow. The distance between you and the United States is still there: what the server alone can decide
  (who won a fight, what drops) still takes that long.
- **Elephants and gorillas** have young only as male and female.
- **The page loads itself again** when an update of the website arrives while it is opening.

## 6. Found and repaired on the way

- A hundred lamps going on and off took 29 ms of every tick, 323 at worst. Light is now worked out once per tick for all changes together: 2.5 ms, 21 at worst. Everything that changes light gains by it.
- The server could crash as a whole when it closed its helper threads while one was still packing land. They now finish first. (This was in the live game too.)
- Without a bed one gets up again up to 10 blocks from the world's starting point, as in Java, not always on the very same block. `/gamerule respawn_radius 0` gives the old way.
- Buckets and dispensers wash away crops, rails and torches, which drop. Before, nothing happened.
- Buttons, plates and carpets can be seen in the hand.
- Online, a player pushed by a piston could end up half inside the wall when a slow page or line heard of the push and its end at the same moment. Now they end up beside it, also when everything arrives half a second late in one lump.
- Online, a player you hit flies back at once, before the server has answered. When their page stuttered, or the answer came much sooner than reckoned, they could then slip back by up to three quarters of a block. In 29 measured hits since, it was a tenth of a block at most.
- Online, a horse that thought of a stroll just as you got on could jump by up to 0.7 of a block, because it went its own way until your first key had reached the server. A saddled horse now waits for its rider, as in Java.
- On phones, potion icons lay over the chat button, the combat timer was too near the pause button, and chat lines covered the coordinates. Each has its own place now, looked at on four phone sizes.

## 7. Tests

| | Files | Tests | Result |
| --- | --- | --- | --- |
| Rules and server, without a browser | 142 | 2048 | all passed in one run, with a real PostgreSQL |
| Real browser, computer | 55 | 164 | all pass, see below |
| Real browser, imitated phone | 21 | 33 | all pass, see below |

**What failed in the full browser run, exactly.** The one run over all 66 browser files gave 5 failures. Each was looked into; none was just run again until it was green:

- *The game's fault, repaired:* on phones, a potion icon covered the chat button.
- *The tests' fault, repaired:* a panda born weak eats to heal instead of sitting down; the picture comparison included command blocks, whose lights blink; a bee slipped into its hive between two looks;
  a room cut out of the Nether's rock sometimes opened a lava spring over the two players (this one then passed 30 times out of 30).

After the repairs all five passed. Ten browser files that show the screens changed by the phone repair were then run again; one, two players and redstone, failed for a reason that had not shown before, and that was the game's fault: the piston of section 6. It is repaired, has tests of its own, and that file passed 12 times out of 12 since.

Then 16 browser files that a change to online play could touch were run again: 14 passed, 2 failed, and both were repeated until the reason was clear:

- *Hits online:* once it was the tests' fault (a wild horse stood in the way and took the hit), and once the game's: the slipping back of section 6. Both are repaired; it passed 14 times out of 14 since.
- *Portals online:* the tests' fault. In a random world the portal in the Nether may find room only 16 blocks away; the way back is then too far from the first portal, and a new one is made, as in Java. The test now always uses the same world.

**The last run after those repairs**, on the finished code: 16 browser files (14 for online play, and those for bot teams and riding animals), 56 tests, every one passed the first time. The other 50 browser files were not run again after the last repairs, which touch only online play.

**What failed without a browser on the way.** Three full runs had one failure each before the clean one in the table: the horse of section 6 (the game's fault, repaired, with a test of its own), and a test that mistook the wool of a sheep, killed by a wild animal 70 blocks below, for what the players had dug up (the test's fault), and a test of how fast animals run in a fight that ran out of its five seconds while this computer was slow (it takes as long as in the live version, and has more time now). A fourth was found while repeating the riding test ten times: its horse ran off the end of too short a floor.

**Two browsers at once** (`onlineRedstone.spec`): a lever pulled by one lights the lamp for both; both switch the same circuit at the same moment; a piston moves for both; hoppers and a shared chest agree; dispenser and dropper; a cart; an ordinary player is refused commands and command blocks; a command block and a circuit go on after the server was shut down and started again.

**An old world:** made with the live version (8.7), opened with this one: every block the same (flowing water aside), and the inventory with armor and enchantments, a chest, a named cow. Redstone can be built in it, and it was saved and opened again.

**Old servers:** a creative, a survival and an arena server made by the live server program, in a PostgreSQL database (what yours uses) and in a file, then opened by the new one: accounts, passwords, roles, 370,000 blocks each (flowing water aside),
the chest, what players carried and where they stood are the same. A lamp with a lever works in it, seen by both players, and so do the owner's commands.

## 8. Speed

One tick of the server may take 50 ms.

| At work, all at once | Mean | Worst tick |
| --- | --- | --- |
| 100 fast clocks | 2.5 ms | 12 ms |
| 100 lamps, each on a clock of its own | 2.5 ms | 21 ms |
| 50 sticky pistons that never rest | 1.5 ms | 13 ms |
| 1000 hoppers | 0.6 ms | 1.4 ms |
| 16 fields of 225 dust, going on and off together | 4.3 ms | 51 ms |
| 40 minecarts | 0.7 ms | 1.8 ms |
| 100 command blocks, every tick | 2.1 ms | 4.7 ms |
| 40 clocks, 20 pistons, 320 hoppers and 10 carts | 2.7 ms | 14 ms |

The free server has a tenth of a processor, so there the same machines take many times as long. A few farms and doors are fine; hundreds of clocks would slow it down.

Without machines the update costs it next to nothing: a copy held to a tenth of a processor, the same world with 80 animals and monsters and one player, made 15.9 steps a second in the first 36 seconds, and 16.8 with the live version (one run each; that much is chance). Joining took 9.9 s and 8.8 s.

## 9. What is not there, or not known

- Commands of Java's that are missing: `worldborder` (it is a server setting), `tick`, `forceload`, `data`, `function`, `schedule`, `bossbar`, `team`, `advancement`, `attribute`, and `fill ... strict`.
- No crafter. No mace yet, so the mace limit for servers comes together with it.
- Not listened to, and not tried on a real phone, controller or graphics card (see above).
- No copper bulbs, sculk sensors, bells or lightning rods: the game does not have these blocks.
- In old worlds and servers flowing (not still) water may stand a little differently after opening; 8 to 15 cells of 370,000 did.
- Sixteen big fields of dust going on and off together can take one tick just over its 50 ms (51 at worst here).
- No failure is known that is still open.

## 10. Files and commit

Branch `stage-9`. The work is in commit `aed0cae` and those before it; the commit after that one only puts this number here.

Compared with the live version (`7060c78`): 230 files changed, 20164 insertions(+), 2102 deletions(-).

**New**

- `docs/`: `STAGE9_BRIEF.md`, `STAGE9_REPORT.md`, and `STAGE10_BRIEF.md` (your next brief, only kept there)
- `src/`: `version.ts`
- `src/audio/`: `categories.ts`
- `src/audio/bank/`: `redstone.mp3`
- `src/bot/`: `ShieldDummy.ts`
- `src/commands/`: `names.ts`, `reader.ts`, `rich.ts`, `tree.ts`
- `src/engine/`: `MovingView.ts`, `WorldBorder.ts`, `redstoneTiles.ts`, `sparks.ts`
- `src/engine/mobs/`: `cart.ts`
- `src/game/`: `gamerules.ts`
- `src/inventory/`: `creativeTabs.ts`, `fullness.ts`, `recipeBook.ts`
- `src/mobs/`: `carts.ts`
- `src/net/`: `blows.ts`
- `src/player/`: `shove.ts`
- `src/pvp/`: `training.ts`
- `src/server/`: `containers.ts`
- `src/server/commands/`: `Commands.ts`, `all.ts`, `args.ts`, `beings.ts`, `blocks.ts`, `cell.ts`, `locating.ts`, `scoreboard.ts`, `selectors.ts`, `source.ts`, `spawned.ts`
- `src/server/commands/list/`: `common.ts`, `house.ts`, `logic.ts`, `players.ts`, `world.ts`
- `src/server/mobs/`: `cart.ts`
- `src/server/redstone/`: `dispensers.ts`, `dust.ts`, `engine.ts`, `host.ts`, `pistons.ts`, `rails.ts`
- `src/ui/`: `CommandEditor.ts`, `CommandLine.ts`, `RecipeBook.ts`, `Titles.ts`, `richText.ts`
- `src/world/`: `models.ts`, `moving.ts`, `props.ts`, `rails.ts`, `redstoneBlocks.ts`, `signals.ts`
- `tests/e2e/`: `onlineBlow.spec.ts`, `onlineLifesteal.spec.ts`, `onlineRedstone.spec.ts`, `pvpTeams.mobile.spec.ts`, `pvpTeams.spec.ts`, `recipes.spec.ts`, `redstone.mobile.spec.ts`, `redstone.spec.ts`, `shieldTraining.mobile.spec.ts`, `shieldTraining.spec.ts`, `update.spec.ts`
- `tests/net/`: `commands.test.ts`, `lifesteal.test.ts`, `tunnel.test.ts`
- `tests/unit/`: `blows.test.ts`, `circuits.ts`, `command-blocks.test.ts`, `commands.test.ts`, `contraptions.test.ts`, `dispensers.test.ts`, `gamerules.test.ts`, `hoppers.test.ts`, `pistons-online.test.ts`, `pistons.test.ts`, `props.test.ts`, `pvp-teams.test.ts`, `rails.test.ts`, `recipe-book.test.ts`, `redstone-items.test.ts`, `redstone.test.ts`, `shield-training.test.ts`
- `tools/`: `measure-redstone.tool.ts`
- `tools/sounds/recipes/`: `redstone.py`

**Gone (its work is done by the redstone engine)**

- `src/server/`: `switches.ts`

**Changed**

- `./`: `README.md`, `index.html`, `package-lock.json`, `package.json`, `playwright.config.ts`
- `docs/`: `ARCHITECTURE.md`, `AUDIO_CREDITS.md`, `LIFESTEAL_BRIEF.md`, `ROADMAP.md`
- `server/`: `chunkWorker.ts`, `directory.ts`, `gateway.ts`, `hub.ts`, `room.ts`, `roomChunks.ts`, `workers.ts`
- `src/`: `main.ts`, `styles.css`
- `src/audio/`: `SoundEngine.ts`, `blocks.ts`, `effects.ts`, `names.ts`
- `src/audio/bank/`: `index.json`
- `src/bot/`: `BotClient.ts`, `Brain.ts`, `senses.ts`
- `src/engine/`: `AmbientFx.ts`, `ChunkRenderer.ts`, `HeldItem.ts`, `ItemEntities.ts`, `Particles.ts`, `TexturePainter.ts`, `itemModels.ts`, `mesher.ts`, `tiles.ts`
- `src/engine/mobs/`: `MobRenderer.ts`, `leads.ts`
- `src/engine/player/`: `PlayerRenderer.ts`
- `src/game/`: `App.ts`, `Game.ts`, `GameSounds.ts`, `protocol.ts`, `settings.ts`
- `src/input/`: `InputState.ts`, `KeyboardMouse.ts`, `bindings.ts`
- `src/interaction/`: `InteractionController.ts`, `breaking.ts`
- `src/inventory/`: `items.ts`, `recipes.ts`
- `src/mobs/`: `defs.ts`
- `src/net/`: `Online.ts`, `RemoteLink.ts`, `playback.ts`, `validate.ts`, `wire.ts`
- `src/player/`: `physics.ts`
- `src/pvp/`: `PvpSession.ts`, `arena.ts`, `kit.ts`, `match.ts`
- `src/save/`: `WorldStorage.ts`, `chunkCodec.ts`
- `src/server/`: `BlockUses.ts`, `GameServer.ts`, `PlayerStats.ts`, `WorldSim.ts`, `arrows.ts`, `blockEntities.ts`, `brewingStand.ts`, `enchantHits.ts`, `entities.ts`, `explosions.ts`, `fire.ts`, `menus.ts`, `mobSpawner.ts`, `moveGuard.ts`, `placement.ts`, `portals.ts`, `pvp.ts`, `spears.ts`
- `src/server/mobs/`: `Mob.ts`, `family.ts`, `finalize.ts`, `goals.ts`, `manager.ts`, `monsters.ts`, `pathfinding.ts`, `piglin.ts`, `places.ts`, `reins.ts`, `spawner.ts`, `villager.ts`
- `src/ui/`: `Chat.ts`, `Hud.ts`, `InventoryScreen.ts`, `MatchHud.ts`, `Menus.ts`, `OnlineMenus.ts`, `PvpMenus.ts`, `effectsView.ts`, `hudIcons.ts`, `icons.ts`
- `src/world/`: `ChunkManager.ts`, `World.ts`, `blocks.ts`, `fluids.ts`, `light.ts`, `netherBlocks.ts`, `rules.ts`, `shapes.ts`, `ticks.ts`, `uses.ts`
- `tests/e2e/`: `animals.spec.ts`, `atlas.spec.ts`, `bees.spec.ts`, `online.ts`, `onlineJoin.spec.ts`, `onlineLobby.spec.ts`, `onlineNether.spec.ts`, `onlinePortals.spec.ts`, `onlineTalk.spec.ts`
- `tests/net/`: `cheats.test.ts`, `saddle.test.ts`, `world.test.ts`
- `tests/unit/`: `beds.test.ts`, `duel.ts`, `hardcore.test.ts`, `light.test.ts`, `nether-blocks.test.ts`, `nether-growth.test.ts`, `stage5-items.test.ts`, `survival.test.ts`, `wild-family.test.ts`, `wild.test.ts`
- `tools/sounds/`: `build.py`, `licences.py`
