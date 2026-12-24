# Stage 8.6: the brief

As given on 24 December 2026.

BLOCKBOUND — STAGE 8.6: WILDLIFE EXPANSION & DEEP CAVES

Implement this stage fully in the existing BLOCKBOUND project.

This stage has TWO major objectives:

1. Add a complete wildlife expansion with 11 new animals and three vehicles.
2. Expand Overworld underground generation with deeper, larger caves reaching Y = -64.

Do not remove, simplify, replace or break any existing features from Stages 1–8.5, including survival, combat, multiplayer, Nether, audio, accounts, servers, persistence and mobile controls.

Before implementation, inspect the existing codebase and understand the current terrain, chunk, entity, vehicle, networking and world-generation systems.

PART 1 — WILDLIFE EXPANSION

Add these 11 animals:

Animal	Health	Attack Damage
Lion	50 HP	14
Tiger	54 HP	17
Leopard	26 HP	10
Cheetah	22 HP	9
Bear	60 HP	20
Elephant	100 HP	30
Giraffe	30 HP	16
Gorilla	60 HP	25
Hyena	12 HP	3
Bison	85 HP	10
Hippo	70 HP	21

These values must be used as the actual gameplay statistics, not just displayed information.

Animal quality

Every animal must have:

* Its own original 3D model and recognisable textures.
* Proper proportions, animations and movement.
* Natural movement and suitable AI.
* Appropriate idle, walking, running and interaction animations.
* Correct health, damage and combat behaviour.
* Appropriate spawning locations and environmental preferences.
* Proper collision and interaction with blocks, terrain and water.
* Correct saving and loading.
* Multiplayer synchronisation and server-authoritative behaviour.
* Appropriate drops and interactions where suitable.

Animals must not all behave identically. Their behaviour should reflect their species.

Examples:

* Big cats should have suitable hunting and movement behaviour.
* Cheetahs should have particularly fast movement.
* Elephants should feel large and powerful.
* Giraffes should have appropriate height and movement.
* Bears should have suitable defensive and aggressive behaviour.
* Hippos should behave appropriately around water.
* Bison should have suitable herd behaviour.

These are examples, not a limit on natural behaviours that can be implemented.

Peaceful difficulty

This is extremely important.

On Peaceful difficulty:

* Wildlife must never attack players.
* Animals can still spawn, roam, interact with the environment and behave naturally.
* Wildlife must not become hostile towards the player.
* Changing difficulty must update behaviour correctly.

Do not accidentally make Peaceful wildlife disappear if they are intended to spawn naturally.

Exclusions

Do NOT add:

* Moose.
* Kangaroos.
* Wildlife-specific weapons, armour or equipment.

Do not add extra animals outside the 11 listed above unless I approve them.

PART 2 — VEHICLES

Add three usable vehicles:

1. Submarine.
2. Motor Boat.
3. Iron Expedition Boat.

Each must have:

* A proper 3D model and textures.
* Functional movement and controls.
* Correct water interaction and buoyancy.
* Player mounting and dismounting.
* Collision handling.
* Multiplayer synchronisation.
* Saving and loading where applicable.
* Desktop, mobile and controller compatibility.

Submarine

* Must function underwater.
* Allow the player to travel underwater while inside it.
* Have appropriate underwater movement and steering.
* Include a functional player entry and exit system.

Motor Boat

* Must travel across water.
* Have functional steering and acceleration.
* Support player mounting and dismounting.
* Behave correctly around shorelines and obstacles.

Iron Expedition Boat

* Must be a distinct, larger expedition-style watercraft.
* Have its own model and appearance.
* Support functional movement and player mounting.
* Be suitable for longer exploration journeys.

Do not create vehicles that are merely decorative models.

PART 3 — DEEP CAVES & UNDERGROUND GENERATION

Expand the Overworld’s vertical terrain generation.

New world height and depth

* Extend underground terrain down to Y = -64.
* Generate bedrock at the bottom boundary.
* Introduce deepslate underground.
* Ensure the world can generate and load chunks correctly throughout the expanded vertical range.
* Preserve the existing surface terrain and world generation.

