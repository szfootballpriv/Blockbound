# Stage 6.5 brief (as given)

**Status: in progress.** This is the second version of the brief, given after
Stage 6 was reported; it replaces the first.

---

BLOCKBOUND — STAGE 6.5: ADVANCED COMBAT & EQUIPMENT

Objective

Build on the completed Stage 6 PvP Bot & Combat AI implementation.

Stage 6 already introduced extensive combat mechanics, shields, offhand equipment, bows, arrows, combat AI, arenas, kits and match systems.

Do not rebuild, duplicate or unnecessarily modify these systems.

This stage focuses on genuine missing features, incomplete Java Edition details, additional combat equipment and integration testing.

1. Mandatory Stage 6 Audit

Before coding, inspect the actual repository and Stage 6 implementation.

Treat the following as already implemented unless testing proves otherwise:

* Attack cooldowns and attack-strength scaling.
* Critical hits and sweeping attacks.
* Sprint attacks and W-tapping/S-tapping.
* Player-versus-player damage and knockback.
* Armour calculations and damage immunity.
* Shields and offhand equipment.
* Bows, arrows and projectile combat.
* Cobwebs and environmental combat interactions.
* Weapon switching, blocking, healing and combat AI.
* PvP arenas, matches, kits and match resets.

Do not recreate these systems.

Identify genuine missing or incomplete features and focus on those.

2. Crossbows

Implement a complete Java-style crossbow system.

Include:

* Crossbow item and inventory integration.
* Correct crafting recipe.
* Loading and charging mechanics.
* Loading progress and visual feedback.
* Arrow ammunition compatibility.
* Firing and projectile behaviour.
* Projectile damage and collision.
* Correct interactions with shields and armour.
* Durability and item breakage.
* Saving and loading.
* Creative inventory integration.

Make sure the crossbow feels different from the existing bow.

Do not implement enchantments or enchantment effects here. Those belong to Stage 7.

Do not duplicate the existing bow system.

3. Shield Accuracy Audit

Stage 6 implemented shields, but three Java Edition details remain unconfirmed.

Investigate and verify:

* Exact shield blocking angle.
* Exact durability damage rules.
* Axe disabling duration and behaviour.

Compare the implementation against the intended Java Edition behaviour.

Fix any inaccuracies found.

Preserve the existing shield mechanics that are already correct.

4. Thrown Projectile Verification

Verify the behaviour of:

* Eggs.
* Snowballs.

Check:

* Projectile movement and gravity.
* Collision with blocks and entities.
* Player and mob interactions.
* Knockback behaviour.
* Correct damage or lack of damage.
* Inventory consumption.
* Projectile visuals and sounds.

Compare behaviour with Java Edition and correct any discrepancies.

Do not invent damage or knockback where vanilla does not provide it.

5. Combat AI Improvements

Stage 6 already provides a sophisticated combat bot.

Do not rebuild its brain, movement or existing decision-making.

Investigate remaining limitations, particularly:

* Sneaking behaviour.
* Tactical use of existing equipment.
* Situational positioning.
* Combat decisions involving crossbows.
* Reactions to thrown projectiles.

Only implement improvements that genuinely add value.

Keep all four difficulty levels fair. Do not increase health, damage, speed or reach to simulate intelligence.

6. Combat and Equipment Integration

Test all existing and newly implemented equipment together.

Verify:

* Swords and axes across all tiers.
* Existing armour types.
* Shields and offhand interactions.
* Bows and arrows.
* Crossbows and ammunition.
* Eggs and snowballs.
* Weapon cooldowns and durability.
* Equipment switching.
* Inventory, crafting and item dropping.
* Death drops and save/load.

Ensure equipment works in survival, creative mode and the existing PvP practice arena.

7. Visual and Audio Feedback

Add appropriate visual feedback for genuinely new or improved mechanics.

Crossbows should have proper loading and firing feedback.

Thrown projectiles should have appropriate visuals.

Reuse existing sound infrastructure where appropriate. Do not attempt a complete audio overhaul here; that is reserved for Stage 8.5.

Use original or appropriately licensed audio assets.

8. Testing

Test:

* Crossbow crafting, loading and firing.
* Projectile physics and collision.
* Shield blocking accuracy.
* Shield durability and disabling.
* Egg and snowball behaviour.
* Combat bot interactions with new equipment.
* Inventory and durability.
* Save/load.
* Desktop and mobile controls.
* Regression across Stages 1–6.

Run complete relevant unit and browser test suites.

Do not weaken tests to manufacture passing results.

Clearly distinguish real game bugs from incorrect test expectations.

9. Strict Stage Boundaries

Do not implement:

* XP progression.
* Enchantments or enchanting tables.
* Anvils.
* Brewing or potions.
* Nether progression.
* Online multiplayer.
* Tridents or other remaining Java Edition parity features reserved for Stage 12.
* The full Stage 8.5 sound overhaul.

Do not add unrelated features.

10. Final Report

Report:

1. What Stage 6 already provided and was preserved.
2. New features implemented.
3. Existing mechanics corrected.
4. Crossbow testing results.
5. Shield and projectile accuracy results.
6. Bot improvements.
7. Desktop and mobile testing.
8. Performance measurements.
9. Remaining limitations.
10. Any incomplete work.

Be precise and honest about what was actually tested.

Completion requirement: Stage 6.5 must add meaningful functionality beyond Stage 6 without duplicating completed work. Preserve all previous stages.

Do not begin Stage 7 until I approve Stage 6.5.
