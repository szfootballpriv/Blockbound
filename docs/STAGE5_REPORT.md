# Stage 5 report — Expanded Mobs, Animals & Entity AI

This report covers what Stage 5 added, how it was tested, the results as they
happened, what it costs and what is missing. Everything was run in this
repository's own test setup: headless Chromium with SwiftShader (software
WebGL) on a cloud Linux container with four processor cores. **No real GPU,
phone or tablet was used.** The commit-by-commit account, with the known gaps
of each package, is in [STAGE5_PROPOSAL.md](STAGE5_PROPOSAL.md) section 4.4.

The game went from 7 kinds of mob to 48.

**Completed:** every mob in sections 1 and 2, breeding and babies, taming,
riding, leads and name tags, carrots and potatoes, wooden doors, dyes,
trading, potions, spawning, saving.
**Partly completed:** sounds (section 11): 35 of the 48 mobs share existing
footsteps and have no voice of their own yet. A sound rework is planned
separately.
**Not implemented:** listed in section 11.

## 1. Existing mobs audited

The audit is in [STAGE5_PROPOSAL.md](STAGE5_PROPOSAL.md) section 1. All seven
were kept and extended, none rebuilt.

| Mob | Already worked | Added in Stage 5 |
| --- | --- | --- |
| Pig | Wandering, panic, loot | Follows and breeds on carrots and potatoes, piglets |
| Cow | Same, follows wheat, milk | Breeding, calves |
| Sheep | Same, shearing, grazing | Breeding, lambs, dyeing, lamb colours |
| Chicken | Same, eggs, slow fall | Breeding, chicks, thrown eggs that hatch, jockeys |
| Zombie | Melee, sunburn, reinforcements on Hard | Armor and weapons, picking items up, leaders, door breaking, helmets against the sun, chicken jockeys, turning villagers, turning into drowned |
| Skeleton | Bow, strafing, hiding from the sun | Armor, hand-to-hand without a bow, fights with other mobs, spider jockeys, running from wolves |
| Spider | Climbing, leaping, calm by day | Jockeys, random effects on Hard |

All mobs also gained: pushing and cramming, targets that can be other mobs,
equipment, status effects, difficulty that grows with time spent in a place,
and riders.

## 2. New mobs

| Group | Mobs |
| --- | --- |
| Zombies, skeletons, spiders | husk, drowned, zombie villager, stray, bogged, cave spider |
| Other monsters | slime, silverfish, witch |
| Land animals | wolf, rabbit, fox, cat, ocelot, parrot, goat, polar bear, armadillo, panda, frog, tadpole, bat |
| Mounts | horse, donkey, mule, skeleton horse, llama, trader llama, camel |
| Water | cod, salmon, tropical fish, pufferfish, squid, glow squid, dolphin, turtle, axolotl |
| Others | bee, villager, wandering trader |

Each has its own original procedural model, texture and animation, a spawn
egg, its vanilla health, speed and size, and is saved with its chunk.

