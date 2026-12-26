# BLOCKBOUND roadmap and progress

BLOCKBOUND is built in stages, each ending with tested, committed work. The
long-term goal is parity with Minecraft Java Edition's gameplay systems.
"Done" below means implemented **and** covered by tests (unit and/or real
browser tests); anything only partly there is listed as such.

## Stage 1 — Core World ✅

Voxel engine (16×256×16 columns, worker generation and meshing), deterministic
generation, player physics at 20 TPS with vanilla constants, breaking and
placing with vanilla break times, hotbar and inventory, IndexedDB saves,
menus and settings, desktop and touch controls, integrated authoritative
server and a JSON-safe protocol.

## Stage 2 — Advanced World Generation & Exploration ✅

| Area | Status |
| --- | --- |
| Terrain: plains, hills, valleys, plateaus, mountains (jagged and stony peaks, slopes), coastlines, overhangs | Done: 1.18-style climate noise plus a 3D density lattice |
| Biomes: plains, forest, birch forest, dark forest, taiga, snowy plains, snowy taiga, desert, savanna, jungle, swamp, badlands, mountains, beaches, rivers, ocean, deep ocean | Done (37 biomes including variants such as flower forest, meadow, savanna plateau, sparse jungle, bamboo jungle, wooded and eroded badlands, frozen and warm oceans) |
| Biome colours: grass, foliage, water, water fog, sky | Done, blended across borders |
| Trees: oak, birch, spruce, jungle, acacia, dark oak in several shapes | Done (14 kinds including fancy oak, pine, mega jungle, huge mushrooms) |
| Plants: grass, ferns, flowers, two-tall plants, mushrooms, cacti, dead bushes, sugar cane, lily pads, vines | Done, with survival rules |
| Caves: cheese caverns, spaghetti and noodle tunnels, ravines, flooded caves, lava below y 10 | Done |
| Ores: coal, iron, copper, gold, redstone, lapis, diamond, emerald plus granite, diorite, andesite, dirt and gravel blobs | Done, vanilla vein shapes and heights |
| Water: oceans, deep oceans, lakes, rivers, beaches, shorelines, springs and waterfalls, underwater terrain | Done |
| Flowing water and lava (vanilla rules), obsidian/cobblestone/stone | Done |
| Sky and block light engine with incremental relighting | Done |
| Weather: rain, thunder, snow, sky darkening, snow cover and ice | Done (no lightning yet) |
| Exploration: streaming, seamless borders, cave occlusion culling, modified-chunk saving | Done |
| Visuals: Java-style 3D clouds, water sky reflection and sun glint, sun halo, terrain fade-in | Done |
| Old Stage 1 worlds keep their terrain (generator versioning) | Done |

Prepared but not implemented (by design for this stage):

- Mineshafts and other structures: a reserved step in the generator pipeline.
- The Deep Dark and other cave biomes: the carver stage produces the cave
  regions they would decorate; the world is still 0–255 high (1.18 extends it
  to −64–319, which would need a new chunk format).

## Stage 3 — Survival ✅

| Area | Status |
| --- | --- |
| Dropped items: physics, merging, pickup with animation, throwing (Q, Ctrl+Q, outside the window), despawn, tracking range, saved in chunks | Done |
| Tools: wood, stone, iron, gold and diamond pickaxes, axes, shovels, hoes and swords, plus shears; tiers, harvest levels, vanilla speeds and durability, breaking | Done |
| Crafting: 2×2 inventory grid, 3×3 crafting table, shaped/shapeless/tag recipes (43), shift-click crafting | Done |
| Furnaces: 9 smelting recipes, vanilla fuel times, lit state and light, progress decay, facing, contents spilled when broken, saved in chunks | Done |
| Health and hunger: FoodData exhaustion, saturation, regeneration and starvation; sprint limit; eating | Done (2 foods: apple, mushroom stew; more come with mobs and crops) |
| Damage: fall, lava, fire, drowning, suffocation, cactus, void; immunity frames; hurt effects | Done |
| Death and respawn: inventory scatter, death messages, death screen, respawn at spawn, saved while dead | Done |
| HUD: hearts, hunger, air, durability bars, fire overlay, hurt flash | Done |
| Particles: block break, mining, eating, tool break | Done |
| First-person hand and held item with vanilla animations | Done |
| Saving: inventories (incl. crafting grid), dropped items, furnace contents, survival stats | Done |
| Multiplayer-ready: per-player server state, broadcasts by range, teleport ids | Done (tested with two players in unit tests) |

