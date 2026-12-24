# Stage 9: the brief, as given

**Not to be started until** what is left of the updates before it is live, the reports are sent, and the word "continue" is given.

---

BLOCKBOUND — STAGE 9: REDSTONE, COMMANDS & AUTOMATION

Implement a complete, functional Redstone, Commands and Automation system in the existing BLOCKBOUND project.

This is a major gameplay and technical expansion. The goal is to bring BLOCKBOUND’s redstone mechanics, command system and automation capabilities close to Minecraft Java Edition.

Do not remove, simplify, replace or break anything from Stages 1–8.6.

This includes:

* Survival and Creative modes.
* All existing blocks, items, mobs and wildlife.
* Combat, PvP and equipment.
* XP, enchanting and brewing.
* Nether and Overworld generation.
* Deep caves and underground generation.
* Multiplayer, accounts, servers and persistence.
* Vehicles and wildlife.
* Sound and audio systems.
* Desktop, mobile and controller support.

Before implementation, audit the existing codebase and identify which required systems already exist, which are incomplete and which are missing.

Do not duplicate existing features unnecessarily.

PART 1 — REDSTONE BASICS

Implement functional versions of the following:

* Redstone dust.
* Redstone torches.
* Redstone blocks.
* Levers.
* Buttons.
* Pressure plates.
* Weighted pressure plates.
* Redstone repeaters.
* Redstone comparators.
* Observers.
* Target blocks.
* Daylight detectors.
* Tripwire hooks and tripwire.
* Redstone lamps.
* Note blocks.
* TNT activation through redstone.

Every component must have proper textures, models, placement rules, interactions and functionality.

Redstone dust

* Connect automatically to compatible neighbouring components.
* Display correct connection shapes.
* Carry signal strength from 0–15.
* Lose signal strength over distance.
* Update correctly when blocks are placed or removed.
* Support vertical connections where appropriate.
* Work across chunk boundaries.
* Update reliably without visual or logical desynchronisation.

Repeaters

* Support adjustable delays.
* Support directional input and output.
* Prevent signal from travelling backwards.
* Support repeater locking.
* Work correctly with redstone dust and other components.

Comparators

* Support comparison and subtraction modes.
* Read container fullness.
* Read appropriate block states and signal sources.
* Produce correct output strengths.

Observers

* Detect block and state changes.
* Produce short redstone pulses.
* Detect relevant updates without triggering endlessly.
* Work correctly across chunk boundaries.

PART 2 — PISTONS & BLOCK AUTOMATION

Implement:

* Pistons.
* Sticky pistons.
* Piston extension and retraction.
* Block pushing and pulling.
* Correct movement limits.
* Slime blocks.
* Honey blocks.
* Sticky behaviour and block adhesion.
* Observer-triggered piston mechanisms.
* Redstone-powered doors and entrances.

Pistons must respect Java-style block movement restrictions.

Do not allow pistons to push immovable blocks or move more blocks than permitted.

Ensure moving blocks do not duplicate, disappear or corrupt saved worlds.

PART 3 — DISPENSERS, DROPPERS & HOPPERS

Implement fully functional:

Dispensers

* Store items.
* Activate through redstone.
* Perform item-specific dispensing behaviour.
* Support arrows, projectiles, buckets and other appropriate items.
* Have correct directional behaviour.

Droppers

* Release items.
* Interact correctly with containers.
* Support item transport systems.
* Activate through redstone.

Hoppers

* Pull items from containers above.
* Push items into compatible containers.
* Collect dropped items.
* Support hopper-to-hopper transfers.
* Respect transfer cooldowns.
* Support hopper locking.
* Prevent item duplication.
* Preserve item quantities and metadata.

All inventories and item transfers must persist correctly.

PART 4 — REDSTONE DOORS & MACHINERY

Support the construction of functional automated mechanisms, including:

* Automatic doors.
* Double doors.
* Hidden entrances.
* Piston doors.
* Redstone-powered bridges.
* Item sorting systems.
* Automatic furnaces.
* Automatic crop collection.
* Redstone clocks.
* Pulse generators.
* Signal switching systems.
* Basic logic gates.
* Combination locks.
* Multi-component circuits.

These should emerge naturally from the actual redstone mechanics.

Do not hardcode individual contraptions as special features.

PART 5 — RAILS & REDSTONE TRANSPORT

Implement the necessary rail systems:

* Rails.
* Powered rails.
* Detector rails.
* Activator rails.
* Minecart interactions with redstone.
* Minecart movement and braking.
* Redstone-controlled rail systems.

Make sure these work with existing minecart and transport systems, or implement the missing foundations.

PART 6 — COMMAND SYSTEM

Implement a real command parser and execution system.

Players must be able to open chat and enter commands using /.

Commands must have:

* Correct syntax.
* Arguments and validation.
* Useful error messages.
* Permission checks.
* Tab completion where supported.
* Consistent results.
* Server-authoritative execution in multiplayer.

