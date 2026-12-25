BLOCKBOUND — STAGE 10: STRUCTURES, DUNGEONS & EXPLORATION

Implement a comprehensive Java Edition-inspired structure and exploration expansion in the existing BLOCKBOUND project.

This stage focuses on world discovery, naturally generated structures, dungeons, loot, exploration challenges and environmental variety.

Do not remove, simplify, replace or break any existing functionality from Stages 1–9.

Preserve:

* Survival and Creative.
* All existing blocks, items, mobs and wildlife.
* Deep caves extending to Y = -64.
* Redstone, commands and automation.
* Combat, PvP, equipment and enchantments.
* Nether and Overworld generation.
* Multiplayer, accounts, servers and persistence.
* Vehicles and wildlife.
* Sound and audio systems.
* Desktop, mobile and controller compatibility.

Before implementation, audit the current codebase and identify existing structures, loot systems, generation rules and unfinished features. Reuse existing systems where possible rather than creating duplicates.

PART 1 — OVERWORLD STRUCTURES

Implement naturally generated structures, including:

Villages

* Plains villages.
* Desert villages.
* Savanna villages.
* Taiga villages.
* Snowy villages.
* Different building layouts and decorations.
* Houses, farms, meeting areas and pathways.
* Villagers with appropriate professions.
* Village population and bed systems.
* Chests with appropriate loot.
* Iron golem generation and village protection where supported.

Other structures

* Pillager outposts.
* Woodland mansions.
* Jungle temples.
* Desert pyramids.
* Ocean monuments.
* Shipwrecks.
* Buried treasure.
* Ruined portals.
* Ocean ruins.
* Witch huts.
* Igloos.
* Trail ruins.
* Ancient cities.
* Strongholds.
* Mineshafts.
* Dungeons.
* Fossils.
* Trial chambers.

Each structure must have its own appropriate layout, materials, generation rules, loot and interactions.

Do not make every structure look identical or use repeated generic rooms.

PART 2 — UNDERGROUND EXPLORATION

Expand and complete underground exploration using the existing deep-cave system from Stage 8.6.

Implement:

* Large mineshafts.
* Abandoned tunnels.
* Dungeon rooms.
* Spawner rooms.
* Deep underground chambers.
* Ancient city generation.
* Stronghold corridors and rooms.
* Underground treasure rooms.
* Natural connections between caves and structures.

Structures must integrate naturally with the existing terrain and cave generation.

Ensure structures can generate at appropriate heights, including underground areas below Y = 0.

PART 3 — DUNGEONS & CHALLENGES

Create functional exploration challenges.

Include:

* Monster spawner rooms.
* Treasure rooms.
* Trapped rooms where appropriate.
* Puzzle-like environmental challenges.
* Dangerous corridors and chambers.
* Hidden loot areas.
* Special structure encounters.

Spawner systems must:

* Spawn appropriate mobs.
* Respect difficulty and spawn conditions.
* Respect peaceful difficulty.
* Have correct activation distances and spawn limits.
* Save their state correctly.
* Work in multiplayer.

Do not make structures artificially difficult through excessive mob spawning.

PART 4 — TRIAL CHAMBERS

Implement a complete Trial Chambers experience:

* Naturally generated trial chambers.
* Distinct rooms and corridors.
* Trial spawners.
* Appropriate enemy waves.
* Reward systems.
* Vaults.
* Ominous trials where supported.
* Breeze encounters.
* Appropriate loot and progression.

Trial spawners must track nearby participating players and handle multiplayer correctly.

Rewards must not duplicate when multiple players participate.

PART 5 — STRUCTURE LOOT

Create appropriate loot tables for every structure.

Loot should reflect the structure’s theme and rarity.

Include:

* Food.
* Materials.
* Ores and valuable resources.
* Tools and equipment.
* Enchanted equipment.
* Maps.
* Potions.
* Templates.
* Music discs.
* Rare exploration items.
* Appropriate structure-specific rewards.

Requirements:

