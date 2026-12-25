# Stage 9: Redstone, Commands and Automation

With it, as one update: Lifesteal and Hardcore servers, team fights and Shield Training against bots, the recipe book, and online play that hides the way to the server.

**Read this first.** All browser tests ran in headless Chromium on a computer without a graphics card. They show that things work and what is on the screen;
they say nothing about the frame rate on your own devices. No real phone and no real controller was used: both were imitated. I cannot hear, so the new
sounds were checked for being there and being played, not for how they sound. The speeds below are from this computer, which is faster than the free server.

## 1. Redstone

All of it runs on the server, with Java's timing, also in single-player. Nothing is a ready-made machine: doors, clocks and sorters come out of how the parts work.

| Part | What it does |
| --- | --- |
| Redstone dust | 15 blocks far, one weaker with each; climbs blocks; lies as a line, a cross or a dot; powers what it points at |
| Redstone torch (floor and wall), block of redstone | Gives power; the torch goes out when its block is powered, and burns out when it flickers |
| Lever, buttons (stone 20 ticks, wood 30), pressure plates (stone, wood, and the two that weigh) | Switches |
| Repeater | Four delays, locks from the side |
| Comparator | Compare and subtract; reads chests, barrels, furnaces, hoppers, droppers, dispensers, cauldrons, composters, hives, carts, command blocks |
| Observer | One pulse when what it looks at changes |
| Target, daylight detector, tripwire with hooks, trapped chest, jukebox | Signals from an arrow, the sun, a walker, an open chest, a playing disc |
| Lamp, note block (instruments by the block under it), TNT, iron door and iron trapdoor, wooden doors, gates and trapdoors | Answer a signal |

**Pistons.** Piston and sticky piston push up to 12 blocks one cell in three ticks, also up and down. Slime and honey take along what they touch, but not each other. Slime throws people up,
honey slows them and holds them at its side. Weak things (torches, crops) break and drop once. Obsidian, bedrock, chests and whatever else holds something stay. People and animals are pushed, also online.

**Hoppers, dispensers, droppers.** A hopper moves one thing every 8 ticks, stops while powered, feeds and empties chests (double ones too), barrels, furnaces of all kinds, brewing stands, composters, jukeboxes and
carts, and picks up what falls on it. A dispenser shoots arrows, eggs, snowballs, potions and fire charges, fills and empties buckets and bottles, lights fires and TNT, spreads bone meal, shears, hatches eggs, puts on armor, and
sets down boats and carts. A dropper throws anything out as it is or hands it on.

**Rails and minecarts.** Rails with corners and slopes, powered, detector and activator rails. Minecart, and with chest, furnace, TNT, hopper or command block. One can ride, push, link up with a furnace cart, and send carts by redstone.

**Machines built and tried in the tests:** automatic doors, a four-block piston door, a drawbridge, a combination lock, repeater, comparator, observer and hopper clocks, a pulse maker, NOT, OR, AND and XOR, a memory of two torches, an item sorter, a furnace that
feeds itself, a water harvester, a sugar cane cutter, a cart that fills up and unloads by itself, and a flying machine.

## 2. Commands

Type `/` in the chat. There are colours, suggestions while you type, Tab, and messages that say what is wrong and where. The page only sends text; the server reads and does everything.

`help gamemode defaultgamemode gamerule difficulty time weather tp teleport spawnpoint setworldspawn kill damage effect give clear enchant item xp experience locate summon ride rotate setblock fill clone particle playsound stopsound say me tell msg w
tellraw title execute scoreboard trigger tag random spreadplayers seed list kick ban pardon banlist op deop`

- **Selectors:** `@a @p @r @s @e @n` with conditions such as `[type=cow,distance=..10,limit=3]`. Positions with `~` and `^`.
- **Game rules:** 45, under their newest names (the older names are understood too), and they really act: the clock, weather, growth, fire, drops, TNT, sleep, spawning, damage, portals.
- **Who may:** in single-player when Allow Commands is on (chosen when the world is made). On a server players may only use the harmless ones (help, list, tell, me, trigger), administrators most, the owner all of them. The owner can set the rank for every single command
  in the server's settings, and switch command blocks off.

## 3. Command blocks

Impulse, repeating and chain; conditional or not; Needs Redstone or Always Active; delay in ticks; six directions; previous output; success count, which a comparator reads. A chain runs in order within one tick, each block at most once, and stops after `max_command_sequence_length`, so
no ring of them can run without end. Only operators in Creative can place, open or set them, checked by the server. They run with the rank of command blocks: no bans, no kicks, no ranks.

## 4. Creative and Survival

