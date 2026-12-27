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
