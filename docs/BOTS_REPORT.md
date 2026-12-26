# Bots that play along, elytra in combat, no zooming on phones

An update on top of Stage 11.

## Bots in your world

**Where:** Create World > *Bots: None / 1 / 2 / 3*, with a name for each. Survival, Creative and Hardcore. Later in the
game menu under *Bots*: add, rename, send away. They are saved with the world.

**Talking:** open the chat and write as you would to a friend. A name first (`Max, get 20 iron`), `everyone`, or no name.

| You want | You write, for example |
| --- | --- |
| Company | `follow me`, `stay here`, `come`, `go to 100 64 20` |
| Things | `bring me 20 wood`, `make a diamond pickaxe`, `get iron armor`, `smelt the iron`, `bring food` |
| Fighting | `guard this place`, `attack that zombie`, `kill the pigs` |
| Work | `dig a tunnel 20 long`, `clear this area`, `light up the place`, `harvest the farm`, `breed the cows`, `put your stuff in the chest` |
| Building | `build a big castle`, `build a small house out of spruce`, `build a bridge`, `undo` |
| Themselves | `gear up`, `sleep`, `stop`, `what are you doing`, `what can you do` |

Several in one line work: `get wood and then build a house`. They speak up too: they ask for what they are missing, call
for help in a fight, warn of danger, and propose what to do.

**How good they are** (measured, not guessed):

- On Hard, with an iron sword and no armor: 1 zombie 6 of 6 won without losing a heart, 3 zombies at once 6 of 6,
  2 skeletons 6 of 6, 2 spiders 6 of 6, a witch 6 of 6. Before the last round of work it was 0 of 6 against 3 zombies.
- A guard at a place beat 11 of 12 monsters that came one after another on Hard, and stayed alive.
- "Gear up" from empty hands, with monsters and wild animals, 12 new worlds, 13 minutes each: 9 without a death, all 9
  with iron in the bag. The three deaths (dug its own floor away over a cave, bison, two zombies in a corner) led to fixes. The
  same three worlds again: two went through, one was killed by two bison at once.
- Three bots built a big castle (3,732 blocks placed) in 6 minutes, and one built a wooden house alone at night on Hard in 3.
  All 16 kinds of building were tried on flat land and on hills.

**They play fair:** same speed, reach, hunger, damage and breaking times as you; nothing out of thin air, except in Creative. In
Survival one that dies comes back and fetches its things; in Hardcore it is gone.

**What they are not:** they are not a chat AI. They know a set of orders in many wordings (and forgive spelling), and say
so when they do not understand. They can still die, most of all from a herd of bison before they have armor. Going to the
Nether works when they follow you; they have no plan of their own for the Nether, the End or the dragon.

## Elytra in combat (servers)

Server settings > *Elytra in Combat: Allowed / Not Allowed*. Not allowed: from the first hit the wings stay shut, and for 30
seconds after the fight is over (15 seconds after the last hit), so 45 seconds after the last hit. A timer shows it.
Leaving and joining again does not open them. Not part of PvP Practice.

## No zooming on phones

The browser zooms into any text box with small letters. All text boxes now have letters big enough, and if a page is zoomed in all the
same, it goes back by itself. Tried on an emulated phone (Chromium); not tried on a real iPhone.

## Mistakes found and fixed on the way

- Three bots at a big castle could freeze the game for good: when nothing near them could be set yet, they looked again without end.
- Bots jumped into a zombie's reach and traded blows; now they stay at arm's length.
- They ran from strong animals and were caught; now they go up a pillar where they can and wait, or shoot from there.
- They drowned while digging under water, and dug away the block they stood on; both are ruled out.
- The new button pushed *Create New World* off a small screen; the options now stand in two columns and Create always stays in sight.
- Crafting table and furnace could not be put down in water or a narrow place; they move to where there is room.

## Tests

- Rules and network: 2,548 of 2,549 passed in the full run. The one that did not (Lifesteal) looked a moment before the
  victim's own message had come; it waits for that now, and the file passes (6 of 6).
- Browser, 93 groups on desktop and phone: 231 passed, 2 failed, 1 skipped. The first failure was the Create World screen above. The
  second was a parrot that wandered about instead of landing on a shoulder within five tries; nothing of parrots was changed in this
  update, they land 60 times of 60 in a clean trial, and the test now allows more tries.
- After those corrections the 11 groups they could touch were run again: 40 of 40 passed. The whole browser run was not repeated.
- Bots alone: 120 tests of rules and speech, and two journeys in a real browser (Creative with two bots; Hardcore with one), each on
  desktop and phone.
