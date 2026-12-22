# BLOCKBOUND — STAGE 7: XP, ENCHANTING & BREWING

Objective

Implement a complete, interconnected Java Edition-inspired experience progression, enchanting, equipment improvement and potion brewing system.

This stage builds on the existing survival, inventory, crafting, combat, armour, weapons and mob systems from Stages 1–6.5.

These must be real gameplay systems, not decorative interfaces or simulated mechanics.

Before implementation, audit the existing repository and identify any relevant systems already present. Preserve working functionality and extend it instead of duplicating it.

⸻

1. Experience (XP) System

Implement a complete player experience system.

Include:

* XP orbs as physical dropped entities.
* XP orb movement, attraction and collection.
* XP gained from killing mobs.
* XP from mining appropriate blocks.
* XP from smelting and other appropriate activities.
* XP rewards from applicable gameplay interactions.
* Correct XP calculations and progression.
* Experience bar and level display.
* Level-up visual and audio feedback.
* XP persistence when saving and loading.
* Correct behaviour when dying and respawning.

Experience must be usable by enchanting and anvil systems.

Use Java Edition-inspired XP progression rather than a simplistic fixed amount per level.

Ensure XP orbs work correctly with chunk unloading, saving and entity persistence. Avoid duplication or loss.

2. Enchanting Table

Implement a functional enchanting table.

Include:

* Crafting recipe.
* Placement and interaction.
* Enchanting interface.
* Item placement and lapis lazuli requirements.
* Nearby bookshelf detection.
* Correct bookshelf positioning and power calculations.
* Three enchantment options.
* Required XP levels and lapis costs.
* Enchantment selection and application.
* Randomised but valid enchantment offers.
* Enchantment tooltips and visual indicators.

The enchanting interface should be intuitive and resemble the functionality of Java Edition.

Enchantment offers must depend on the item, enchantability, bookshelf power and random seed.

Do not allow invalid enchantments or incompatible combinations.

3. Enchantment System

Create a proper data-driven enchantment architecture.

Implement Java-style enchantments for equipment that already exists in BLOCKBOUND.

Cover applicable categories:

Weapons

* Sharpness
* Smite
* Bane of Arthropods
* Knockback
* Fire Aspect
* Looting
* Sweeping Edge

Tools

* Efficiency
* Fortune
* Silk Touch
* Unbreaking

Armour

* Protection
* Fire Protection
* Blast Protection
* Projectile Protection
* Thorns
* Feather Falling
* Respiration
* Aqua Affinity
* Depth Strider
* Frost Walker

Bows

* Power
* Punch
* Flame
* Infinity

Crossbows

* Quick Charge
* Multishot
* Piercing

Other applicable equipment

* Mending
* Curse of Binding
* Curse of Vanishing

Important requirements:

* Correct maximum levels.
* Correct enchantment effects.
* Correct compatibility and mutually exclusive combinations.
* Enchantment persistence.
* Enchantment visibility in inventory and tooltips.
* Enchantment effects must actually influence gameplay.
* Enchanted equipment must retain its enchantments when dropped, stored, transferred or saved.

Do not implement enchantments for equipment that does not exist yet. Leave future equipment enchantments for the later Java parity stage.

Do not make enchantments purely cosmetic.

4. Anvil System

Implement functional Java-style anvils.

Include:

* Anvil crafting recipe.
* Three anvil damage states.
* Anvil damage and eventual breakage.
* Repairing equipment with appropriate materials.
* Combining two compatible enchanted items.
* Combining enchantments and increasing levels where valid.
* Renaming items.
* XP level costs.
* Increasing repair costs.
* Correct handling of incompatible enchantments.
* Durability calculations.
* Output preview before taking the result.
* Correct inventory and XP consumption.

Anvil operations must follow consistent Java-style rules.

Prevent free repairs, duplicated items, invalid enchantment combinations and XP exploits.

5. Grindstone

Implement a functional grindstone.

Include:

* Crafting recipe.
* Interface with two input slots and output.
* Removing enchantments where applicable.
* Removing curses only according to Java Edition rules.
* Combining durability when applicable.
* XP refunds from removed non-curse enchantments.
* Correct output calculation.
* Saving and loading.

Ensure it does not duplicate or improperly remove items.

6. Brewing Stand

Implement a complete brewing system.

Include:

* Brewing stand crafting recipe.
* Blaze powder fuel.
* Water bottles.
* Brewing interface.
* Three bottle slots.
* Ingredient slot.
* Brewing progress.
* Correct brewing duration.
* Ingredient consumption.
* Brewing completion and persistence.
* Bottle placement and removal.
* Proper visual and audio feedback.

Brewing must use an actual ingredient-to-potion recipe system.

7. Potions and Brewing Ingredients

Implement Java-style potion progression.

Include the applicable brewing ingredients and transformations:

