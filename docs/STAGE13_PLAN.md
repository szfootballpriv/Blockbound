# Stage 13: MCC minigames, the plan

Written after reading the arena, match, bot, room, hub and dimension code.

## What is used again
- `GameServer` runs every minigame: damage, bows, shields, knockback, blocks, chests, crafting, movement checks.
- Bots are `BotClient`s: a body with the same physics, reach, cooldowns and messages as a person. For fighting they use the PvP `Brain`.
- Online: the same `Room`, accounts, passwords, invitations, parties, bans, chat and roles. A minigame server is a server mode (`mcc`) beside `arena`.
- Nothing of the PvP Bot, Training, arena servers, worlds or survival statistics changes.

## One world, many matches
- One dimension, `blockbound:mcc`. The lobby is at its beginning. Every map has a place of its own 512 blocks to the east of the last, and every match running at the same time a place 512 blocks further south.
- Maps are built by code (`src/mcc/maps`), the same on every computer, and never saved. After a match every changed block, chest and dropped item is put back.
- `MccHub` answers for the rules of the world: for each question (may this block be broken, can this player be hurt, must they stand still) it asks the match the place or the player belongs to. So several matches run side by side and cannot reach each other.

## A match
waiting (players and bots gather) -> count -> play -> end of round -> ... -> results -> back to the lobby.
Everything is decided by the server: who is out, finished, tagged, scored, and where the walls are.

## The seven games, in this order
1 Battle Box, 2 Parkour Tag, 3 Sky Battle, 4 Parkour Warrior, 5 TGTTOS, 6 Survival Games, 7 Hole in the Wall.

## Bots on parkour and islands
`src/mcc/bots/legs.ts` looks for a way over blocks, gaps, ladders and drops, tries a jump out with the real physics before it is made, and then presses the same keys a person would. The tests let bots finish every course, which also shows that every course can be finished.

## Statistics
Per player and game: played, won, lost, eliminations, finishes, best times, and the latest matches. Offline in the browser; online in tables of their own. A match counts once, whatever happens to the connection.

## What the real games do (looked up 27 Dec; rules and feel only)

