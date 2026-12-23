BLOCKBOUND — STAGE 8: THE NETHER DIMENSION

Objective

Implement a complete, explorable, dangerous and fully functional Nether Dimension inspired by Minecraft Java Edition.

The Nether must feel like a genuine second dimension, not a small underground map or a reskinned overworld.

It must integrate with existing survival, combat, inventory, crafting, XP, enchanting, brewing, mobs and world-generation systems from Stages 1–7.5.

This is a major world-generation and gameplay milestone.

Before coding, audit the existing repository. Reuse existing systems wherever possible and do not duplicate features already implemented.

⸻

1. Nether Dimension Architecture

Create the Nether as a separate dimension with its own:

* World generation.
* Biomes.
* Terrain and underground areas.
* Blocks and resources.
* Structures.
* Mobs and spawning rules.
* Environmental conditions.
* Loot and progression.
* Save/load data.

Requirements:

* Separate dimension identity and world data.
* Correct dimension switching.
* Independent chunk generation and loading.
* Persistent modifications.
* Correct player position and dimension tracking.
* Dimension-aware mob spawning.
* Proper interaction with existing world saves.
* Support for multiple players exploring the Nether together.

The Nether must be a genuine separate world, not a visual filter applied to the Overworld.

2. Nether Portals and Travel

Implement functional Nether portals.

Include:

* Obsidian portal frames.
* Flint and steel activation.
* Portal lighting animation.
* Correct portal dimensions and frame validation.
* Portal collision and activation.
* Player and mob teleportation.
* Correct coordinate scaling between dimensions.
* Portal linking and destination selection.
* Portal cooldowns.
* Safe destination placement.
* Portal persistence after saving and loading.
* Multiplayer-compatible portal travel.

Ensure portals do not create overlapping or incorrectly linked destinations.

If a destination is obstructed, generate or find a safe landing position without placing players inside solid blocks or dangerous terrain.

Players must be able to travel between the Overworld and Nether repeatedly.

3. Nether World Generation

Implement varied, natural Nether terrain.

Generate:

* Large lava oceans.
* Lava lakes and falls.
* Massive caves.
* Open caverns.
* Hanging terrain and overhangs.
* Netherrack formations.
* Basalt formations.
* Soul soil and soul sand areas.
* Gravel deposits.
* Nether vegetation.
* Naturally generated ores.
* Bedrock ceiling and floor boundaries.

Terrain must feel varied and recognisably Nether-like.

Avoid repetitive flat landscapes, obvious chunk borders, floating terrain and unnatural biome transitions.

Ensure generation is deterministic from the world seed.

⸻

4. Nether Biomes

Implement all five major Nether biomes.

Nether Wastes

* Large netherrack formations.
* Lava oceans.
* Glowstone clusters.
* Nether quartz ore.
* Nether gold ore.
* Appropriate mob spawning.

Soul Sand Valley

* Soul sand.
* Soul soil.
* Basalt formations.
* Large fossils.
* Blue soul fire.
* Soul particles and atmosphere.
* Appropriate mob spawning.

Crimson Forest

* Crimson nylium.
* Crimson fungi.
* Huge crimson trees.
* Weeping vines.
* Nether wart vegetation.
* Shroomlights.
* Hoglin and piglin spawning.

Warped Forest

* Warped nylium.
* Warped fungi.
* Huge warped trees.
* Twisting vines.
* Shroomlights.
* Unique atmosphere and particles.
* Enderman spawning.

Basalt Deltas

* Basalt pillars.
* Blackstone formations.
* Magma blocks.
* Ash particles.
* Irregular volcanic terrain.
* Magma cube spawning.

Each biome must have its own generation rules, colours, atmosphere, vegetation and mob distribution.

⸻

5. Nether Blocks and Resources

Implement functional Nether blocks.

Include:

Terrain and building