* Nether wart.
* Blaze powder.
* Redstone dust.
* Glowstone dust.
* Gunpowder.
* Dragon’s breath.
* Sugar.
* Rabbit’s foot.
* Glistering melon slice.
* Spider eye.
* Fermented spider eye.
* Magma cream.
* Ghast tear.
* Pufferfish.
* Golden carrot.
* Turtle shell.
* Phantom membrane.

Implement the appropriate potion recipes and transformations.

Potion types must include:

* Awkward Potion.
* Mundane Potion.
* Thick Potion.
* Water Bottle.
* Regular potions.
* Extended-duration potions where supported.
* Enhanced potions where supported.
* Splash potions.
* Lingering potions.

Implement the applicable Java Edition potion effects, including:

* Speed.
* Slowness.
* Haste.
* Strength.
* Instant Health.
* Instant Damage.
* Jump Boost.
* Nausea.
* Regeneration.
* Resistance.
* Fire Resistance.
* Water Breathing.
* Invisibility.
* Blindness.
* Night Vision.
* Hunger.
* Weakness.
* Poison.
* Wither.
* Health Boost.
* Absorption.
* Saturation.
* Slow Falling.
* Luck and Bad Luck where applicable.

Do not invent brewing recipes for effects that cannot be brewed in vanilla Java Edition.

Potion effects must have real gameplay consequences, correct durations, amplifiers and interactions.

8. Potion Consumption and Combat Integration

Integrate potions into the existing survival and combat systems.

Include:

* Drinking potions.
* Drinking time and movement restrictions.
* Potion effect icons and timers.
* Correct effect stacking and replacement rules.
* Splash potion projectiles.
* Lingering potion clouds.
* Potion effects on players and applicable mobs.
* Correct interactions with armour and damage.
* Milk removing applicable status effects.
* Potion effects persisting correctly where appropriate.

Ensure the Stage 6 PvP bot can understand and use applicable potions if it has them in its kit.

Do not automatically give bots equipment or potions they were not assigned.

9. Item, Inventory and World Integration

Every new item and block must integrate with existing systems.

Verify:

* Correct item icons and names.
* Stack sizes.
* Crafting recipes.
* Item durability where applicable.
* Inventory movement.
* Dropping and picking up.
* Chest storage.
* Creative inventory.
* Survival progression.
* Death drops.
* Saving and loading.
* Chunk unloading and reloading.

All new blocks must have correct collision, interaction, breaking and placement behaviour.

10. Desktop and Mobile Support

Every feature must work on:

* Desktop keyboard and mouse.
* Mobile landscape touch controls.

Ensure enchanting, anvils, grindstones and brewing interfaces are usable on smaller screens.

Do not introduce unnecessary controls or break existing inventory interactions.

11. Visuals and Audio

Add proper:

* Enchanted item glint.
* Enchanting table effects.
* XP orb visuals.
* XP collection effects.
* Brewing stand animations.
* Potion bottle visuals.
* Status effect indicators.
* Appropriate interaction sounds.

Use high-quality original or appropriately licensed sounds.

Do not attempt the complete Stage 8.5 audio overhaul here.

12. Testing and Verification

Test every system independently and together.

Include:

* XP collection and progression.
* Enchanting offers and costs.
* Every implemented enchantment.
* Enchantment compatibility.
* Anvil repair and combination.
* Grindstone behaviour.
* Brewing recipes and transformations.
* Potion durations and effects.
* Splash and lingering potion behaviour.
* Mob and player status effects.
* Inventory and save/load.
* Death and respawn.
* Desktop and mobile interfaces.
* Regression across Stages 1–6.5.

Run complete relevant unit and browser test suites.

Fix genuine bugs. Do not weaken tests to manufacture passing results.

Clearly report tests that could not be completed.

13. Strict Stage Boundaries

Do NOT begin:

* Nether dimension progression.
* End dimension progression.
* Tridents or their associated combat systems.
* Online multiplayer or server infrastructure.
* Redstone and command systems.
* The full remaining Java Edition parity catalogue.
* The Stage 8.5 audio overhaul.

Tridents and any missing equipment catalogue entries remain part of Stage 12.

Preserve every existing feature from Stages 1–6.5.

14. Final Completion Report

Provide:

1. XP system implementation and test results.
2. Enchanting table implementation.
3. Enchantments implemented and verified.
4. Anvil and grindstone functionality.
5. Brewing stand and recipe coverage.
6. Potion effects and combat integration.
7. Inventory and persistence results.
8. Desktop and mobile test results.
9. Performance measurements.
10. Bugs found and fixed.
11. Remaining limitations.
12. Any incomplete or unverified functionality.

Clearly distinguish implemented, tested, partially implemented and missing features.

Completion requirement: Stage 7 must deliver a fully functional, interconnected XP, enchanting, anvil, grindstone and brewing progression system. No decorative-only implementations or fake functionality.

Do not begin Stage 7.5 until I approve Stage 7 as complete.