* Loot generation must be deterministic where appropriate.
* Chests must save their contents.
* Loot must not regenerate after being collected.
* Multiple players must not duplicate loot.
* Loot tables must respect the existing game’s version and item systems.
* Preserve existing Nether fortress and bastion loot.

PART 6 — VILLAGERS & STRUCTURE INTERACTIONS

Integrate existing villagers into generated villages.

Implement or complete:

* Villager professions.
* Workstation assignment.
* Villager schedules.
* Sleeping.
* Farming.
* Trading.
* Village population.
* Bed ownership.
* Iron golem protection.
* Zombie attacks on villagers where appropriate.
* Village interaction with players.

Ensure village systems remain compatible with existing Stage 5 villager and trading functionality.

Do not duplicate or replace existing villager mechanics unnecessarily.

PART 7 — WORLD GENERATION

All structures must generate naturally.

Requirements:

* Biome-specific structure placement.
* Appropriate spacing and separation.
* Structure terrain adaptation.
* Consistent generation across chunk boundaries.
* Deterministic generation from world seeds.
* Correct generation order.
* No floating structures unless naturally intended.
* No structures buried incorrectly.
* No major terrain corruption.
* No accidental overlap between structures.
* Correct generation in multiplayer worlds.

Structure generation must not destroy existing player-built areas.

Existing worlds must remain compatible. New structures may generate in newly generated chunks without regenerating explored terrain.

PART 8 — EXPLORATION & DISCOVERY

Improve the exploration experience.

Include:

* Structure discovery through exploration.
* Maps and treasure maps where appropriate.
* Buried treasure locating.
* Explorer-style rewards.
* Appropriate ambient sounds.
* Distinct environmental atmosphere.
* Unique loot and discoveries.

Do not add an arbitrary quest system or story campaign. Exploration should emerge naturally from the world.

PART 9 — MULTIPLAYER & PERSISTENCE

Everything must work in the existing multiplayer architecture.

Test:

* Multiple players discovering the same structure.
* Shared chests and loot.
* Dungeon encounters.
* Trial Chamber participation.
* Spawner synchronisation.
* Villager interactions.
* Structure generation across different clients.
* Server restarts.
* Saving and loading explored structures.

The server must remain authoritative.

Prevent duplicated loot, duplicated structures and inconsistent world states.

PART 10 — PERFORMANCE

Large structures and underground generation must not cause major performance problems.

Implement:

* Efficient structure generation.
* Chunk-based structure loading.
* Proper entity limits.
* Efficient spawner scheduling.
* Efficient loot and container handling.
* Stable memory usage.
* Safe world saving.

Measure performance honestly using the actual test environment.

PART 11 — TESTING

Before declaring Stage 10 complete:

1. Run the complete unit test suite.
2. Run the complete browser regression suite.
3. Run type checks and production builds.
4. Test every structure type.
5. Test multiple world seeds.
6. Test structure spacing and chunk boundaries.
7. Test structures at different heights.
8. Test underground structures below Y = 0.
9. Test structure loot and chest persistence.
10. Test spawners and dungeon encounters.
11. Test Trial Chambers.
12. Test villagers and village systems.
13. Test multiplayer with separate browser clients.
14. Test existing-world compatibility.
15. Test desktop, mobile and controller functionality.
16. Measure generation and gameplay performance.

Fix genuine failures before reporting completion.

Do not claim tests passed if they were not run. Clearly distinguish complete test runs from individual tests.

Do not claim physical-device or real-GPU testing if only software-rendered browser tests were used.

FINAL REPORT

Provide:

* Every structure implemented.
* Generation rules and biome distribution.
* Dungeon and spawner functionality.
* Trial Chamber functionality.
* Villager and village improvements.
* Loot tables and reward systems.
* Underground generation integration.
* Multiplayer and persistence results.
* Existing-world compatibility.
* Unit and browser test results.
* Performance measurements and test environment.
* Remaining bugs and limitations.
* Exact files changed and Git commit hash.

Do not begin Stage 11 until Stage 10 is fully implemented, tested and reported.

The game must remain BLOCKBOUND. Preserve all previous stages and their functionality.
