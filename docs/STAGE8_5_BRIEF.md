BLOCKBOUND — Stage 8.5: Nether Completion, Sound & Audio Overhaul

This stage has TWO mandatory parts, in this exact order.

PART 1: Complete the missing Stage 8 Nether features.

PART 2: Complete the full Sound & Audio Overhaul.

Do not skip Part 1, combine the two parts into one rushed implementation, or begin Part 2 while significant Nether completion work remains unfinished.

The goal is to bring BLOCKBOUND closer to complete Minecraft Java Edition parity while maintaining its existing systems, quality and performance.

Use the existing repository and inspect the actual implementation before making changes. Do not assume a feature is complete simply because it exists in a report or has a placeholder.

⸻

PART 1 — NETHER COMPLETION AUDIT

1. Audit the existing Nether

Review the Stage 8 implementation and compare it against every outstanding item listed below.

For each feature:

* Check whether it already exists and works correctly.
* If missing or incomplete, implement it properly.
* Match Java Edition mechanics and behaviour as closely as possible.
* Integrate it with survival, creative, inventory, crafting, world generation, multiplayer, saving and loading where applicable.
* Do not create fake implementations or visual-only placeholders.
* Preserve existing Nether worlds and their saved data.

Do not unnecessarily rewrite working systems.

2. Missing Nether blocks and building content

Implement the missing content identified in the Stage 8 report:

* Stripped crimson and warped stems, with appropriate textures and behaviour.
* Signs and their corresponding wood variants.
* Shelves.
* Lanterns and soul lanterns.
* Soul campfires.
* Lodestones.
* Chains.
* Any associated crafting recipes, block interactions, placement rules, drops and inventory entries.

Ensure these blocks work in both survival and creative modes.

3. Missing items and equipment

Implement the outstanding items identified in the report:

* Spectral arrows.
* Armour trims and the required templates.
* Diamond spears.
* Bastion music disc.
* Bastion banner pattern.
* Enchanted golden apple.
* Dried ghasts.

Implement their appropriate recipes, loot sources, interactions, effects, animations and tooltips.

Where an item requires a system that does not exist yet, identify the dependency and implement the necessary supporting system rather than leaving an unusable item.

Do not introduce duplicate or conflicting item IDs.

4. Fishing and Nether-related recipes

Implement the missing fishing rod and its proper mechanics:

* Crafting recipe.
* Casting and retrieving.
* Fishing interactions where supported by the existing world systems.
* Durability and enchantment compatibility.
* Inventory and multiplayer synchronisation.

Fix the warped fungus on a stick recipe so it follows the correct Java crafting requirements and works properly.

5. Missing resource sources

The Stage 8 report identified several resources that still depend on temporary wandering-trader stand-ins.

Implement proper sources for:

* Phantom membranes.
* Dragon’s breath.
* Melons and melon slices.

Use the appropriate mobs, world content, structures, mechanics and interactions.

Remove the temporary trader-based substitutes once genuine sources exist. Do not leave duplicate or contradictory ways of obtaining these resources.

6. Nether environmental mechanics

Implement and test the following outstanding mechanics:

* Bubble columns above magma blocks and soul sand where appropriate.
* Correct falling-block behaviour through Nether portals.
* Correct potion-cloud behaviour through Nether portals.
* Reliable transfer of fast-moving arrows through portals.
* Correct explosion knockback affecting arrows and other applicable entities.
* Soul Speed particles and effects.
* Correct fire and environmental interactions.

Ensure these mechanics work in single-player and multiplayer.

7. Portal and mob behaviour fixes

Complete the following:

* Players logging in while inside a portal must be handled correctly without requiring awkward manual workarounds.
* Ender pearls must spawn endermites according to the appropriate Java mechanics.
* Piglins must have their appropriate dancing behaviour after defeating hoglins.
* Carved pumpkins must provide the appropriate protection against endermen.
* Nether portal entity transfer must be reliable for supported entities.
* Preserve passengers and vehicle relationships when transferring entities.
* Ensure portal transfers do not duplicate, lose or corrupt entities or items.

Test disconnecting, reconnecting, saving and restarting during portal journeys.

8. Block geometry and placement fixes

Fix the outstanding visual and mechanical issues:

* Wither skulls should support the appropriate 16-direction rotation.
* Gates placed between walls should connect and lower correctly where applicable.
* Ensure correct collision, placement, interaction and rendering.
* Check for visual gaps, incorrect hitboxes and broken block connections.

9. Nether parity review

Do another full audit of the Stage 8 report.

The list above is not permission to ignore other omissions. Review every item marked incomplete, missing, unverified or limited in Stage 8.

Classify each remaining item:

1. Implement in this stage if it is a missing Nether feature or a direct dependency of one.
2. Leave it for a later dedicated stage only if it genuinely belongs to a larger future system.
3. Document the reason for anything deferred.

Do not silently omit features.

Do not expand this into unrelated future dimensions, redstone or minigames.

10. Part 1 testing and completion gate

Before beginning Part 2:

* Test every newly implemented feature.
* Test existing Nether portal travel and dimension separation.
* Test Nether survival and creative interactions.
* Test multiplayer synchronisation.
* Test saving, loading, disconnecting and restarting.
* Check that existing Stage 1–8 features still work.
* Check that old worlds remain compatible.
* Fix regressions before continuing.

Produce a Part 1 report listing:

* Every feature implemented.
* Every feature already present and verified.
* Every remaining limitation and why it is deferred.
* Tests performed and actual results.
* Any failures and how they were resolved.

Do not begin Part 2 until Part 1 is implemented, tested and stable.

⸻

PART 2 — COMPLETE SOUND & AUDIO OVERHAUL

This must be a major quality milestone, not a quick addition of a few sound effects.

The goal is a coherent, polished, high-quality audio system throughout BLOCKBOUND.

The current sound system is incomplete. Many newer mobs lack individual voices, and several Nether interactions are silent or reuse unrelated sounds.

Replace this inconsistent approach with a complete, organised audio system.

11. Audio engine architecture

Build a central sound-event system that supports:

* Multiple simultaneous sound effects.
* Positional 3D audio.
* Distance-based attenuation.
* Directional audio.
* Appropriate stereo positioning.
* Sound variation to avoid repetitive playback.
* Pitch and volume variation where appropriate.
* Correct sound priorities.
* Sound limits to prevent excessive overlapping.
* Reliable audio loading and playback.
* Proper cleanup of finished audio sources.
* Multiplayer-compatible sound events.

Sounds should originate from the correct position in the world.

For example, a player should hear a nearby explosion more clearly than a distant one, and the direction should make sense.

Do not play every sound at maximum volume regardless of distance.

12. Complete block sound system

Every relevant block interaction should have an appropriate sound.

Include:

* Breaking blocks.
* Placing blocks.
* Walking on blocks.
* Running on blocks.
* Jumping and landing.
* Mining.
* Tool-specific interactions.
* Opening and closing doors.
* Trapdoors.
* Chests.
* Barrels.
* Buttons.
* Pressure plates.
* Levers.
* Furnaces and other functional blocks.
* Water and lava interactions.
* Fire.
* Glass and fragile blocks.
* Nether-specific blocks.

Different materials must sound different.

For example:

* Stone should sound like stone.
* Wood should sound like wood.
* Sand should sound soft and granular.
* Metal should sound metallic.
* Wool should sound soft.
* Nether materials should have appropriate distinctive sounds.

Do not assign one generic sound to every block.

13. Complete player sound system

Implement appropriate sounds for:

* Walking and running.
* Jumping.
* Landing.
* Swimming.
* Falling.
* Taking damage.
* Dying.
* Eating.
* Drinking.
* Using tools.
* Breaking blocks.
* Placing blocks.
* Drawing and shooting bows.
* Loading and firing crossbows.
* Sword attacks.
* Axe attacks.
* Critical hits.
* Sweeping attacks.
* Shield activation.
* Shield blocking.
* Shield breaking or disabling where appropriate.
* Armour and equipment interactions.
* Potion drinking and throwing.
* Experience collection and level-up events.

Combat sounds must feel responsive and satisfying without becoming excessively loud or repetitive.

14. Complete mob audio system

Every mob in BLOCKBOUND must have an appropriate audio identity.

This includes all existing Overworld mobs, variants, Nether mobs, animals, villagers and traders.

Implement appropriate sounds for:

* Idle sounds.
* Ambient voices.
* Movement.
* Footsteps where applicable.
* Attacks.
* Taking damage.
* Death.
* Special abilities.
* Interactions.
* Breeding and baby-related interactions.
* Taming.
* Riding.
* Environmental reactions.

Specifically audit the 48 mob types introduced in Stage 5 and all Nether mobs introduced in Stage 8.

The 35 mobs previously sharing generic footsteps or lacking their own voices must be addressed.

Do not simply give every animal the same generic noise.

Each mob should sound recognisable and appropriate to its identity.

15. Nether audio

The Nether must receive a complete and distinctive audio environment.

Include:

* Nether ambient atmosphere.
* Nether Wastes ambience.
* Soul Sand Valley ambience.
* Crimson Forest ambience.
* Warped Forest ambience.
* Basalt Deltas ambience.
* Portal activation and deactivation.
* Portal travel.
* Nether lava.
* Ghast sounds.
* Blaze sounds.
* Piglin sounds.
* Hoglin sounds.
* Zoglin sounds.
* Strider sounds.
* Magma cube sounds.
* Wither skeleton sounds.
* Nether fortress ambience.
* Bastion ambience.
* Respawn anchor interactions.
* Bartering.
* Nether explosions.
* Soul fire.
* Soul torches.
* Soul campfires.

Each biome should have its own recognisable atmosphere.

Do not make all five Nether biomes sound identical.

16. UI and inventory audio

Add suitable sounds for:

* Opening and closing inventory.
* Moving items.
* Picking up items.
* Dropping items.
* Equipping armour.
* Changing hotbar slots.
* Crafting.
* Smelting completion.
* Brewing.
* Enchanting.
* Anvil use.
* Grindstone use.
* Trading.
* Menu navigation.
* Button interactions.
* World creation and loading.
* Joining and leaving servers.
* Chat notifications.
* Match and game events.