* Netherrack.
* Nether bricks.
* Red Nether bricks.
* Cracked Nether bricks.
* Chiseled Nether bricks.
* Blackstone.
* Polished Blackstone.
* Polished Blackstone Bricks.
* Basalt.
* Smooth Basalt.
* Soul Sand.
* Soul Soil.
* Magma Blocks.
* Glowstone.
* Gravel.
* Nether Quartz Ore.
* Nether Gold Ore.
* Ancient Debris.

Vegetation

* Crimson Nylium.
* Warped Nylium.
* Crimson Fungus.
* Warped Fungus.
* Crimson Roots.
* Warped Roots.
* Nether Sprouts.
* Weeping Vines.
* Twisting Vines.
* Nether Wart.
* Shroomlights.

Wood

* Crimson Stem.
* Warped Stem.
* Crimson Planks and wood variants.
* Warped Planks and wood variants.
* Doors, trapdoors, fences, gates, buttons, pressure plates and other appropriate wood-derived blocks.

Implement correct:

* Mining requirements.
* Tool effectiveness.
* Drops.
* Block hardness.
* Placement.
* Collision.
* Crafting recipes.
* Texture and model variations.

Do not add decorative-only blocks.

⸻

6. Nether Ores and Netherite Progression

Implement the complete Nether resource progression.

Nether Quartz

* Natural ore generation.
* Mining drops.
* Quartz crafting recipes.
* Integration with existing inventory and crafting.

Nether Gold

* Natural generation.
* Correct mining drops.
* Gold nugget conversion and crafting.

Ancient Debris

* Rare underground generation.
* Correct mining requirements.
* Explosion resistance.
* Proper drops.
* Persistence and chunk generation.

Netherite

Implement:

* Netherite scrap.
* Netherite ingots.
* Netherite upgrade smithing template.
* Netherite sword.
* Netherite axe.
* Netherite pickaxe.
* Netherite shovel.
* Netherite hoe.
* Netherite helmet.
* Netherite chestplate.
* Netherite leggings.
* Netherite boots.

Implement the appropriate smithing recipes and upgrade process.

Requirements:

* Preserve existing diamond equipment.
* Preserve enchantments during upgrades.
* Preserve item names.
* Preserve applicable durability.
* Implement correct Netherite statistics.
* Implement knockback resistance where applicable.
* Ensure Netherite equipment is actually obtainable through survival gameplay.

Do not create free Netherite equipment or bypass the intended progression.

⸻

7. Nether Mobs and Entity AI

Implement all major Nether mobs.

Ghast

* Flying movement.
* Fireball attacks.
* Player targeting.
* Fireball explosion and block interactions.
* Appropriate drops.

Blaze

* Flying movement.
* Fire attacks.
* Target detection.
* Blaze rods.
* Blaze powder integration with Stage 7 brewing.

Wither Skeleton

* Fortress spawning.
* Melee combat.
* Wither effect.
* Appropriate drops.
* Wither skeleton skull drops.

Zombified Piglin

* Neutral behaviour.
* Aggression when attacked.
* Group retaliation.
* Golden sword equipment.
* Appropriate drops.

Piglin

* Neutral and hostile behaviour according to equipment and circumstances.
* Gold-related behaviour.
* Bartering.
* Gold equipment.
* Crossbow and melee behaviour where applicable.
* Appropriate drops.

Piglin Brute

* Aggressive behaviour.
* Bastion spawning.
* Strong melee combat.
* Appropriate drops.

Hoglin

* Hostile behaviour.
* Group spawning.
* Knockback attacks.
* Breeding.
* Baby hoglins.
* Appropriate drops.

Zoglin

* Hostile behaviour.
* Hoglin conversion.
* Combat AI.
* Appropriate drops.

Strider

* Lava walking.
* Movement and navigation.
* Riding and saddles.
* Warped fungus attraction.
* Breeding.
* Baby striders.

Magma Cube

* Slime-style jumping and splitting behaviour.
* Different sizes.
* Fire resistance.
* Appropriate drops.

