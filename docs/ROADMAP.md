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
| Biomes: plains, forest, birch forest, dark forest, taiga, snowy plains, snowy taiga, desert, savanna, jungle, swamp, badlands, mountains, beaches, rivers, ocean, deep ocean | Done (36 biomes including variants such as flower forest, meadow, savanna plateau, sparse jungle, wooded and eroded badlands, frozen and warm oceans) |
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
| Tests: unit, e2e desktop and mobile, a fresh-world survival playthrough with repeated save and reload | See the Stage 4 report |

## Stage 5 and later (planned)

Order may change; each item lists what already exists to build on.

- **More mobs and combat:** mob equipment, more mobs, shields and
  crossbows. Mobs, AI, spawning, melee, bows and player armor are done.
- **Progression:** experience, enchanting and anvils.
- **Block behaviour:** redstone basics, stripped logs and wood blocks.
  Falling blocks, plants, buckets and bone meal are done.
- **Structures:** villages, mineshafts, dungeons, desert and jungle temples.
- **Taller world and cave biomes:** −64 to 319 world height, Deep Dark, lush
  and dripstone caves.
- **Other dimensions:** Nether and End (dimension registry already exists).
- **Multiplayer:** move `GameServer` behind a WebSocket; the protocol is
  already message-based and JSON-safe, and all player state is per player.
- **Audio:** music. Block, player, weather, ambient and mob sounds are done.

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