Not in Stage 3:

- Mobs, combat, armour. *Mobs and combat done since; armour not yet.*
- Difficulty settings (fixed at Normal). *Done since; see below.*
- Beds and spawn points. *Done since.*
- Sneaking. *Done since.*
- Sounds. *Done since.*

## Stage 3 follow-up — closing the survival gaps (done)

| Area | Status |
| --- | --- |
| Difficulty: Peaceful/Easy/Normal/Hard at creation and in Options, operator-only, lockable, saved; starvation, regeneration and fire follow it | Done |
| Sneaking: crouched pose and eye height, 30% speed, no walking off edges, places against menu blocks; desktop Shift and a touch toggle | Done |
| Fire: 16 ages, vanilla spread/burn odds, rain, burnt blocks leave no loot, lava ignites, flint and steel, punching fire out, burning items, smoke and flame particles, animated fire and lava | Done |
| Day and night: vanilla time curve, sun, 8-phase moon, stars, sunrise/sunset glow, darker blue-tinted nights, saved clock | Done |
| Lightning: strikes in thunderstorms, fire on Normal/Hard, damage, vanilla bolt shape and sky flash | Done |
| Torches: standing and wall torches, light 14, crafted from coal or charcoal, flame and smoke | Done |
| Beds: placing, sleeping at night or in storms, skipping the night with every player asleep, respawn points (saved), Leave Bed screen and sleep fade | Done |
| World behaviour: falling sand and gravel (entities, saved), buckets (water, lava, lava fuel), saplings and tree growth, leaf decay with placed leaves kept, sugar cane and cactus growth, farming (hoe, farmland moisture, wheat stages, trampling) and bread | Done |
| Sounds: procedural block, step, mining, eating, damage, fall, fire, lava, furnace, bucket, rain and thunder sounds with vanilla volumes, pitches and timing; positional with 16-block falloff; rain muffled indoors; underwater muffling; master volume | Done |
| Java-accurate first-person hand and attack cooldown | Done |
| Mobs and combat: pig, cow, sheep, chicken, zombie, spider and skeleton with vanilla stats and goal AI, A* pathfinding, natural spawning and despawning, melee combat (crits, sweeps, knockback, armor), loot and cooked meat, arrows and the player bow, monsters blocking sleep; original models, skins and sounds | Done (no player armor or mob equipment yet) |
| Hardcore: a world option locked at Hard with one life, hardcore hearts, "Game over!" and spectating afterwards (spectator mode: no-clip flight, no interaction, ignored by mobs), world list badge | Done |

## Stage 4 — Advanced Survival, World Interaction & Progression ✅

| Area | Status |
| --- | --- |
| Stage 3 audit: duplication and loss fuzzing (two players, furnaces, crafting, throwing), non-integer slot bug fixed, crafting-grid overflow kept on save | Done |
| Tools: durability, effectiveness, repair in the crafting grid (vanilla RepairItemRecipe), container remainders | Done |
| Armor: 20 pieces in 5 materials, vanilla points, toughness and durability, equip by use or slot, wear per hit, armor bar, death drops, saved | Done |
| Inventory: armor slots, a 3D player preview wearing the armor, redrawn armor icons | Done |
| World interaction: bone meal (crops, saplings, grass, tall plants), milking cows and drinking milk, logs placed on their side | Done |
| Mobs: zombie reinforcements on Hard, skeletons keeping their paths out of the sun | Done |
| Sounds: burning and drowning hurt voices, armor equip sounds, bone meal, milk and drinking | Done |
| Spectator scroll-wheel flight speed; touch fullscreen and landscape lock | Done |
| Texture atlas packed two tiles per layer on GPUs with fewer than ~330 array layers (WebGL2 guarantees 256) | Done (tested on SwiftShader with packing forced; no real 256-layer device tried) |
| Creative inventory armor slots | Done |
| New creative worlds start with an empty hotbar, as in vanilla | Done |
| Tests: unit, e2e desktop and mobile, a fresh-world survival playthrough with repeated save and reload, packed-atlas pixel comparison | Done: 303/303 unit; all 53 browser tests passed on the final code (see the Stage 4 report for every run, including failures) |