All mobs need:

* Original procedural or authored models and textures.
* Animations.
* Correct health and damage.
* AI and targeting.
* Spawn conditions.
* Drops.
* Persistence.
* Appropriate interactions with players and other mobs.

Audit Stage 5 before adding any mobs. Do not duplicate existing systems or entities unnecessarily.

⸻

8. Nether Structures

Generate major Nether structures.

Nether Fortress

Include:

* Fortress bridges.
* Towers.
* Corridors.
* Staircases.
* Nether brick structures.
* Blaze spawners.
* Wither skeleton spawning.
* Nether wart rooms.
* Chests and loot.
* Appropriate structural layouts.

Fortresses must generate as coherent structures rather than random disconnected pieces.

Bastion Remnants

Include:

* Multiple structural layouts.
* Bridge sections.
* Housing areas.
* Treasure rooms.
* Hoglin stables.
* Piglin inhabitants.
* Piglin brutes.
* Chests and loot.
* Gold blocks and valuable resources.

Structures must generate naturally in appropriate biomes and avoid excessive overlap.

Nether Fossils

Generate large fossil structures in Soul Sand Valleys using appropriate bone blocks.

All structures must:

* Be seed-deterministic.
* Persist after saving and loading.
* Generate without chunk-boundary corruption.
* Contain appropriate loot.
* Work in multiplayer worlds.

⸻

9. Piglin Bartering

Implement real Java-style piglin bartering.

Requirements:

* Piglins recognise gold ingots.
* Players can offer gold ingots.
* Piglins perform the bartering interaction.
* Items are selected from an appropriate loot table.
* Correct item quantities.
* Correct animations and feedback.
* Correct behaviour with gold armour.
* Bartering cannot duplicate items.
* Bartering results persist correctly.

Integrate with existing inventory and dropped-item systems.

Do not use the Stage 7 wandering trader as a substitute for Nether resources once those resources are naturally available.

⸻

10. Nether Environmental Mechanics

Implement Nether-specific environmental behaviour.

Include:

* Lava damage.
* Fire damage.
* Soul fire.
* Magma block damage.
* Fire resistance interactions.
* Water behaviour in the Nether.
* Explosions and fireball interactions.
* Appropriate mob environmental resistance.
* Lava visibility and lighting.
* Nether fog and atmosphere.
* Appropriate particles.

Verify that existing potions and armour enchantments work correctly.

For example:

* Fire Resistance must protect against applicable fire and lava damage.
* Protection enchantments must calculate correctly.
* Feather Falling must retain its existing functionality.
* Respawning and death must work correctly in the Nether.

Do not introduce arbitrary environmental damage.

⸻

11. Nether Loot and Progression

Implement appropriate loot from:

* Nether fortresses.
* Bastions.
* Nether fossils where applicable.
* Nether mobs.
* Nether ores.
* Nether exploration.

Include:

* Blaze rods.
* Wither skeleton skulls.
* Gold and gold equipment.
* Netherite upgrade templates.
* Ancient debris.
* Nether quartz.
* Nether wart.
* Appropriate fortress and bastion loot.

Ensure loot tables are balanced and appropriate.

Remove temporary Stage 7 wandering-trader substitutions for Nether-specific survival resources when the genuine sources become available.

Do not make essential progression items impossible to obtain.

⸻

12. Integration With Existing Systems

The Nether must integrate with all previous stages.

Verify:

* Survival and creative modes.
* Player health and hunger.
* Inventory and crafting.
* Tools and durability.
* Armour and enchantments.
* XP and enchanting.
* Anvils and grindstones.
* Brewing and potion effects.
* Existing mobs and AI.
* Dropped items.
* Chests and storage.
* World saving and loading.
* Nether portals.
* Multiplayer synchronisation.

All Nether features must work in shared multiplayer worlds.

The server must remain authoritative over world generation, block changes, mob spawning, combat, drops and player progression.