The goal is to make underground exploration significantly deeper and more interesting.

Giant caves

Introduce much larger underground cave systems, including:

* Huge open caverns.
* Deep underground chambers.
* Long winding cave networks.
* Large connecting tunnels.
* Narrow passages and smaller cave systems.
* Underground lakes and water-filled caverns.
* Large vertical drops and underground ravines.
* Different cave shapes and formations.

Caves should feel naturally generated rather than like randomly carved-out boxes.

Underground blocks and resources

Implement the necessary underground block generation, including:

* Deepslate.
* Deepslate variants.
* Deepslate ores where appropriate.
* Existing ores distributed through the expanded underground.
* Appropriate stone-to-deepslate transitions.

Preserve sensible ore distribution and make underground exploration worthwhile.

Cave generation requirements

* Different seeds must produce different cave systems.
* The same seed must generate consistent caves.
* Adjacent chunks must connect naturally without visible gaps or mismatched cave walls.
* Cave generation must be deterministic regardless of chunk loading order.
* Water must generate and behave correctly inside caves.
* Lighting must work correctly in large underground spaces.
* Mobs must spawn correctly where appropriate.
* Cave generation must work in newly generated chunks in both single-player and multiplayer.
* Save and reload must preserve modified underground blocks and explored areas.

Existing worlds

Do not destroy or regenerate existing player-built worlds.

Inspect the current world-height and chunk architecture before changing it. Create a safe compatibility approach for existing worlds so newly explored underground areas can generate correctly without deleting existing builds or terrain.

PART 4 — MULTIPLAYER AND PERSISTENCE

Everything introduced in this stage must work with the existing online multiplayer architecture.

Test:

* Two or more separate browser clients.
* Wildlife spawning and movement synchronisation.
* Animal interactions and combat.
* Vehicle mounting, movement and dismounting.
* Vehicle state synchronisation.
* Chunk generation at negative Y coordinates.
* Cave exploration by multiple players.
* Saving and reconnecting.
* Server restart and world persistence.

The server must remain authoritative. Do not implement fake multiplayer or client-only wildlife and vehicles.

PART 5 — CONTROLS AND COMPATIBILITY

Preserve existing desktop and mobile controls.

Vehicles must have usable controls on:

* PC and laptop.
* Touchscreen mobile devices.
* Supported controllers.

Do not introduce control conflicts with existing movement, combat, inventory or interaction systems.

PART 6 — TESTING AND QUALITY REQUIREMENTS

Before declaring Stage 8.6 complete:

1. Run type checks and production builds.
2. Run the complete unit test suite.
3. Run the complete browser regression suite.
4. Test wildlife on every difficulty, especially Peaceful.
5. Test all 11 animals individually.
6. Test all three vehicles.
7. Test cave generation at multiple seeds.
8. Test underground generation down to Y = -64.
9. Test chunk boundaries and vertical transitions.
10. Test existing-world compatibility.
11. Test multiplayer with separate browser clients.
12. Test desktop and mobile layouts and controls.
13. Check memory usage, chunk loading and performance.

Fix genuine failures before reporting completion.

Do not claim tests passed if they were not run. If a full suite cannot complete, clearly distinguish individual test results from a complete passing run.

Do not claim real-device or real-GPU performance from software-rendered browser tests.

FINAL REPORT

When finished, provide:

* All 11 animals implemented and their verified statistics.
* Their behaviours, spawning and interactions.
* All three vehicles and their controls.
* Deep cave and underground generation changes.
* How the Y = -64 world boundary works.
* Existing-world compatibility.
* Multiplayer and persistence test results.
* Unit, browser and regression test results.
* Actual performance measurements and test environment.
* Remaining bugs, missing features and limitations.
* Exact files changed and Git commit hash.

Do not begin another stage until Stage 8.6 is fully implemented, tested and reported.

The game must remain BLOCKBOUND. Preserve the existing project and all previous stages.
