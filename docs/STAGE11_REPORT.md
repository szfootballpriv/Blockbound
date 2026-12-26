# Stage 11: End Dimension and Boss Progression

**Read this first.** All browser tests ran in headless Chromium on a computer without a graphics card. They show that things work and what is on the screen;
they say nothing about the frame rate on your own devices. No real phone, no real controller, no Safari and no connection over the real internet was used: phone and controller were imitated, and the online tests ran on one computer.
**I cannot hear.** Sounds were checked for being there, being licensed and being played by the game's audio system; no human has listened to them yet.
All layouts, models and textures are our own.

## 1. What is there

### The End

- **A third world of its own**, with its own time, mobs, saves and simulation. Its land follows from the world's seed alone: the main island, the void round it, and the outer islands from about 1000 blocks out, big and small, with chorus plants.
- **The main island** has ten obsidian pillars (two of them caged), the bedrock fountain in the middle and the dragon.
- **Travel:** the stronghold's portal opens with twelve Eyes of Ender. The land on the other side is loaded first, and you are safe until your screen has it. You arrive on the obsidian slab, and go home through the fountain to your bed or the world's spawn. Animals, items and thrown things go through as well.
- **Gateways:** one opens each time a dragon falls, up to twenty. They lead to the outer islands and back. You can throw a pearl in.
- **Looks:** the dark sky with its specks, the End's own light and fog, its flashes, portal particles, and a violet veil while you travel.

### The Ender Dragon

- **A real boss**, run by the server: it circles, shoots, comes down on the fountain, breathes, roars, beats with its wings and charges. 200 health, blows count in full on the head only, and its health is in a bar for everybody near.
- **Crystals** heal it with a beam. Break one and the beam is gone, it explodes, and it hurts the dragon if that one was healing it.
- **Its death** takes ten seconds of light and gives 12,000 experience the first time (500 later), the egg (the first time only), a gateway and the way home.
- **Calling it back:** four End Crystals, one on each side of the fountain. The pillars are built again one by one with their crystals, then it comes. Break one of the four and it is off.
- **There is only ever one.** The fight belongs to the End and is saved with it, also in the middle of a fight, of the dragon's death, or of its return.

### End cities, ships, shulkers

- **Cities** stand on the outer islands: towers of different heights and forms, rooms, bridges, stairs to climb on foot, loot chests, End rods. Every one is different. Some have a **ship** with the elytra, the dragon's head at the bow, two chests and a brewing stand with healing potions.
- **Shulkers** sit on floors, walls and ceilings, open to look and shoot, and hide when hurt. Their shots follow you and lift you for ten seconds; you can strike them down. Badly hurt, they go somewhere else. They drop shells, more with Looting.
- `/locate structure end_city` finds the nearest one.

### Blocks and items

End stone and its bricks with stairs, slabs and walls; purpur blocks, pillars, stairs and slabs; chorus plants, flowers and fruit, popped fruit; End rods; dragon egg; dragon head; End Crystals; dragon's breath in bottles; shulker shells; elytra; firework stars and rockets; and **shulker boxes** in 16 colours and plain.
Everything has its recipes, tools, drops, place in the creative inventory and the recipe book.

- **Shulker boxes** keep what is in them when broken, blown up or pushed by a piston, also with a name. They cannot go into each other. Dispensers put them down, hoppers fill them, comparators read them. Two players see the same things in one; things cannot be doubled.
- **Eyes of Ender** can be thrown: they fly towards the nearest stronghold, one in five breaks.

### Elytra

- Put on in the chest slot, opened with a second jump. Gliding, steering, diving and climbing follow Java's sums, so do wear (one a second), landing and crashing.
- **Rockets** push you, for longer with more gunpowder. Stars in them hurt. They also go into crossbows and dispensers.
- Two phantom membranes on an anvil mend half of it. At its last point it folds and does not break.
- Works with keyboard and mouse, touch and controller. Other players see your wings, and your rockets.

### Asked for on the way

- **Bot PvP arena:** the roof is much higher, 150 blocks over the floor.
- **Mace Scenarios:** you fall, a bot is in the air somewhere at another angle each time, and you smash it. Then you are back on top with a new one.
- **Stun Slam:** the bot always holds its shield, and raises it again at once after you broke it.
- **Immortal Bot:** hit it as long as you like; it counts hits, the best one and the total.
- **Totems of Undying** in Bot PvP: 1, 3 or 5. They also work in normal worlds.
- **Wind charges and pearls** now meet as in Java: a burst pushes a pearl on its way, and a pearl can be caught in the air.
- **Name tags** are seen through and between blocks, fainter, as in Java; sneaking hides them.
- **Mace:** Density and Breach cannot be together on one, by any way.

## 2. What is not complete

- Shulker boxes and chests open without a moving lid.
- There is no view of yourself from outside, so you see your own wings only in the inventory; others see them on you.
- Nobody has listened to the new sounds.
- Raids, creepers, ravagers and snow golems are still not in the game, as before.

## 3. Where it differs from Java

- No thick fog closes in during the fight, and Night Vision does not brighten the End's fog: it glowed pink against our dark sky.
- Wings close in water. One crawls only after gliding into a low gap.
- A shulker cannot be stood on quite like a block.
- End city chests have no beetroot seeds, since there is no beetroot. The wandering trader no longer sells dragon's breath: it now comes from the dragon.
- The eye of ender leaves the hand a moment before its way is known; where there is no stronghold it comes back.
- A portal that was filled with eyes in an older version, when it still led nowhere, opens for whoever comes within three blocks of it.
- The End has one list of biomes and one kind of island land; the forms are our own.