- The creative inventory has pages (Building, Coloured, Natural, Functional, Redstone, Tools, Combat, Food, Ingredients, Spawn Eggs, Operator) besides the search.
- Everything can be made or found in Survival with the newest version's recipes, and drops itself. Command blocks are for operators only, as in Java.

## 5. The rest of the update

- **Lifesteal servers:** kill a player and you gain a heart, they lose one; other deaths cost nothing; 20 hearts at most; at 0 you are banned from that server (the owner watches as a spectator instead). **Hardcore servers:** Hard, one life, then you watch.
- **Border** (blocks each way, every height, every dimension) and **combat logging** (15 seconds, with a warning and a small timer) as server settings.
- **On the screen**, each can be shown or hidden: combat timer, how long potions last, armor durability on the left, low fire.
- **Bot PvP:** 1v1 to 3v3 with bots beside you. **Shield Training:** a bot in plain diamond that always shields, or shields in a beat (slow, medium, fast), without rounds; when it dies it comes back.
- **Recipe book**, as in Java: every recipe, those you can make and those you cannot; one click lays it out.
- **Online:** your blows show at once instead of after the trip to the server and back; blocks you break no longer come back on a bad line; others move more evenly when the server is slow. The distance between you and the United States is still there: what the server alone can decide
  (who won a fight, what drops) still takes that long.
- **Elephants and gorillas** have young only as male and female.
- **The page loads itself again** when an update of the website arrives while it is opening.

## 6. Found and repaired on the way

- A hundred lamps going on and off took 29 ms of every tick, 323 at worst. Light is now worked out once per tick for all changes together: 2.5 ms, 21 at worst. Everything that changes light gains by it.
- The server could crash as a whole when it closed its helper threads while one was still packing land. They now finish first. (This was in the live game too.)
- Without a bed one gets up again up to 10 blocks from the world's starting point, as in Java, not always on the very same block. `/gamerule respawn_radius 0` gives the old way.
- Buckets and dispensers wash away crops, rails and torches, which drop. Before, nothing happened.
- Buttons, plates and carpets can be seen in the hand.

## 7. Tests

@@TESTS@@

**Two browsers at once** (`onlineRedstone.spec`): a lever pulled by one lights the lamp for both; both switch the same circuit at the same moment; a piston moves for both; hoppers and a shared chest agree; dispenser and dropper; a cart; an ordinary player is refused commands and command blocks; a command block and a circuit go on after the server was shut down and started again.

**An old world:** made with the live version (8.7), opened with this one: every block the same (flowing water aside), and the inventory with armor and enchantments, a chest, a named cow. Redstone can be built in it, and it was saved and opened again.

**Old servers:** a creative, a survival and an arena server made by the live server program, in a PostgreSQL database (what yours uses) and in a file, then opened by the new one: accounts, passwords, roles, 370,000 blocks each (flowing water aside),
the chest, what players carried and where they stood are the same. A lamp with a lever works in it, seen by both players, and so do the owner's commands.

## 8. Speed

One tick of the server may take 50 ms.

| At work, all at once | Mean | Worst tick |
| --- | --- | --- |
| 100 fast clocks | 2.5 ms | 12 ms |
| 100 lamps, each on a clock of its own | 2.5 ms | 21 ms |
| 50 sticky pistons that never rest | 1.5 ms | 13 ms |
| 1000 hoppers | 0.6 ms | 1.4 ms |
| 16 fields of 225 dust, going on and off together | 4.3 ms | 51 ms |
| 40 minecarts | 0.7 ms | 1.8 ms |
| 100 command blocks, every tick | 2.1 ms | 4.7 ms |
| 40 clocks, 20 pistons, 320 hoppers and 10 carts | 2.7 ms | 14 ms |

The free server has a tenth of a processor, so there the same machines take many times as long. A few farms and doors are fine; hundreds of clocks would slow it down.

Without machines the update costs it next to nothing: a copy held to a tenth of a processor, the same world with 80 animals and monsters and one player, made 15.9 steps a second in the first 36 seconds, and 16.8 with the live version (one run each; that much is chance). Joining took 9.9 s and 8.8 s.

## 9. What is not there, or not known

- Commands of Java's that are missing: `worldborder` (it is a server setting), `tick`, `forceload`, `data`, `function`, `schedule`, `bossbar`, `team`, `advancement`, `attribute`, and `fill ... strict`.
- No crafter. No mace yet, so the mace limit for servers comes together with it.
- Not listened to, and not tried on a real phone, controller or graphics card (see above).
@@KNOWN@@

## 10. Files and commit

@@FILES@@