Full details, test results and measured performance:
[STAGE4_REPORT.md](STAGE4_REPORT.md).

## Known limitations (Stages 1–4, brought up to date)

Everything below is missing or simplified on purpose, and recorded so later
stages can pick it up. Nothing here is a bug in an existing system.

**Progression** (experience, enchanting and brewing came with Stage 7; its own
gaps are in [STAGE7_REPORT.md](STAGE7_REPORT.md))

- Phantom membranes, dragon's breath and melons are sold by the wandering trader
  until phantoms, the End and melon plants exist.

**Armor, tools and items**

- No armor trims or dyed leather armor.
- No tridents or tipped arrows.
- Repeated gathering in the long playthrough test is stood in for by giving
  items (each kind of gathering is done for real once).

**Mobs** (48 kinds since Stage 5; its own gaps are in
[STAGE5_REPORT.md](STAGE5_REPORT.md) section 11)

- Creepers, endermen and other Minecraft-specific characters are left out
  on purpose.

**World and blocks**

- No trapdoors, fence gates or placeable chests (Stage 5 added doors and
  fences; a chest can only be put on a donkey, mule or llama). Fence gates
  are left for a later stage.
- No structures (villages, mineshafts, dungeons, temples) and no cave
  biomes (Deep Dark, lush and dripstone caves); the world is 0–255 high.
- No redstone, stripped logs or wood blocks; only logs have an axis.
- Big (2×2) spruce trees do not grow.
- No powder snow. Beds come only in white.

**Platform, rendering and audio**

- No real GPU, phone or tablet has been tested; all measurements are
  software rendering (SwiftShader).
- iPhone Safari cannot go fullscreen or lock orientation.
- No third-person view, so other players have no body model yet.
- Translucent water and ice are sorted per section, not per face.
- Multiplayer is prepared (per-player server state, JSON protocol) but the
  server is not yet behind a network transport.

## Stage 5 — Expanded Mobs & Entity AI ✅

Builds on the existing pig, cow, sheep, chicken, zombie, spider and
skeleton: an audit of their implementation and a work-package plan are in
[STAGE5_PROPOSAL.md](STAGE5_PROPOSAL.md). Approved with mob variants (husk,
drowned, stray, cave spider), wooden doors, carrots and potatoes, and dyes.
What came of it, with test results, measurements and known gaps:
[STAGE5_REPORT.md](STAGE5_REPORT.md). The sounds were redone in Stage 8.5.

Summary of the scope:

- Shared entity foundations: mob-to-mob and mob-to-player pushing, targets
  that can be mobs as well as players, a riding (passenger) system, and
  equipment slots for mobs.
- Animals: breeding, baby animals that grow up and follow their parents,
  thrown eggs hatching chicks, and the foods that make it work.
- Monsters: equipment by local difficulty and item pickup, leader zombies,
  spider and chicken jockeys, Hard-mode spider effects, mob infighting,
  helmets shading undead from the sun.
- AI and navigation: the new goals, path handling around the new
  behaviour, and a measured performance budget for many mobs.
- Visuals and sound: baby models, equipment on mob models, jockeys, egg and
  breeding particles, new sounds.
- New mobs: land animals (done, from the wolf to the frog and the bat),
  mounts with leads and name tags (done), water mobs (done), bees (done), slimes, silverfish,
  bogged and witches (done), villagers, zombie villagers and wandering
  traders (done).
- Saving, sync and multiplayer safety for all of it; full regression and a
  Stage 5 report.

## Stage 6 — PvP Bot & Combat AI (complete)

A practice mode of its own, entered from the main menu beside Singleplayer: an
arena, a bot that fights by the player's own combat rules, four difficulty
levels, loadouts and rematches. The full brief is in
[STAGE6_BRIEF.md](STAGE6_BRIEF.md), and what was built, tested and left out in
[STAGE6_REPORT.md](STAGE6_REPORT.md).

- Combat core: players hitting players, sprint resets, exact knockback,
  shields and axes that disable them, the offhand, cobwebs.
