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

@@OLD@@

## 8. Speed

@@SPEED@@

## 9. Known faults and limits

- What section 2 and 3 name.
- What a graphics card has to do is not measured; neither is the free server itself, since this version is not there yet.
- The free server is small. The fight keeps 169 pieces of land awake while somebody is at the middle of the End; it has room for 500.
@@FAULTS@@

## 10. and 11. Files and commit

Branch `stage-11`, measured from Update 10 (`71b962e`). The commit is the one that holds this report; its number is in the message that came with it. Every file (A: new, M: changed):

```
@@FILES@@
```
