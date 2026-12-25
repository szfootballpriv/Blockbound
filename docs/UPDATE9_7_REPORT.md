# Update 9.7: online, as good as the distance allows

The server stays where it is (Render, free plan, United States). What a player far away does takes about a quarter of a second or more to get there and back, and nothing in a program can shorten that. What a program can do is not to wait for it. Until now most things did.

## What is different

**What you do yourself shows at once.** Your page now carries out what you do by the same rules as the server, shows it, and puts it right if the server says otherwise. The server still decides everything; it only no longer keeps you waiting. That covers:
- the inventory, chests, furnaces, crafting tables, the recipe book, armour;
- dropping, picking up, swapping hands, eating;
- snowballs, eggs, pearls, potions, bows, crossbows, fishing rods;
- buckets, hoes, axes on logs, bone meal, flint and steel, doors, boats;
- getting on and off mounts.

**What is in a chest** is fetched while you look at it, so it is there when you open it.

**Arrows and throws count where you saw them strike.** On your screen others are a moment behind, so shots that hit there used to miss on the server.

**Friends are shown sooner and move evenly.** Each step of theirs is passed on the moment it reaches the server and shown by their own clock. Before, the server looked at everyone on its own ticks and told of it on every second one.

Also put right: a worn carved pumpkin or skull was lost on rejoining; a chest somebody else had open too stayed open or shut wrongly.

## Measured: what one does

A real page in a real browser, a line of 400 ms there and back with some unevenness, from the key or button to the first picture that shows it. 48 of these 53 things used to wait for the whole trip.

| | Update 9.6 | Update 9.7 |
|---|---|---|
| Inventory opens | 43 ms | 37 ms |
| Its crafting grid is there | 471 ms | 37 ms |
| Pick a stack up | 421 ms | 3 ms |
| Put it down | 436 ms | 3 ms |
| Take half | 428 ms | 3 ms |
| Put the half down | 437 ms | 3 ms |
| Shift-click a stack | 460 ms | 8 ms |
| Number key over a stack | 430 ms | 3 ms |
| A log into the grid | 591 ms | 90 ms |
| Planks are offered | 591 ms | 90 ms |
| The other logs back | 804 ms | 186 ms |
| Take the planks | 441 ms | 4 ms |
| Put them away | 417 ms | 3 ms |
| A recipe from the book | 418 ms | 7 ms |
| Shift-click the result | 439 ms | 6 ms |
| Inventory closes | 2 ms | 6 ms |
| Chest opens | 436 ms | 7 ms |
| What is in it | 436 ms | 7 ms |
| Take something out | 414 ms | 3 ms |
| Put something in | 432 ms | 3 ms |
| The same chest again | 442 ms | 7 ms |
| Crafting table opens | 431 ms | 4 ms |
| Furnace opens | 432 ms | 9 ms |
| Ore into the furnace | 417 ms | 3 ms |
| Coal into the furnace | 428 ms | 3 ms |
| Drop one: gone from the hand | 436 ms | 5 ms |
| Drop one: it falls | 436 ms | 5 ms |
| Swap hands | 438 ms | 6 ms |
| Put on armour | 421 ms | 9 ms |
| Bread eaten | 400 ms | 0 ms |
| Snowball: gone from the hand | 452 ms | 8 ms |
| Snowball: it flies | 492 ms | 8 ms |
| Bow: the arrow flies | 473 ms | 24 ms |
| Bow: one arrow less | 459 ms | 24 ms |
| Crossbow: the arrow flies | 440 ms | 8 ms |
| Pearl: gone from the hand | 441 ms | 9 ms |
| Pearl: it flies | 457 ms | 9 ms |
| Pour water | 431 ms | 6 ms |
| An empty bucket in hand | 431 ms | 6 ms |
| Take the water up | 437 ms | 2 ms |
| Hoe the ground | 426 ms | 7 ms |
| Plant a seed | 12 ms | 10 ms |
| Bone meal: one less | 439 ms | 9 ms |
| Bone meal: the wheat grows | 439 ms | 440 ms |
| Strip a log | 441 ms | 7 ms |
| Light a fire | 423 ms | 12 ms |
| Place a block | 6 ms | 7 ms |
| Place a door | 423 ms | 6 ms |
| Open the door | 4 ms | 8 ms |
| What falls out of a dug block | 451 ms | 0 ms |
| It is picked up | 885 ms | 649 ms |
| Put a boat down | 518 ms | 48 ms |
| Mount a horse | 444 ms | 3 ms |

- "What is in it" is for a chest one has looked at for about two thirds of a second. Opened at first sight, what is in it still comes after the way there and back.
- What was dug up can be picked up only after half a second, everywhere in the game. The rest of that number is walking and falling.
- "Three clicks" are counted from the first one; the clicking itself takes that long.
- Bone meal throws dice, and those are the server's: that wheat still waits.

## Measured: friends

Two players flying curves on the real server program, 20 seconds each, a line of 250 ms there and back for each of them. Half of each one's line, 250 ms in all, is what the way from one to the other takes at least.

| | Update 9.6 | Update 9.7 |
|---|---|---|
| Good server, line uneven by 15 ms: seen this late | 470 ms | 310 ms |
| steps more than 40% too long or too short | 8 to 9% | 0% |
| Good server, line uneven by 60 ms: seen this late | 515 to 525 ms | 365 to 370 ms |
| steps more than 40% too long or too short | 21 to 25% | 0.3% |
| Server held to 15% of a processor core: seen this late | 560 to 580 ms | 370 ms |
| steps more than 40% too long or too short | 14 to 20% | 1 to 5% |

## Measured: arrows

30 arrows at someone running to and fro, 300 ms there and back. Before, 5 struck on the shooter's screen and 5 others on the server, none the same. Now 30 strike on the screen, and the same 30 on the server.

## Measured: being put back

- Bison, elephants, bears and gorillas threw a player 76 times in two runs, over a 250 ms line, one on a server held to a fifth of a core, one on a server that stood still for 0.7 s every 5 s: put back 0 times. The version before was put back 0 times in 21 throws too, so this had been mended by the earlier updates.
- Three sword fights of 35 s on such servers: put back 0 times. In one of them it was also counted how often the other was shown in the floor: 0 of 1,398 pictures.

## What is left

- Your friend still sees you, and you them, at least as late as the line is long.
- A mob's blow, and an ordinary mob's moves, still come from the server; mobs are shown about as late as before.
- Everything here was measured on one machine with an artificial line, not between two countries.
- Everyone has to reload the page when this goes live; old pages are asked to by themselves.

## Tests

Complete runs, of this version:
- rules and network tests: 2,150 of 2,150 passed;
- browser tests, desktop and imitated phone, the parts about playing online among them: 80 of 80 parts, 207 tests, all passed. They ran in two goes: 68 parts first, then 12 more (19 tests, most of them for phones) that my list had left out. The first copy of this report, sent before that, wrongly called the 68 complete;
- the timing table above comes from a separate run after that. In one timing run "Put on armour" gave no number: the test pressed two keys 2 ms apart, which the game takes in Java's order (slot first, then swap). The test now leaves a tenth of a second between them; the game was not changed.

Not tried: a real phone, a real graphics card, the real line to the United States.