- Three sealed arenas, kits, rounds with a full reset, a kit editor.
- A bot with a player's body and limits, delayed senses and four skill levels.
- Setup, match, result and pause screens for mouse and touch.

## Stage 6.5 — Advanced Combat & Equipment (complete)

Crossbows, and a second look at every weapon, shield, bow and piece of armor,
in survival and against the bot. The full brief is in
[STAGE6_5_BRIEF.md](STAGE6_5_BRIEF.md), the results in
[STAGE6_5_REPORT.md](STAGE6_5_REPORT.md).

- Crossbows, tripwire hooks and snowballs, craftable and in creative.
- Shields, arrows, eggs and snow brought in line with the newest Java version.
- A bot that uses all of it, minds its footing and sidesteps far shots.
- Asked for on the way: a scroll wheel setting that also tames Apple mice, and
  a fullscreen option with F11.

## Stage 7 — XP, Enchanting & Brewing (complete)

One chain from the first orb to the last potion, worked by the same rules as
Java's newest version. The full brief is in [STAGE7_BRIEF.md](STAGE7_BRIEF.md),
the results in [STAGE7_REPORT.md](STAGE7_REPORT.md).

- Experience: orbs, levels, every source the game has, death and saving.
- Enchanting table and bookshelves, 31 enchantments, anvil, grindstone.
- Brewing stand, 42 potions in three forms, 26 status effects, lingering clouds.
- Librarians, enchanted wares, enchanted monsters; kits and a bot with potions.

## Stage 7.5 — Online Multiplayer & Servers (complete)

The single-player `GameServer`, run by a Node process for many players at once. The brief is
in [STAGE7_5_BRIEF.md](STAGE7_5_BRIEF.md), how it is built in [MULTIPLAYER.md](MULTIPLAYER.md), how to put it
online in [HOSTING.md](HOSTING.md), the results in [STAGE7_5_REPORT.md](STAGE7_5_REPORT.md).

- Accounts, sessions, profiles, statistics; SQLite or PostgreSQL.
- Shared worlds that last, survival, combat and arenas; checks against cheating.
- Servers with settings, roles, passwords, invitations, kicks and bans; a browser.
- Friends, parties, chat, mute, block, report. Coming back by itself after a cut line.

## Stage 8 — The Nether (complete)

A second dimension with a survival progression of its own. The brief is in
[STAGE8_BRIEF.md](STAGE8_BRIEF.md), the results, gaps included, in [STAGE8_REPORT.md](STAGE8_REPORT.md).

- Worlds of several dimensions, alone and on servers; portals for players, mobs and things.
- Five biomes, their blocks and plants, fossils, fortresses, bastions, loot, spawners.
- Ten Nether mobs and the enderman, bartering, striders to ride.
- Quartz, ancient debris, smithing table, netherite; respawn anchors, explosions, soul fire, magma.
- Asked for on the way: skins to draw or import, netherite and splash potions in PvP kits.

## Stage 8.5 — Nether Completion & Sound (awaiting approval)

What Stage 8 left out, then every sound anew. The brief is in [STAGE8_5_BRIEF.md](STAGE8_5_BRIEF.md), the results in
[STAGE8_5_PART1_REPORT.md](STAGE8_5_PART1_REPORT.md) and [STAGE8_5_PART2_REPORT.md](STAGE8_5_PART2_REPORT.md).

- Signs, shelves, lanterns, campfires, lodestones, pumpkins, banners, trims, spears, jukebox, fishing.
- Happy ghasts, phantoms, endermites; bubble columns, ruined portals, all kinds of things through portals.
- A sound engine with places, priorities, limits and categories; recordings with licences; music.
- Asked for on the way: key binds, superflat worlds, coordinates, Sneak and Sprint held or switched on.

## Stage 8.6 — Wildlife Expansion & Deep Caves (live since 24 December)

The brief is in [STAGE8_6_BRIEF.md](STAGE8_6_BRIEF.md), the results in [STAGE8_6_REPORT.md](STAGE8_6_REPORT.md).

- Thirteen wild animals with tempers, sprints, hunting, families and health plates.
- Motor boat, iron expedition boat, submarine.
- The Overworld from y −64, deepslate, tuff, the newest ore heights, giant caves and lakes.
- Controllers.