## 4. and 5. Tests

@@TESTS@@

## 6. Multiplayer and server

Everything of the End is decided by the server; the page shows it. Tested with real connections and with two separate browsers:

- Two players in one fight: the same dragon, the same bar, the same crystals. One who comes later sees the fight as it stands.
- One drops out in the middle: it goes on. **The server is stopped and started again** in the middle of the fight, after the dragon's death and halfway through its return: health, crystals, egg and gateway are as they were.
- Both strike the last blow at the same moment, twice: one death, 12,000 experience once, one egg, one gateway.
- Four crystals, two from each player: one dragon comes back.
- One player in the End and one above do not see each other and hear nothing of the fight.
- Two take the same stack out of one shulker box at the same moment: it is there once.
- One glides with rockets, the other sees them where they are, and the server puts nobody back. Somebody who flies faster than wings can is put back.

## 7. Land, old worlds, old servers

- **The same seed gives the same End**, whichever piece of land is made first, and another seed another one. Checked block for block for the islands, pillars and cities.
- **Old single-player worlds:** a world was made and saved by the live version (Update 10), then opened by this one in the same browser. All 234,608 blocks looked at were the same, and so were the chest, everything carried and the cow with a name. Redstone worked, and after saving and opening again all was still the same. A stronghold portal, filled with eyes in the old version, opened when the player came near. They went through, met the dragon and ten crystals, left the game in the End, came back there, and went home to an unchanged house.
- **Old servers:** a creative, a survival and an arena server were made by the live server program, once in a file and once in a PostgreSQL database (what yours uses), then opened by this one. Accounts, roles, what was carried, 37 diamonds in a chest and 369,820 blocks each were the same, but for some water that had flowed on (9 to 14 blocks). The owner walked through a portal into the End while the friend stayed above.
- Nothing in an old world is reset or written over: the End is a world beside the others, made when somebody first goes there.

## 8. Speed

Measured on the test computer: 4 processor cores, 16 GB, no graphics card, Node 22 and headless Chromium, nothing else running.

| Making a piece of land (16 × 16 blocks), mean of 256, two rounds | |
| --- | --- |
| Overworld, for comparison | 27.4 and 25.4 ms |
| Main island | 0.5 and 0.6 ms |
| Outer islands | 0.7 and 1.0 ms |
| Around an End city with a ship | 0.7 and 1.0 ms |

(Measured inside the test tool, which slows such loops down two or three times. As the game runs it, the Overworld takes 9 to 10 ms, the same as Update 10 on the same machine: three rounds of each, one after the other.)

| One step of the rules, for which there are 50 ms | mean | 95 of 100 under |
| --- | --- | --- |
| Dragon fight, one player, ten crystals, endermen | 1.9 ms | 2.7 ms |
| Dragon fight, four players | 2.2 ms | 3.2 ms |
| End city with shulkers shooting | 1.5 ms | 2.2 ms |

**In the browser** (render distance 6, small window; the page's own work for one picture, middle and what 95 of 100 stay under):

| | Picture | Step of the rules | Memory |
| --- | --- | --- | --- |
| Overworld, at the start | 19.5 / 53 ms | 3.3 / 12.5 ms | 148 MB |
| The dragon fight | 4.4 / 13 ms | 1.5 / 2.8 ms | 103 MB |
| End city | 4.8 / 10 ms | 1.4 / 4.4 ms | 112 MB |
| A flight of 4000 blocks over the outer islands | 1.2 to 2.8 / 5 to 11 ms | 1.1 to 1.5 / 2.4 to 5.5 ms | 102 to 110 MB |
| Back at the fight | 4.7 / 12 ms | 1.7 / 3.9 ms | 112 MB |

Nothing piles up in memory. The way into the End took 4.4 s until everything was drawn.

**The server with the free host's settings** (its memory limit, one thread, at most 500 pieces of land), four players, two at the dragon and two far out on different islands, one of them flying: at most 322 MB, 7 to 18% of one core of the test computer. The host gives 512 MB and a much slower core.

## 9. Known faults and limits

**Found by the complete runs of this stage and put right** (the last two are in Update 10 as well):

- Coming home from the End could put a player into an open End portal, if one stood where the world begins, and so straight back into the End.
- Clips: on a busy computer the sound ran 0.4 to 0.7 s ahead of the picture. Now within 0.1 s in Chrome, Edge and new Safari. The older way, for Safari before version 26, was about 0.35 s late and is now about 0.2 s late, tried in Chromium, not in Safari.
- Somebody who stepped off a boat into the water beside it was sometimes put back a step by a busy server.

**Still so:**

- What section 2 and 3 name.
- What a graphics card has to do is not measured; the free server's settings were tried on the test computer, not on the server itself, since this version is not there yet.
- The free server is small. The fight keeps 169 pieces of land awake while somebody is at the middle of the End; it has room for 500.

## 10. and 11. Files and commit

Branch `stage-11`, measured from Update 10 (`71b962e`). The commit is the one that holds this report; its number is in the message that came with it. Every file (A: new, M: changed):

```
@@FILES@@
```