The pages themselves could not be opened from here; this is what the search results said of
[Battle Box](https://mcchampionship.com/pages/battle-box/), [Parkour Tag](https://mcchampionship.com/pages/parkour-tag),
[Sky Battle](https://mccisland.wiki/Sky_Battle), [Parkour Warrior](https://mcchampionship.fandom.com/wiki/Parkour_Warrior),
[TGTTOS](https://mccisland.wiki/TGTTOS), [Survival Games](https://mcchampionship.fandom.com/wiki/Survival_Games) and
[Hole in the Wall](https://mccisland.wiki/Hole_in_the_Wall). Our maps are drawn from nothing; none is a copy.

| Game | Theirs | What we take |
|---|---|---|
| Battle Box | 9 rounds of one minute, one life, fill the 3x3 or hold most of it at the end, 5 kits that vary by map | the minute, the one life, most-at-the-end, kits |
| Parkour Tag | one hunter of each team hunts the other team's three runners; coins for time survived, a tag is worth less the later it comes; a bonus for the hunter who is done first | exactly this shape: two arenas side by side, a new hunter each round |
| Sky Battle | islands all as far from the middle; stone sword, bow and two arrows, blocks, pickaxe; chests of five tiers (tier 0 at home, one best chest in the middle); TNT, creeper eggs, rods, cobwebs; border closes | the start, the tiers, places of chests fixed and loot not |
| Parkour Warrior | stages of three obstacles, a bonus path at the start of each stage (bronze, silver, gold), three endings of different difficulty, medals | stages, bonus paths, medals, three endings |
| TGTTOS | six rounds on six maps; some with blocks, some bare races; pushing allowed; a fall sends one back; now and then a modifier for a round | a map a round, both sorts, pushing, modifiers |
| Survival Games | grace period without PvP, chests in buildings, a few airdrops under a beam, unlimited levels at enchanting tables, border to the middle, last stand | all of it |
| Hole in the Wall | 24 on one platform, 3.5 to 4 minutes; walls that stop short, turn up on the other side, come back, rush; tricks more and more often; platform shrinks and walls speed up | all of it, with our own patterns |

### The finished games held against the real rules once more (1 Jan, Update 13.2)

Sources: [Battle Box](https://mcchampionship.com/pages/battle-box/) and its [Arena](https://mccisland.wiki/Battle_Box_Arena), [Sky Battle](https://mcchampionship.com/pages/sky-battle/), [Parkour Tag](https://mcchampionship.com/pages/parkour-tag/), [Parkour Warrior](https://mcchampionship.com/pages/parkour-warrior/).

| Game | Was different | Now |
|---|---|---|
| Battle Box | 50 points each for a round, 25 for a draw, five rounds | 160 for the side to share, 60 for each side in a draw, 15 a kill; up to nine rounds, and the first side with five has won, as in the Arena |
| Sky Battle | no points for how long a side lasted | 65, 55, 46, 37, 29, 22, 16, 12 by place, besides 40 a kill, 2 for each one outlived, 50 for the last to share |
| Parkour Tag | nothing found | 2 points every ten seconds, 60 shared for lasting the minute, 6 a tag and one less every ten seconds, 42 for all of them and 7 less every ten seconds, 120 for the first side through |
| Parkour Warrior | nothing found | see below |

The border of Sky Battle was square and closed from the sides only; since Update 13.2 it is round and comes down from above as well, as at MCC. (Survival Games has a square one of its own, as theirs has.)
And everywhere there are fewer players (the small free server), so Parkour Tag and Battle Box are the same two sides all match long instead of a tour against all others.

## Battle Box: bots that play as a side (27 Dec)

The user: the bots only rushed to fill the wool, and rounds were over far too soon. Looked up:
in [Battle Box Arena](https://mccisland.wiki/Battle_Box_Arena) the middle is locked for the first ten seconds; players' own
advice ([one](https://mcchampionship.com/threads/what-is-your-battle-box-strategy.581/), [two](https://mcchampionship.com/threads/any-tips.4298/))
is to poke with bows first, go in together, come round a side, web the middle against a rush, and stay together when fewer.

- The middle lies under glass for ten seconds of every round; then everybody is told that it is open.
- `cover.ts` finds the places of a map with something between them and the other side, and a step out of it to shoot from.
- `boxTeam.ts` is what a side does together: poke from cover, gather, push, hold, stop the others at the wool, fill. One or two fill, and the rest keep watch.
  It only knows what one of its bots sees or hears. A real player who goes forward is followed.
- `boxBrain.ts` is what each one makes of it: goes back when hurt, heals mates, throws webs, comes round the side, by level.

Rounds between bots only, before and after (seconds, mean of all rounds measured):

| Level | Before | After | First wool before | First wool after |
|---|---|---|---|---|
| Easy | not measured | 39 to 43 | not measured | 29 to 34 |
| Normal | 23 | 36 to 49 | 4 | 31 to 39 |
| Hard | 16 | 31 to 36 | 4 | 28 to 31 |
| Expert | not measured | 31 to 35 | not measured | 27 to 29 |

At the end the table counts kills in Battle Box (the rounds are on top already); the other games keep their points.

### The six maps redrawn (Update 12.9, 1 Jan)

The user: "good variety but no depth". Each map is now 41 by 53 blocks between the walls (it was 31 by 41) with at least three floors, and the
middle is somewhere else on each of them. Layouts, textures and names are our own; from the real ones only the idea that every map asks for another way to play.

| Map | The wool | Ways to it |
|---|---|---|
| Crossfire | in a basin, 5 down | broad steps on four sides, passages from below, galleries and a glass bridge 5 up |
| Overgrown | on a temple, 4 up | stairs, tunnels under it, a cliff path 6 up, a gorge 6 down with a cave |
| Sakura | under a gate of two floors on a river island | bridges, the river bed, a tea house with a walk over to the gate, a hill with a grotto |
| Foundry | on a pillar over a pit of fire | grates, pipes from behind, catwalks 6 up |
| Icecap | on a glacier, 6 up | over the ice, a cave right through it, towers and wall walks |
| Sunken | 7 down in a temple under the sea | two rings of steps, a cellar, colonnades and walks 6 up |

Bots find their way over all floors (`deepNav.ts`) and take a fall of up to 5 blocks when that is quicker. Measured between bots: rounds of 40 to 50 seconds on average,
longest server tick 59 to 163 ms. A test walks every map from both rooms: the same places for both sides,
the wool equally far, both potions reachable, no place one cannot leave again.

## Parkour Tag (27 Dec)

As in the [rules](https://mcchampionship.com/pages/parkour-tag/) and on the [wiki](https://mcchampionship.fandom.com/wiki/Parkour_Tag):

- Six maps of our own, each with two arenas that are the same block for block (a test compares them), and nowhere a hunter could not get to or out of.
- A side chooses its hunter before every round: ring the bell, press H, or the button on a phone. Nobody hunts more than their share.
- Runner Vision shows the hunter through walls for 3 seconds, again after 10.
- Points: a runner 2 for every 10 seconds, 60 shared by those who last; a hunter 6 a tag (1 less for every 10 seconds), 42 for all of them (7 less), 120 shared by the side whose hunter is through first.
- Bots run, jump and hide by what they see and hear. How often a jump goes wrong depends on the level.
- Runners do laps over the whole arena from the first second to the last, away from each other and out of the corners (Update 12.8). Before, they hid and waited until somebody came: they stood for 20 seconds at a time and 45 to 62% of the round in corners; now for 1 to 2 seconds, and 0 to 3%.
- If no real player of a side rings within a few seconds, one of its bots does. A real player can still take over, and hunts only if they want to.

### The six maps redrawn, five times the size (Update 12.9, 1 Jan)

The user: "these maps are tiny". Every arena is now 61 by 61 blocks with more than 4,500 places to stand on (a test counts them), on many floors.
Of 660 trips between far places that bots were sent on, 657 arrived. Whoever hunts is a little quicker (Speed I), people and bots alike; without that nobody was caught on maps this big.

Runners used to stop dead before some long jumps: they ran past the place to jump from, went back, and again, for up to 12 seconds. Now they take one or two runs at a jump and then another way.
On all six maps together: 6 times caught like that in 11,400 seconds of running (before the change 31 times in 5,700 seconds on three of them).
They may stand still where it is really safe (the user, 1 Jan): the hunter at least 38 steps away and ways on from there; that is 3 to 4% of the time, for 1 to 3.5 seconds, and they look at the hunter meanwhile.

## Sky Battle (open since Update 13.0, 1 Jan)

From the [event rules](https://mcchampionship.com/pages/sky-battle/), the [wiki](https://mcchampionship.fandom.com/wiki/Sky_Battle) and [MCC Island](https://mccisland.wiki/Sky_Battle):

- Six maps of our own: Blossom, Copperworks, Frostfall, Castaway, Kingdom, Glowcap. Eight home islands in a ring, better chests further in, the best in the middle.
- Everyone starts with a stone sword, bow and two arrows, iron pickaxe, leather leggings and boots, and concrete of their colour that does not run out.
- The chests of the home islands hold the same on every island. 40 for putting somebody out, 2 for each one outlived, 50 for whoever is left.
- Bots search their island, bridge sneaking, look into the void before every step of a fight, and use what they find.

First measurements between bots (one round each): solo on normal 145 to 204 seconds on all six maps, 0 to 2 of 8 fall by themselves; squads on hard 127 to 227; solo on easy 189 to 227.
Before the bridges were mended a solo round was over after 40 seconds, because the bots took a run-up on the last block of a bridge.

### The six maps redrawn (Update 13.0, 1 Jan)

All drawn by `src/mcc/maps/skyA.ts` and `skyB.ts` with the helpers of `skyKit.ts` (hilly hanging islands, walkable caves, flights of steps, streams over the edge, pagoda floors). Every map has eight home islands, a ring of two kinds of islands between, small stepping islands, and a great place in the middle with the best chest. Islands lie between about 72 and 88, so that there is a below and an above everywhere.

| Map | Home | Between | Middle |
| --- | --- | --- | --- |
| Blossom | tea house on a hill, grotto, brook | needles with ledges, shrines of two floors, broken bridges | temple mountain with four stairs and tunnels, pagoda |
| Copperworks | workshop with a yard on the roof | airships with hold and deck, stacked gears, pipes to walk through | clock tower with gallery, engine room below |
| Frostfall | ridge, igloo, ice cave | arches of ice, woods with a tunnel | palace behind a crevasse, frozen hall below |
| Castaway | hut on stilts over a lagoon, smugglers' cave | lighthouses, wrecked ships | volcano with two winding ways, the best chest in the crater |
| Kingdom | farmhouse with cellar and loft, watchtower | windmills, a broken aqueduct | castle with moat, wall walks, towers, keep, dungeon |
| Glowcap | house in a mushroom, a great one to climb, glowing cave | shelves of three hats, warped hills | the oldest mushroom: three hats, and a hall between its roots |

`tests/unit/mccSky.test.ts` walks every map: the eight home islands alike, every chest to be got at from where one starts or arrives, and a way back from each (no pit to be caught in).

Bots, measured with `tools/skyplay.tool.ts` (18 rounds, all six maps, normal): rounds of 155 to 228 seconds, 110 of 125 put out by somebody (not by a fall of their own or the border). Found on the way, and true for all three games: a rounding error that made the search for ways drop some that are there; time at a chest or in a fight counted as being stuck, which shut the next step for 15 seconds; letting go of a ladder to reach for a chest; bridging to ledges one only gets to from above.

## Parkour Warrior (Update 13.1, 1 Jan)

From the [event rules](https://mcchampionship.com/pages/parkour-warrior/), the [wiki](https://mcchampionship.fandom.com/wiki/Parkour_Warrior), [wiki.gg](https://mcchampionship.wiki.gg/wiki/Parkour_Warrior) and the Dojo of [MCC Island](https://mccisland.wiki/Parkour_Warrior_Dojo):

- Ten minutes for a course of five stages with three obstacles each, harder from stage to stage. Every obstacle done is a checkpoint and 5 points.
- At the start of every stage a side way goes off to the left: three harder obstacles for a bronze, silver and gold medal (8, 14, 24 points). A scroll takes one back.
- At the end three ways to the finish: easy 20, medium 45, hard 90 points, and up to 40 more for being there before others.
- A fall leads back to the last checkpoint; a feather does the same by hand. In the last 30 seconds (overtime) a fall is the end of the run.
- Runners walk through each other. Whoever is through looks on. When only bots are left, one more minute.
- On the screen: the clock, all fifteen obstacles, the medals, one's own best time on this map, the falls. "New best time!" when it is one. Best times for every map, online for everybody.
- Alone (8), in pairs (4 x 2) or in fours (2 x 4), one to three rounds, each on another map.

Four courses of our own (`src/mcc/maps/wayCourses.ts`), each once round a square of 112 by 112 blocks and upwards, with side ways outside of it and a landscape inside:

| Map | What one climbs through |
| --- | --- |
| The Ascent | out of the woods, past a waterfall, up cliffs, into snow and ice, round a mountain |
| The Depths | a cave with lava, mine, moss, crystals and old ruins, lit by shafts of light |
| The Playroom | as small as a toy: blocks, pencils, books, dominoes, a bear, a rocket, up to a shelf |
| The Funfair | merry-go-round, roller coaster, cups, stalls and a great wheel at nightfall |

There are 31 kinds of obstacles for all courses (`wayPieces.ts`): jumps, beams, ladders, ledges, windows, rails, blocks that come and go in turns, slime, honey, bubble columns; 15 more that belong to one course only; and three ways to the finish.

The user (1 Jan): "There should be about 7 checkpoints atleast per map". Every map has 15 on the main way, and 15 more on its side ways.

**Can it all be done?** `tests/unit/mccWarrior.test.ts` walks every obstacle of every course with what a body can jump. Slime, honey and water are tried by a search over the keys with the real physics (`tools/waybody.tool.ts`: 3.6, 3.4 and 15.2 seconds).
Bots run the same courses with the same keys and physics as a person, no help: between bots on normal all eight are through after about 170 seconds, on hard after about 135 (The Ascent, Update 13.2). Where an obstacle takes slime, honey or a dive they turn back, as they have not learnt it.

Found by playing it in the browser: the feather did nothing in a real player's hand, because the page never told the server about it (fixed, and part of the browser test).

The user (1 Jan): the bots go on the side ways "too much", "always". It was so: on hard each took three of the five. Now most runs are the main way only: one bot in three on normal takes one side way, two in three on hard, an expert one or two, and never one where another bot already is (Update 13.2).

Tests: 11 unit tests, one over the net with a slow line (140 ms each way: a fall counts once, nobody gets on by claiming to be further, a cut line keeps the run), browser tests on a computer and a phone, and two browsers online where one leaves and comes back.

## To Get to the Other Side (Update 13.2, 1 Jan)

The user (1 Jan): "Make sure the rules and stuff and how it's played is exactly like mcc". So the rules were looked up again first, in the [event rules](https://mcchampionship.com/pages/tgttosawaf/), the [wiki](https://mcchampionship.fandom.com/wiki/TGTTOSAWAF), the [Island wiki](https://mccisland.wiki/To_Get_To_The_Other_Side) and [its page](https://mcchampionship.com/pages/mcci-tgttos/), and made the same:

| | MCC | Here |
| --- | --- | --- |
| Goal | reach the other side and punch a chicken | the same |
| Rounds | six on six different maps (three on the Island), 90 seconds each | six (or three, or one), each on another map, 90 seconds |
| Points | 40 for the first, one less for each after; top ten bonus 80, 75, 70, 65, 60, 55, 50, 45, 40, 35 | the same: 120, 114, 108 ... |
| Teams | the first four whole teams share 100, 75, 50, 25 | the same |
| Falling | back to the start | the same |
| Others | may be punched off; whoever is punched more is pushed less ("karma") | the same: 12 % less for each blow of the last 15 seconds, down to 40 % |
| Blocks | wool and shears on building maps | the same, and the wool never runs out |
| Modifiers | now and then, no two the same: Double Time (45 s), One Life, Red Light Green Light (120 s), Slapstick (Knockback 3), Crumbling Blocks, Early Birds, Crack Shot (Punch 3, two arrows), TNT Time | the same eight, on maps that suit them; half of the rounds have one |
| Players | 40 in the event, 24 on the Island | 8 (bots take the free places): that is what the small free server can carry |

Our own guesses, as nobody has written them down: how long the lights last (green 3 to 6 s, yellow 1.2 s, red 2 to 3.2 s), how soon a block crumbles (3.5 s), how often a chicken comes early (every 4.5 s, for 20 s).

Eight maps of our own (`src/mcc/maps/raceA.ts`, `raceB.ts`), each about 120 blocks long with three or four ways across, in a landscape of 156 by 156 blocks:

| Map | What is in the way |
| --- | --- |
| Red Gorge | rope bridges on the left, needles of rock in the middle, a mine on the right |
| Treetops | giant trees with houses; the bridges have fallen down, so bring wool |
| Cold Run | three chutes of ice down a mountain, then floes; everybody has snowballs |
| The Siege | trenches, a moat, a gate, a breach and a siege tower, a castle, arrows from the walls |
| The Broken Span | a broken road over a gorge: build over the gaps, or go below or beside it |
| Rainbow Run | above the clouds: a road that comes and goes, and pads that throw you on |
| The Well | straight down, eight floors, each of another kind, and a cave at the bottom |
| Seven Walls | wool to cut, walls to climb, build over, and doors that open and shut |

On the screen: one's own time, one's place right now, a line from the start to the chicken with everybody on it, the modifier, and a traffic light with its own sounds.

**Can it all be done?** `tests/unit/mccRace.test.ts` walks every way across every map with what a body can jump and build, and lets seven bots race on each (at least five must be through in 90 seconds).
Bots on the same keys as a person, two races on each map at hard, no modifier: 108 of 112 through, the fastest 19 to 54 seconds depending on the map. At easy many do not make it over the Seven Walls; that is meant.
What one tick costs the server at worst went from 380 ms to about 30 ms: bots look a map over while everybody waits for the start, and never look for more than one long way in one tick.

Found by the browser test on a phone: with more than one map in a match the next one sometimes never began. A block that had been broken far away on the last map was still to be put right when that land was no longer loaded, and the match waited for it for ever. It could happen in Parkour Warrior with several rounds as well (live since 13.1). Now everything is put right before the land is let go of (`tests/unit/mccRace.test.ts`).
Tests: 32 unit tests, one over the net with a slow line, browser tests on a computer and a phone, and a computer and a phone in one race online.

## Survival Games (Update 13.3, 1 Jan)

From the [event rules](https://mcchampionship.com/pages/survival-games/), the [wiki](https://mcchampionship.fandom.com/wiki/Survival_Games) and what is written of [MCC 16](https://mcchampionship.wiki.gg/wiki/MC_Championship_16), [18](https://mcchampionship.wiki.gg/wiki/MC_Championship_18) and [25](https://mcchampionship.fandom.com/wiki/MC_Championship_25):

| | Theirs | Ours |
|---|---|---|
| Form | one round, ten teams of four, the last team wins | one round, eight teams of four (also of two or alone): "up to 32 bots" was the user's word |
| Beginning | nobody can be hurt for 25 seconds | the same |
| Length | 11 minutes, then it is decided | the same |
| Points | 65 a kill, 3 for each one outlived, 180 a crate for the team, and 650 down to 330 by place, shared by the team | the same, for eight places |
| Airdrops | one every 90 seconds, five in all, a white beam, green once it has landed, red when it is open; 8 seconds to break | the same |
| Tables | levels never run out | the same, two tables a map with lapis and books about |
| Border | square, to the middle | the same |
| Last stand | half a heart less every 3 seconds, down to one | the same |
| Loot | no iron chestplates and no iron axes any more | the same |

Five maps of our own, 160 by 160 blocks: Crossroads, Harvest, Downtown, Frostpeak and Bonefield (`landA.ts` to `landD.ts`); each has eighty chests and more, and every side has as good as the same number close by (checked).

**32 bots on a small host.** With a tenth of a processor, 32 bots that all think every tick left 10 to 13 steps a second of the 20. Now the hub watches the clock: when it falls behind, bots far from every person take longer steps (up to five ticks out of six left out) until it keeps up again. Measured the same way: 16.5 in the first 18 seconds, then 19 to 20.

## Talking to one's side (Update 13.3, 1 Jan)

The user: "Make it so u can talk to your teammate even bots", "Also they can order too sometimes", "But not all teammates talking at once".

- T, the speech bubble on a phone, or Right on a controller. In a match with sides what one writes goes to one's own side, and nobody else ever gets it; online it passes the same filter, mutes and limits as all chat.
- `src/mcc/bots/teamTalk.ts` makes orders and questions of what is written (names, colours, short forms, typing errors); nothing is sent anywhere for it. `sideTalk.ts` answers, sets what each bot has been told (`MccMatch.standing`), and asks for things itself; the brains do it: follow, help, attack (somebody), get back, stay, middle, left, right, fill the wool, take a kit, hunt or not, split up, chests, crate, enchant, give, heal, wait in a race.
- Bots know nothing more than before: where the others are is told only by a bot that sees them.
- One of them speaks for all, with at least a second and a half between any two lines; every 16 to 30 seconds at most one of them asks for something, and yes or no is an answer. "Be quiet" stops that.
- Buttons for the usual orders over the line, with Yes and No first when something has been asked.
- The same with the mates in Bot PvP (`src/pvp/mateTalk.ts`).

## Hole in the Wall (Update 13.4, 1 Jan)

From the [event rules](https://mcchampionship.com/pages/hole-in-the-wall/), the [rules on the island](https://mcchampionship.com/pages/mcci-hitw/), the [wiki](https://mcchampionship.wiki.gg/wiki/Hole_in_the_Wall), the [other wiki](https://mcchampionship.fandom.com/wiki/Hole_in_the_Wall) and the [island's](https://mccisland.wiki/Hole_in_the_Wall):

| | Theirs | Ours |
|---|---|---|
| Form | three rounds of three minutes, all on one platform, teams of four | the same, eight teams (also of two or alone), up to 32 |
| The end of a round | one team is left, or time is up | the same |
| Points | 2 for each wall one is still there after, 2 each time somebody else falls, 100, 70 and 30 by place, shared by those who tie | the same |
| Faster | walls speed up and the platform shrinks, by time or by how many have fallen, whichever is further | the same, five speeds (at 30, 65, 100 and 140 seconds) |
| Sorts of walls | three from the start (Standard, Sike and one by chance), a fourth and a fifth later | the same |
| Standard, Sike | straight across; stops just before the platform | the same |
| Ender, Returning, Rush, Sprint, Waltz, Frozen, Morph, Sideswipe, Sandwich | turns up on the other side; comes back; races up; now slow, now fast; in steps; stops on its way; changes its holes; swings round a corner; two at once from both sides | the same nine, one rule each. Names of theirs that nobody describes (Trick, Warp, Ghost, Dance and others) are left out rather than made up |
| Holes that begin a block up | not said anywhere | ours: one has to jump, seldom at first |
| Falling | into slime, out for the round, then one looks on | the same |

Six maps of our own (`holeA.ts`, `holeB.ts`): Arcade, Magma Heart, Coral Lagoon, Moon Temple, Sugar Rush and Orbit; each with colours of walls of its own, and a platform that goes in its own order.

- **The server decides.** A wall is its whole way, fixed the moment it sets out (`src/world/gliding.ts`); everybody works out the same place for the same tick from it, so nothing of it has to be sent again. Each wave is thought out while the last is on its way: several ideas, and the fairest that is hard enough for the speed is sent. Fair is measured: from how many of a hundred places on the floor can one still get through, at a walk. Two walls never come at each other from across unless that is what they are for.
- **From afar** the walls stand where they were in the moment one sees everybody else in. Each says with every step which moment that was; the server works out the same push from there (`moveGuard.ts`). Whoever says walls went through them is not believed, and whoever's game stands still is taken along by the server itself.
- **Bots** see where walls are and how they have moved for the last half second, no more: what a wall is going to do they do not know. They take time to notice, misjudge holes, are late in a jump, by level. A round of 32 lasts between 110 and 180 seconds with them.
- Measured with 32: 1 to 2 ms of a tick.