**Left out on purpose** (Minecraft's own invented characters): creeper,
enderman, warden, phantom, guardians, illagers, iron and snow golems,
mooshroom, sniffer, allay. Also not added: zombie horse, camel husk, nautilus.

## 3. Behaviour and AI

- **Navigation:** pathfinding on land with a cost for harmful blocks and
  doors, through water in three dimensions, and through the air. A mob that
  makes no progress gives its path up.
- **Fighting:** monsters find, chase and lose targets; mobs fight back at
  whoever hit them, mobs included; wolves, bees, polar bears, dolphins and
  zombies call others in; pets join their owner's fights.
- **Fleeing:** rabbits, foxes, cats and ocelots from players; skeletons from
  wolves; villagers from the undead; every animal when hurt.
- **Special moves:** foxes stalk and pounce, goats charge and lose horns,
  armadillos curl up, pandas sit and eat, frogs catch slimes with their
  tongue, pufferfish swell, axolotls play dead, slimes split, silverfish hide
  in stone, witches drink and throw potions, llamas spit.
- **Day and night:** foxes and villagers sleep, bees go home at night and in
  rain, undead burn in the sun, spiders calm down by day.
- **Taming:** wolf, cat, parrot, horse, donkey, mule, llama. Pets follow, sit
  and teleport to their owner. Ocelots and foxes can learn to trust.
- **Riding:** the server owns the mount and checks its rider's movement.
  Saddles, horse armor, chests, charged jumps, the camel's dash and second
  seat, skeleton horse traps in thunderstorms.
- **Villagers:** beds, work blocks, a daily routine, farming, sharing food,
  children, eleven trades with five levels, prices that move with demand and
  reputation, being turned by zombies and being cured.
- **Spawning:** by biome, light, time, height, ground or water, in groups,
  with separate limits for monsters, animals, water animals, fish, axolotls
  and bats. Monsters disappear with distance; animals, pets, and named,
  traded or picked-up-item mobs stay.

## 4. Breeding, food and babies

- Breeding foods as in vanilla, love mode with hearts, a 5-minute wait for
  the parents, babies that take 20 minutes to grow and grow faster when fed.
- Babies have their own proportions, follow a parent and drop nothing.
- Inheritance: lamb colour from both parents, wolf and cat coats and owners,
  horse coats and strength, mules from a horse and a donkey, panda genes, a
  rare blue axolotl.
- Eggs instead of babies: thrown chicken eggs, frogspawn, turtle eggs that
  hatch at night on the turtle's home beach.
- Carrots, potatoes, baked and poisonous potatoes: planting, growing, bone
  meal, harvesting, eating. No beetroot, as asked.

## 5. Doors and difficulty

- Wooden doors in six woods: two halves, hinges, double doors, collision,
  saving, one drop.
- Zombies that can break doors do so **only on Hard**, in 12 seconds, with
  cracks showing, and the door drops nothing. On Peaceful, Easy and Normal
  they never do. Both sides of this are unit-tested, and a zombie breaking a
  door on Hard is also played through in a browser test.
- Villagers open and shut doors.
- Also by difficulty: spawn equipment, spider effects (Hard), husk hunger,
  cave spider and bee poison, and villagers killed by zombies turning (never
  on Easy, half on Normal, always on Hard).

## 6. Dyes and sheep

- 16 dyes with vanilla recipes from flowers, bone meal, lapis, ink sacs and
  smelted cactus, and their mixes. Brown dye has no natural source, as there
  is no cocoa.
- 16 wool colours. A dyed sheep shows its colour, gives that wool when shorn
  or killed, grows it back in that colour, and keeps it through saving.
- Lambs take the mix of their parents' colours where the two dyes mix.
- Dyes also colour wolf and cat collars.

## 7. Drops and interactions

- Every mob has its vanilla drops, with the player-kill conditions, meat
  cooked when it burned to death, and nothing from babies. Goats, foxes (but
  for what they carry), bats, bees, axolotls, silverfish and villagers drop
  nothing, as in vanilla.
- Saddles, chests, armor and held items come back out when their wearer dies.
- Interactions: milking, shearing (sheep, bogged), dyeing, brushing, buckets
  for fish, axolotls and tadpoles, honey, saddling, leads, name tags, trading,
  curing.
- No XP, as asked.
- A mob in a chunk that unloads comes back exactly once. Riders are saved
  inside their mount so that neither is lost or doubled.
- New in the last package: cookies exist now (villagers sell them), so a
  cookie kills a parrot, as in vanilla.

## 8. Tests and exact results

| Check | Result |
| --- | --- |
| Type check | clean |
| Unit tests | 711 of 711 passed (57 files) |
| Browser tests, desktop and touch | 78 tests. In the last full run 76 passed and 2 failed; both failures were mistakes in the tests, and both tests passed after correction (3 of 3 and 2 of 2 repeats) |

**There is no single full browser run in which everything passed at once.**
The game's code did not change after the last full run, only those two tests
did. The runs of this last package, as they happened:

1. **First run: 73 of 75 passed.** The furnace test read the arrow late on a
   busy machine (it now compares it with the furnace's real progress), and the
   touch sprint test's double tap was stretched (now timed like a finger).
2. **A run on newer code, stopped early to speed up path finding.** The new
   crowd test had failed on desktop and touch: it demanded an exact number of
   mobs, but a few die at night. It now asks for nearly all of them.
3. **A run stopped with 6 tests to go: 2 failures.** One was a real bug (mobs
   suffocating, below). The other was the fire test mistaking a dropped flower
   for the stick it had thrown in.
4. **Last full run: 2 failures.** One test held the mouse button too long and
   broke a second block. The other did not walk to a harvest that had hopped
   out of reach; reproducing it showed all four carrots lying 1.1 blocks away.

Bugs in the game that this package found and fixed:

- Mobs at the edge of the loaded land suffocated while the world loaded (a pig
  in 91 ticks, a salmon in 21), because land not loaded yet counted as rock.
- A body a rounding error past a wall was no longer held by it and could move
  into it, about once in 2,000 contacts.
- Mobs could not see past partial blocks such as an open door.
- Path finding asked the same of each cell many times. It gives the same paths
  (4,500 compared, none different) in about a third of the time.
- Breaking cracks were drawn as a pale blob on a full cube, whatever the
  block's shape.
- Double-tapping to fly from the ground could fail on touch screens.

## 9. Regression of Stages 1–4

The browser tests of Stages 1 to 4 are part of the runs above: menus, world
creation, movement, mining, building, saving, fluids, weather, crafting,
furnaces, food, armor, combat, hardcore, screen sizes, touch controls, the
packed texture atlas, and a long survival playthrough with three reloads. In
the last full run all of them passed except the "hold to break" test described
above, which passed 3 of 3 times once corrected. No feature of Stages 1 to 4
is known to be broken.

## 10. Performance

Measured on the final game code. A server tick has 50 ms.

| Mobs loaded | Typical tick | 95% of ticks under | Slowest tick |
| --- | --- | --- | --- |
| 0, night | 0.2 ms | 0.2 ms | 0.6 ms |
| 50, night | 1.2 ms | 2.7 ms | 5.2 ms |
| 100, night | 2.0 ms | 9.2 ms | 15.1 ms |
| 150, night | 2.9 ms | 10.0 ms | 20.3 ms |
| 150, day | 3.3 ms | 9.9 ms | 17.9 ms |
| 300, night | 9.7 ms | 20.5 ms | 32.9 ms |

- One path of up to 16 blocks: 1.6 ms typically, 4.9 ms at the 95th percentile.
- Saving 169 chunks with 136 mobs: 135 ms, 0.28 KB a mob. Decoding: 123 ms.

Crowds in view, in the browser with software rendering:

| | Mobs | Median frame | 95% of frames under | Draw calls |
| --- | --- | --- | --- | --- |
| Desktop | 0 | 66.6 ms | 150 ms | 108 |
| Desktop | 44 | 66.7 ms | 150 ms | 157 |
| Desktop | 139 | 83.3 ms | 200 ms | 258 |
| Emulated phone | 0 | 50.0 ms | 100 ms | 42 |
| Emulated phone | 45 | 66.7 ms | 133 ms | 94 |
| Emulated phone | 139 | 83.3 ms | 183 ms | 192 |

These frame times come from a processor drawing the picture without a graphics
card. They show how much a crowd adds, **not** the frame rate of a real
computer or phone, which was not measured.

Travelling through new land for 47 seconds: a steady 339 chunks, memory between
112 and 153 MB without growing steadily, 122 draw calls, 48 MB of meshes.

## 11. Known limitations and unfinished features

**Sounds.** The synthesized sounds are the weakest part of the game. The mobs
added after the first four variants have no voices, only footsteps; goat
horns cannot be blown. The rework waits for its own go-ahead.

**Waiting for structures and biomes.** There are no villages, so villagers
come from spawn eggs, breeding and cures. Cats, camels, cave spiders and
axolotls come only from spawn eggs. Dolphins lead to no treasure. Horse armor
other than leather is only in the creative inventory.

**Waiting for other features.** No brewing, enchanting or XP. The loom,
smithing table, fletching table and brewing stand only give villagers work.
No librarians or cartographers. Trades that vanilla enchants are sold plain.
No anvil: a name tag asks for its name. Pigs cannot be ridden. No fence
gates, campfires (so nothing calms bees), silk touch, honey blocks, candles,
kelp, coral or tipped arrows. Drowned carry no tridents.

**Smaller differences from vanilla.** Villagers do not gossip or ring bells.
Wandering traders do not open doors. Composters and cauldrons collide as full
blocks, and cauldrons do not fill in the rain. Barrels and animals' chests do
not open visibly. Lead knots cannot be punched off. The recipe for leads was
not confirmed against the newest version.

**Existing worlds.** Bamboo jungles, seagrass, bee nests and infested stone
appear only in chunks generated from now on.

**Testing.** Software rendering only. Multiplayer is covered by two-player
unit tests, not by a network, which the game does not have yet.

## 12. Files and systems changed

185 files changed, 30863 insertions(+), 1082 deletions(-) since the Stage 5 plan. The main places:

| System | Files |
| --- | --- |
| Mob entity, manager, spawning, path finding | `src/server/mobs/{Mob,manager,spawner,pathfinding,goals,finalize,difficulty}.ts` |
| Behaviour by kind | `src/server/mobs/{monsters,tamable,cat,fox,rabbit,parrot,goat,panda,armadillo,frog,horse,llama,leash,water,turtle,bee,slime,witch,villager,trader,places}.ts` |
| Definitions, trades, effects | `src/mobs/{defs,trades,effects}.ts`, `src/inventory/{items,recipes,potions}.ts` |
| Server rules around them | `src/server/{GameServer,WorldSim,menus,blockEntities,thrown,hive,composting}.ts` |
| Models, animation, textures | `src/engine/mobs/*`, `src/engine/{TexturePainter,workTiles,mountTiles,beeTiles,waterTiles,monsterTiles}.ts` |
| Blocks and world generation | `src/world/blocks.ts`, `src/world/gen/OverworldGenerator.ts`, `src/engine/mesher.ts` |
| Client, controls, screens | `src/game/{Game,App,protocol}.ts`, `src/input/TouchControls.ts`, `src/ui/*` |
| Sound engine and Sound Test | `src/audio/*` |

Also changed on request: the touch controls, now a D-pad with sneak in the
middle and jump on the right.