## Update 8.7 — Smoother Online Play, Clips and Animal Fights

The results are in [STAGE8_7_REPORT.md](STAGE8_7_REPORT.md).

- Faster joining and cheaper steps on a small server; mounts and boats that answer at once.
- Faster pictures; clips; Fullbright; mouse buttons as keys; fuller leaves; spears in PvP kits.
- Three times the animals, which fight their rivals, mend after a meal and leave meat of their own.

## Stage 9 — Redstone, Commands & Automation

The brief is in [STAGE9_BRIEF.md](STAGE9_BRIEF.md), the results in [STAGE9_REPORT.md](STAGE9_REPORT.md).

- Redstone with Java's timing, pistons, hoppers, dispensers, droppers, rails and minecarts.
- Commands with permissions for every one of them, game rules, command blocks.
- Pages in the creative inventory.

In the same update: Lifesteal and Hardcore servers, borders, combat logging ([LIFESTEAL_BRIEF.md](LIFESTEAL_BRIEF.md)); team fights and
Shield Training against bots; the recipe book; blows, breaking and placing online that show at once. The server stays where it is.

## Stage 10 — Structures, Dungeons & Exploration

The brief is in [STAGE10_BRIEF.md](STAGE10_BRIEF.md), the results in [STAGE10_REPORT.md](STAGE10_REPORT.md).

- Villages, outposts, mansions, temples, monuments, wrecks, ruins, mineshafts, dungeons, strongholds, ancient cities, trial chambers.
- Villagers with a home, work and hours; iron golems; the illagers, guardians, the warden and the breeze.
- Loot, maps, archaeology; the mace and wind charges.

## Stage 11 — End Dimension & Boss Progression

The brief is in [STAGE11_BRIEF.md](STAGE11_BRIEF.md), the results in [STAGE11_REPORT.md](STAGE11_REPORT.md).

- The End: main island, pillars, void, outer islands, chorus, portals, gateways, a world of its own that is saved.
- The Ender Dragon and her crystals, for one player or many; called back with four crystals.
- End cities, ships, shulkers; shulker boxes, elytra, fireworks, dragon egg, head and breath.

In the same update: Mace Scenarios, Stun Slam practice, an immortal bot, totems in kits, a higher arena, name tags that show dimly through blocks,
wind charges and ender pearls that work on each other.

## Stage 12 — Advanced World Generation, Caves & Exploration

The brief is in [STAGE12_BRIEF.md](STAGE12_BRIEF.md), the results in [STAGE12_REPORT.md](STAGE12_REPORT.md).

- Generator version 6: Java's climate, height and surface rules, all 68 biomes, cave biomes, ore veins, geodes, reefs, icebergs, up to y 320. Older worlds keep their own land.
- The blocks, plants, woods and creatures of these biomes; the Wither; sulfur cubes, copper golems, sniffers, nautiluses, allays.
- Every potion of Java's and tipped arrows; copper tools and armor; abandoned camps.
- The goal from here on is everything Java Edition has. [PARITY.md](PARITY.md), written by a tool from Java's own lists, says what is there and what is missing.

## Later stages (planned)

Order may change; each item lists what already exists to build on.

- **Combat additions:** tridents with their four enchantments. Maces (with a server setting for how many), melee, bows, crossbows,
  shields and player armor are done.
- **Texture pass:** items and blocks another step closer to
  the newest Java version. Swords, tools, bows, crossbows, ingots, gems, coal,
  raw metals, armor and a few small items were redrawn in Stage 6.5; food, dyes and
  blocks are still to be gone over.
- **PvP extras:** several saved kits, and teams on PvP servers (against bots they are there).
- **Block behaviour:** waterlogging, crafters.
  Falling blocks, plants, buckets and bone meal are done.
- **Raids** and patrols. The structures are there since Stage 10, ravagers since Stage 12.
- **Boats of wood** and boats with chests, the beacon and the conduit.
- **Colours:** beds, candles, concrete, glazed terracotta, stained panes, bundles, cushions; cake, item frames, paintings, armor stands, ender chests.
- **Audio:** more music.

## Progress log