Sounds must not become annoying through excessive repetition.

17. Audio quality and asset requirements

Audio quality matters.

Use high-quality audio assets that are legally usable.

You may use:

* Original sounds created specifically for BLOCKBOUND.
* Properly licensed sound libraries.
* Assets whose licences explicitly permit the intended use.

Do not copy, extract or redistribute copyrighted Minecraft audio recordings without permission.

If an appropriate sound cannot legally be used, create or source an original alternative that fits the intended sound.

Avoid:

* Low-quality placeholder sounds.
* Reusing unrelated sounds.
* Obvious repetitive audio loops.
* Sounds that are too loud or distorted.
* Silence where an important interaction should have audio.

Keep the game’s own identity while maintaining the familiar responsiveness expected from a polished voxel sandbox game.

18. Sound settings

Create a proper audio settings section.

Include:

* Master volume.
* Music volume.
* Sound effects volume.
* Ambient volume.
* Weather volume.
* Player volume.
* Hostile mob volume.
* Friendly mob volume.
* UI volume.

Include:

* Individual sliders.
* Mute controls where appropriate.
* Immediate preview when adjusting settings.
* Saved settings across sessions.
* Correct volume handling on desktop and mobile.

A player must be able to lower hostile mob sounds without lowering every other sound.

19. Music

Implement appropriate background music support.

Include:

* Overworld exploration music.
* Nether music.
* Main menu music.
* Appropriate transitions between environments.
* Configurable music volume.
* Smooth fades.
* No abrupt or overlapping tracks.

Use only original or properly licensed music.

Do not use copyrighted Minecraft music recordings without permission.

Music must not interfere with important gameplay sounds.

20. Desktop and mobile compatibility

The audio system must work across supported desktop and mobile browsers.

Test:

* Desktop audio playback.
* Mobile audio playback.
* Browser audio restrictions and user interaction requirements.
* Headphone and speaker output where testable.
* Volume settings.
* Positional audio.
* Multiple simultaneous sounds.
* Audio cleanup.
* Audio behaviour after changing dimensions.
* Audio behaviour after reconnecting to multiplayer.

Do not claim that a physical phone, tablet or speaker was tested unless it actually was.

21. Performance and reliability

The audio overhaul must not damage game performance.

Ensure:

* Audio sources are cleaned up.
* No uncontrolled sound accumulation.
* No excessive simultaneous playback.
* No major memory leaks.
* No severe performance impact.
* No broken audio after long play sessions.
* No audio duplication when reconnecting.
* No sound events playing from unloaded or destroyed entities.

Test crowded areas with many mobs and multiple players.

⸻

PART 3 — FINAL QUALITY ASSURANCE

After both parts are complete, perform a full regression audit.

Test:

1. Overworld survival.
2. Overworld creative.
3. Nether survival.
4. Nether creative.
5. Nether portal travel.
6. All new Nether blocks and items.
7. Mob audio and behaviour.
8. Player movement and combat audio.
9. Inventory, crafting and UI audio.
10. Audio settings and saved preferences.
11. Positional audio.
12. Multiplayer sound synchronisation.
13. Desktop controls.
14. Mobile touch controls.
15. Existing world loading and saving.
16. Performance during extended gameplay.

Run the existing test suites and add new tests where needed.

Fix actual bugs before declaring completion.

Do not modify tests merely to hide real game failures. If a test is incorrect, explain why and verify the underlying game behaviour independently.

Performance reporting

Report actual measurements only.

Clearly distinguish:

* Software rendering.
* Hardware GPU rendering.
* Headless browser testing.
* Emulated mobile testing.
* Physical device testing.

Do not claim physical iPhone, iPad or desktop GPU performance unless tested on those devices.

Final report

At the end, provide two separate completion reports:

PART 1 — Nether Completion

* Features completed.
* Features verified.
* Remaining limitations.
* Test results.

PART 2 — Sound & Audio Overhaul

* Audio architecture.
* Sound categories completed.
* Mob coverage.
* Nether audio.
* Music and settings.
* Desktop and mobile results.
* Performance and memory measurements.
* Remaining limitations.

Also report:

* Total unit tests.
* Total browser tests.
* Network tests.
* Build and typecheck results.
* Any tests that failed.
* Which failures were fixed.
* Any tests not completed.

Be completely honest about what was actually tested.

⸻

NON-NEGOTIABLE RULES

1. Complete Part 1 before Part 2.
2. Do not skip existing Stage 8 omissions.
3. Do not remove working Stage 1–8 features.
4. Preserve existing worlds and saved data.
5. Maintain multiplayer compatibility.
6. Support desktop and mobile.
7. No fake implementations or placeholders.
8. No unlicensed audio assets.
9. No false performance or testing claims.
10. Do not begin a later stage.
11. Do not redesign the entire game unnecessarily.
12. Prioritise correctness, quality and stability over rushing.

The expected result is a fully completed Nether feature set followed by a substantial, polished sound and audio overhaul. Both parts must be properly tested before declaring Stage 8.5 complete.
