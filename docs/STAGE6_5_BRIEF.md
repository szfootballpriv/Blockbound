# Stage 6.5 brief (as given)

**Status: not started.** It begins when the go-ahead comes, after the Stage 6
report.

---

BLOCKBOUND — STAGE 6.5: ADVANCED COMBAT & EQUIPMENT

Objective

Expand BLOCKBOUND’s combat system into a polished, deep, Minecraft Java Edition-inspired combat experience.

This stage builds directly on Stages 1–6. Improve the existing combat mechanics and equipment rather than creating disconnected systems.

The goal is responsive, balanced and satisfying combat in both survival gameplay and the Stage 6 PvP practice arena.

1. Audit Existing Combat

Before implementing anything:

* Inspect the current combat system and all existing weapons, tools and armour.
* Review the Stage 6 PvP bot implementation.
* Identify which mechanics already work and which are missing or incomplete.
* Preserve working features and avoid duplicating existing systems.
* Ensure all new systems integrate with the existing inventory, crafting, durability, health and damage systems.

2. Advanced Combat Mechanics

Implement and refine Java-style combat mechanics:

* Attack cooldowns and attack-strength scaling.
* Critical hits, including correct jumping and falling conditions.
* Sprint attacks and knockback.
* Weapon-specific attack damage and attack speed.
* Sword sweeping attacks.
* Weapon reach and accurate hit detection.
* Knockback resistance and damage calculations.
* Attack interruption and damage immunity timing.
* Proper combat feedback, hit sounds, particles and visual effects.
* Accurate damage handling against players and mobs.

Combat must feel responsive and consistent. Avoid delayed hits, incorrect knockback, double damage or attacks registering through obstacles.

3. Shields and Blocking

Implement a complete shield system:

* Shield crafting and inventory integration.
* Equipping shields in the off-hand.
* Proper blocking direction and angle.
* Correct damage reduction when blocking.
* Shield durability and damage.
* Shield disable mechanics when hit by an axe.
* Appropriate blocking animations, sounds and visual feedback.
* Correct interactions with arrows and other supported projectiles.

Shield behaviour must be tested against both mobs and the Stage 6 PvP bot.

4. Ranged Combat

Expand ranged combat with Java-style mechanics.

Implement and integrate:

* Bows and their charging mechanics.
* Arrow ammunition and projectile physics.
* Arrow trajectory, gravity and collision.
* Draw strength affecting arrow speed and damage.
* Accurate projectile damage and knockback.
* Arrow pickup and recovery where applicable.
* Crossbows, including loading, charging and firing.
* Crossbow ammunition compatibility and projectile behaviour.

Ensure projectiles interact correctly with blocks, shields, mobs and players.

5. Equipment and Combat Balance

Review existing equipment and improve its integration.

* Ensure swords, axes and other existing weapons have distinct combat characteristics.
* Ensure armour protection, toughness and durability work consistently.
* Verify weapon and armour durability decreases correctly.
* Ensure equipment is saved and restored correctly.
* Ensure crafting recipes and materials are consistent with existing progression.
* Avoid introducing equipment that duplicates existing items.

Do not arbitrarily increase damage or health just to make combat feel harder.

6. PvP Bot Integration

The Stage 6 bot must understand the newly implemented mechanics.

Verify that bots can:

* Use shields intelligently.
* Recognise and respond to ranged attacks.
* Use appropriate weapons at different distances.
* Respect attack cooldowns.
* Use critical hits and sprint attacks when appropriate.
* Avoid predictable, repetitive combat behaviour.
* React to blocking and shield disabling.
* Switch equipment when the situation requires it.

The bot must follow the same legitimate combat rules as the player. No cheating, teleporting, impossible reactions or attacks through walls.

7. Inventory, Crafting and Survival Integration

Every new item must work throughout the game:

* Correct inventory icons and item names.
* Proper stack sizes.
* Crafting recipes.
* Durability and item breakage.
* Dropping and picking up.
* Saving and loading.
* Creative inventory integration.
* Correct death-drop behaviour.
* Proper equipment interaction with existing armour and inventory slots.

No decorative or non-functional equipment.

8. Visuals and Audio

Combat needs clear and satisfying feedback.

Implement or improve:

* Weapon attack animations.
* Shield blocking visuals.
* Arrow and crossbow projectile visuals.
* Critical-hit particles.
* Hit and damage feedback.
* Weapon-specific sounds.
* Shield block and shield disable sounds.
* Appropriate equipment and projectile sounds.

Use original or appropriately licensed sound assets. Do not use unauthorised Minecraft audio files.

9. Desktop and Mobile Support

All combat features must work on:

* Desktop keyboard and mouse.
* Mobile landscape controls and touch input.

Ensure mobile players can attack, block, aim, fire projectiles and switch equipment comfortably.

Do not introduce unnecessary additional buttons. Keep controls consistent with the existing interface.

10. Testing and Performance

Test:

* Every weapon and equipment type.
* Attack cooldowns and damage calculations.
* Critical hits and knockback.
* Shield blocking and disabling.
* Bow and crossbow charging and firing.
* Projectile collision and damage.
* Armour protection and durability.
* Mob combat.
* PvP bot combat.
* Inventory, crafting and save/load.
* Desktop and mobile gameplay.
* Regression across Stages 1–6.

Fix genuine bugs before declaring completion.

Report actual performance measurements. Do not invent real-device or GPU testing results.

11. Strict Stage Boundaries

Do NOT begin:

* XP progression.
* Enchanting or enchantment tables.
* Anvils or enchantment combinations.
* Brewing stands or potion brewing.
* Nether progression.
* Online multiplayer or server systems.
* Tridents or unrelated remaining Java parity features reserved for later stages.

These belong to later roadmap stages.

12. Final Report

When complete, provide:

1. Features implemented.
2. Existing features improved.
3. Combat mechanics verified.
4. Equipment and weapon testing results.
5. PvP bot integration results.
6. Desktop and mobile testing results.
7. Performance measurements.
8. Bugs fixed.
9. Remaining limitations.
10. Any incomplete features.

Be honest about what was actually tested.

Completion requirement: Stage 6.5 must deliver a fully integrated, functional and tested advanced combat and equipment system. Do not simply create item models or interfaces without working mechanics.

Preserve all previous stages. Do not begin Stage 7 until I approve Stage 6.5 as complete.