Do not rebuild the Stage 7.5 networking system.

⸻

13. Visual Quality

The Nether must have a distinct visual identity.

Implement:

* Nether biome colour palettes.
* Appropriate fog.
* Lava lighting.
* Soul fire lighting.
* Nether vegetation.
* Ambient particles.
* Unique block textures.
* Mob models and animations.
* Fortress and bastion visuals.
* Portal visuals.

Textures and models should be consistent with BLOCKBOUND’s existing visual quality.

Do not use temporary coloured cubes or placeholder models for major features.

Optimise chunk meshes and entity rendering.

⸻

14. Desktop, Mobile and Multiplayer

All Nether features must work on:

* Desktop keyboard and mouse.
* Mobile landscape touch controls.
* Multiplayer servers.

Test:

* Entering and leaving the Nether.
* Portal synchronisation between players.
* Multiple players in the Nether.
* Players in different dimensions simultaneously.
* Shared mob encounters.
* Shared structures and loot.
* Player disconnections and reconnections.
* Server restart while players are in the Nether.
* Nether world persistence.

Players in different dimensions must not incorrectly see or interact with each other.

⸻

15. Performance and World Stability

Measure:

* Nether chunk generation time.
* Chunk loading and unloading.
* Structure generation cost.
* Mob AI cost.
* Entity rendering.
* Memory usage.
* Save and load time.
* Multiplayer server tick performance.

Test exploration across large distances.

Prevent:

* Infinite chunk generation.
* Duplicate structures.
* Corrupted chunks.
* Lost blocks.
* Duplicated items.
* Mob duplication.
* Broken portal links.
* Memory growth from repeatedly entering and leaving dimensions.

Do not claim real-device or graphics-card performance without testing on those devices.

⸻

16. Testing

Run complete relevant unit and browser test suites.

Verify:

* All five Nether biomes.
* Deterministic world generation.
* Nether portals.
* Coordinate scaling.
* All Nether blocks and resources.
* Ancient debris and Netherite progression.
* Every Nether mob.
* Mob AI and combat.
* Fortress generation.
* Bastion generation.
* Nether fossils.
* Piglin bartering.
* Lava and environmental mechanics.
* Brewing integration.
* Saving and loading.
* Multiplayer dimension travel.
* Desktop and mobile controls.
* Regression across Stages 1–7.5.

Test actual gameplay wherever possible, not just code paths.

Do not weaken tests to manufacture passing results.

Clearly distinguish unit tests, browser tests, network tests and deployed-server tests.

⸻

17. Strict Stage Boundaries

Do NOT begin:

* The End Dimension.
* Ender Dragon progression.
* End Cities.
* End-related mobs and structures.
* Redstone systems.
* Command blocks and commands.
* The Stage 8.5 audio overhaul.
* The complete remaining Java Edition parity audit.
* BedWars, SkyWars, One Block, Parkour or Dropper minigames.

Those belong to later stages.

Preserve all existing functionality.

⸻

18. Final Report

Provide a detailed report containing:

1. Nether dimension architecture.
2. Portal implementation.
3. World generation and biome coverage.
4. Blocks and resources implemented.
5. Netherite progression.
6. Mobs and AI implemented.
7. Fortress and bastion generation.
8. Piglin bartering.
9. Environmental mechanics.
10. Multiplayer integration.
11. Desktop and mobile test results.
12. Performance measurements.
13. Bugs found and fixed.
14. Known limitations.
15. Features not implemented or not verified.

Clearly distinguish implemented, tested, partially implemented and missing functionality.

Completion requirement: Stage 8 must deliver a fully explorable, persistent and functional Nether Dimension with real survival progression, mobs, structures, resources and multiplayer support.

Do not simply create a Nether-looking landscape. The dimension must be playable.

Preserve Stages 1–7.5.

Do not begin Stage 8.5 until I approve Stage 8 as complete.