| Date | Milestone |
| --- | --- |
| Stage 1 | Core World complete and pushed |
| Stage 2 | Generator v2, light engine, fluids, world simulation, weather, cave culling, Stage 2 tests |
| Stage 3 | Dropped items, tools, crafting, furnaces, health, hunger, damage, death and respawn, particles, first-person hand, Stage 3 tests |
| Follow-up | Difficulty, sneaking, fire; day/night and lightning; torches, beds and respawn points |
| Follow-up | Falling blocks, buckets, saplings and leaf decay, cane and cactus growth, farming and bread; in-memory saves where IndexedDB is blocked |
| Follow-up | Java-accurate first-person hand: upright item models (atlas v fix), firstperson_righthand transform, attack strength with the equip dip and crosshair indicator, miss time, view bob, hurt and death roll as in vanilla, fixed 70° hand FOV |
| Follow-up | Procedural sounds (synthesized in a worker) for blocks, steps, mining, eating, pickups, damage, falls, fire, lava, furnaces, buckets, rain and thunder; master volume |
| Follow-up | Farm animals and melee combat; zombies, spiders and skeletons with vanilla AI, natural spawning and despawning; arrows and the player bow; monster sounds |
| Follow-up | Hardcore worlds and spectator mode |
| Stage 4 | Armor and the 3D inventory player, repair, item-conservation fuzzing and fixes, bone meal, milk, log axis, zombie reinforcements, sun avoidance, hurt voices, spectator flight speed, touch fullscreen |
| Stage 4 follow-up | Packed texture atlas for GPUs with few array layers, creative armor slots, empty hotbar in new creative worlds, test hardening; roadmap and limitations updated; Stage 5 proposed |
| Stage 6 | PvP Bot mode: shields, offhand, cobwebs, other players' bodies, three arenas, matches with full resets, a bot with four skill levels, kit editor; Java's attack bar and inverting crosshair |
| Stage 6.5 | Crossbows, tripwire hooks, snowballs; shield and projectile accuracy; bot with crossbow, snowballs and better footwork; scroll wheel setting, fullscreen option |
| Stage 7 | Experience, enchanting table, 31 enchantments, anvil, grindstone, brewing stand, all potions and effects, lingering clouds, librarians and lecterns, enchanted trades and monster gear, enchantments and potions in PvP kits and the bot's use of them |
| Stage 7.5 | Multiplayer server, accounts, player-made servers, server browser, friends, parties, invitations, chat, online practice arenas, movement checks, hosting set-up |
| Stage 8 | The Nether: dimensions, portals, five biomes, structures, mobs, bartering, netherite, explosions, anchors; player skins; netherite and splash potions in PvP |
| Stage 8.5 | The Nether's missing blocks, items and creatures; key binds; all sounds replaced by licensed recordings, music, Nether ambience, volume settings; superflat worlds, coordinates, Sneak and Sprint held or switched on |
| Stage 8.6 | Thirteen wild animals with families; three boats; the world down to y −64 with giant caves; controllers |
| Update 8.7 | Less lag online, faster pictures, clips, Fullbright, mouse buttons as keys, spears in PvP kits; animal fights, healing and meat |
| Stage 9 | Redstone, pistons, hoppers, dispensers, rails and minecarts, commands, command blocks; Lifesteal and Hardcore servers, bot teams, Shield Training, recipe book, online lag hidden |
| Update 9.5 | Clip gallery, Mods screen, waypoints; calmer caves, weaker skeletons, steadier skins and blows online, less lag on the free server |
| Update 9.6 | Single-player much faster with many animals about: no overcrowded land, and those far off rest while the page is busy |
| Update 9.7 | Online: everything one does shows at once instead of after the trip to the server and back; friends are shown sooner and move evenly; arrows count where they were seen to strike |
| Stage 10 | Structures of the Overworld above and below the ground, village life, trial chambers, the ancient city, loot, maps, archaeology; mace, spear enchantments and attribute swapping; more critical hits and ender pearls for the bot; clips with sound |
| Stage 11 | The End: islands, dragon, gateways, cities, ships, shulkers and their boxes, chorus, elytra, fireworks; mace training and an immortal bot |
| Stage 12 | Java's own land with all 68 biomes, cave biomes, geodes, reefs, five woods; creepers, the Wither and sixteen more creatures, six new wild animals; all potions and tipped arrows; copper gear; a list of what Java has and we lack |
