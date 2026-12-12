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

## Stage 3 and later (planned)

Order may change; each item lists what already exists to build on.

- **Survival essentials:** item entities and drops, tools and tool tiers,
  crafting table and recipes, furnace and smelting, health, hunger, fall,
  drowning and lava damage, death and respawn.
- **Hardcore mode:** a world option locked to hard difficulty with one life:
  death ends the world (spectate or delete it, like Java Edition), shown with
  hardcore hearts. It needs health, damage and death from the survival
  essentials first; the world metadata already stores the game mode.
- **Time:** day/night cycle (the shader already separates sky and block
  light, so night is a daylight value), sleeping, lightning and fire.
- **Block behaviour:** falling sand and gravel, plant growth (sugar cane,
  cacti, saplings, crops), buckets (fluids are already real blocks with
  ticks), redstone basics.
- **Mobs:** entity system, pathfinding, passive and hostile mobs (spawning can
  use the light engine).
- **Structures:** villages, mineshafts, dungeons, desert and jungle temples.
- **Taller world and cave biomes:** −64 to 319 world height, Deep Dark, lush
  and dripstone caves.
- **Other dimensions:** Nether and End (dimension registry already exists).
- **Multiplayer:** move `GameServer` behind a WebSocket; the protocol is
  already message-based and JSON-safe, and the simulation is server-only.
- **Audio:** footsteps, block sounds, ambience, rain and thunder.

## Progress log

| Date | Milestone |
| --- | --- |
| Stage 1 | Core World complete and pushed |
| Stage 2 | Generator v2, light engine, fluids, world simulation, weather, cave culling, Stage 2 tests |
