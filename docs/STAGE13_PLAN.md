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