Implement appropriate Java-style commands, including:

Player and world commands

* /help
* /gamemode
* /gamerule
* /difficulty
* /time
* /weather
* /tp
* /teleport
* /spawnpoint
* /setworldspawn
* /kill
* /effect
* /give
* /clear
* /enchant
* /xp and /experience
* /locate
* /summon
* /setblock
* /fill
* /clone
* /playsound
* /stopsound
* /say
* /tell
* /msg
* /w
* /seed

Implement additional commands where required for proper Java-style functionality.

Do not make commands merely display fake success messages. They must perform their actual actions.

Permissions

* Single-player worlds must respect world settings and cheats.
* Multiplayer servers must have appropriate owner, administrator and player permissions.
* Ordinary players must not be able to execute restricted administrative commands.
* Server owners must be able to control command permissions.
* Validate all command requests on the server.

PART 7 — COMMAND BLOCKS

Implement:

* Impulse command blocks.
* Repeating command blocks.
* Chain command blocks.
* Conditional and unconditional modes.
* Needs Redstone and Always Active modes.
* Delay in ticks.
* Command block facing direction.
* Previous Output display.
* Success count.
* Chain execution order.
* Correct activation and deactivation.
* Persistent command block configuration.

Command blocks must execute actual commands through the same command system.

Ensure command blocks cannot create infinite execution loops or crash the server.

Multiplayer security

* Command blocks must respect server permissions.
* Only authorised players should be able to place, edit or configure them.
* Server owners must be able to control command block availability.
* Never trust client-side command execution.

PART 8 — CREATIVE INVENTORY & SURVIVAL

Add every newly implemented block and item to:

* Creative inventory.
* Search and category organisation.
* Correct crafting recipes.
* Appropriate drops.
* Furnace recipes where applicable.
* Survival progression.

Ensure all items have correct textures, names, stack limits and interactions.

Redstone components must be obtainable through appropriate survival recipes.

Do not add placeholder blocks or decorative-only versions of functional redstone components.

PART 9 — WORLD GENERATION & COMPATIBILITY

* Preserve existing worlds.
* Do not regenerate previously explored terrain.
* Ensure new redstone components can be placed in existing worlds.
* Ensure all redstone state persists after saving and reloading.
* Ensure automation works across chunk boundaries.
* Ensure unloaded chunks do not cause item duplication or lost redstone states.
* Ensure existing multiplayer worlds remain compatible.

PART 10 — MULTIPLAYER

Everything must work in real multiplayer.

Test:

* Two or more separate browser clients.
* Redstone activation visible to every player.
* Shared piston mechanisms.
* Shared containers and hopper transfers.
* Dispenser and dropper synchronisation.
* Command permissions.
* Command block permissions.
* Server restarts and persistence.
* Players interacting with the same redstone circuits simultaneously.

The server must remain authoritative.

Do not implement client-only redstone simulation or fake multiplayer synchronisation.

PART 11 — PERFORMANCE & RELIABILITY

Redstone can create significant server workloads.

Implement efficient update scheduling and avoid unnecessary recalculation.

Requirements:

* Avoid infinite update loops.
* Avoid excessive repeated block updates.
* Avoid unnecessary server tick usage.
* Handle large circuits safely.
* Handle multiple automated systems running simultaneously.
* Prevent item duplication and inventory corruption.
* Prevent command execution abuse.
* Ensure chunk loading remains stable.

Do not introduce artificial restrictions that unnecessarily prevent ordinary redstone constructions.

PART 12 — TESTING

Before declaring Stage 9 complete:

1. Run the complete unit test suite.
2. Run the complete browser regression suite.
3. Run production builds and type checks.
4. Test every redstone component individually.
5. Test signal strength and repeater timing.
6. Test comparator behaviour.
7. Test observers and pistons.
8. Test hoppers, dispensers and droppers.
9. Test automated contraptions.
10. Test command syntax and execution.
11. Test command block types and modes.
12. Test permissions and multiplayer security.
13. Test chunk boundaries and save/load.
14. Test desktop, mobile and controller compatibility.
15. Measure performance with multiple active circuits.

Fix genuine failures before completion.

Do not claim tests passed if they were not run.

Do not claim physical-device or real-GPU testing if only software-rendered browser tests were used.

FINAL REPORT

Provide a detailed report containing:

* Every redstone component implemented.
* All piston and block movement mechanics.
* Dispensers, droppers and hoppers.
* Rails and automation.
* Commands implemented and tested.
* Command block functionality.
* Creative and survival integration.
* Multiplayer and permission testing.
* Persistence and compatibility.
* Unit and browser test results.
* Actual performance measurements.
* Remaining bugs and limitations.
* Exact files changed and Git commit hash.

Do not begin Stage 10 until Stage 9 is fully implemented, tested and reported.

The game must remain BLOCKBOUND. Preserve all previous stages and their functionality.
