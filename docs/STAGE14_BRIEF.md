# Stage 14: the user's words (2 January)

Order: first all of Java that is still missing, then this. Verbatim:

---

Do all the e features and blocks then do stage 14  , this next part is an addition ADDITION — SOLO AI TOURNAMENT

Allow a player to create and participate in a complete tournament against AI bots, without needing any other human players.

Requirements

* The human player is the tournament participant.
* AI bots fill the remaining team or player positions.
* Support both Overall and Elimination tournaments.
* Allow the player to choose the number of bots, within the tournament’s supported player limits.
* Allow selection of bot difficulty: Easy, Normal, Hard and Expert.
* Bots compete in all seven MCC games.
* Bots earn points, win games, get eliminated and advance using the exact same tournament rules as human players.
* In Overall tournaments, bots contribute to their team’s cumulative score.
* In Elimination tournaments, bots can eliminate the player and advance to the final.
* The player can spectate other matches when eliminated.
* Show full standings, individual scores, team scores and awards.
* Bots must use their actual game AI and must not receive unfair health, speed or damage advantages.

Presentation

Make solo tournaments feel like genuine MCC events:

* Introduce the player and every bot.
* Show team assignments.
* Display kill and elimination notifications.
* Animate score updates.
* Show standings between games.
* Include the full final podium ceremony.

Important

This is a separate Play Against Bots tournament option.

Do not require online multiplayer or other human players to start it. The entire tournament must be playable alone against AI bots.

document:
BLOCKBOUND — STAGE 14: MCC TOURNAMENTS & COMPETITIVE FEATURES

Main objective

Build a complete, polished MCC-inspired tournament system on top of the existing Stage 13 minigames.

There must be exactly TWO tournament types:

1. Overall Tournament
2. Elimination Tournament

This stage must integrate with all seven existing MCC minigames without breaking or weakening anything from Stages 1–13.

Do not rebuild the minigames unnecessarily. Audit the existing systems first and extend them properly.

⸻

1. TOURNAMENT LOBBY

Create a dedicated MCC tournament lobby.

Requirements:

* Players can create or join tournaments.
* Support 6–16 human players.
* Allow parties to join together.
* Show all registered players and their teams.
* Show player readiness.
* Include countdowns and tournament announcements.
* Allow spectators.
* Show tournament rules before starting.
* Prevent matches from starting with invalid team arrangements.
* Bots can fill empty places when enabled.
* Clearly identify bots with [BOT].
* Allow the host to choose whether bots are permitted.

The lobby should feel like a polished competitive event rather than an ordinary minigame menu.

2. TEAM IDENTITIES

Use these eight established MCC-inspired team identities:

Team	Colour
Red Rabbits	Red
Blue Bats	Blue
Yellow Yaks	Yellow
Lime Llamas	Lime
Cyan Coyotes	Cyan
Aqua Axolotls	Aqua
Purple Pandas	Purple
Pink Parrots	Pink

Requirements:

* Randomly select distinct team identities for each tournament.
* Never assign the same identity to two teams in one tournament.
* Keep team identities consistent throughout the entire event.
* Show team colours, names and identities throughout the lobby, games, scoreboards, announcements and results.
* Make sure teams are balanced.
* Do not randomly change a player’s team between games.

3. OVERALL TOURNAMENT

This is the full seven-game MCC-style tournament.

Players compete in all seven games, earning individual and team points.

Use the exact Stage 13 game order:

1. Battle Box
2. Parkour Tag
3. Sky Battle
4. Parkour Warrior
5. To Get to the Other Side (TGTTOS)
6. Survival Games
7. Hole in the Wall

Team formation

* Support 6–16 players.
* Divide players into balanced teams.
* Keep the same teams throughout all seven games.
* Six players must form two teams of three.
* Team totals must combine the individual points earned by every team member.

Scoring

Implement the following scoring rules exactly.

Battle Box

* +5 points per kill.
* +15 points for winning the round.

Parkour Tag

* +15 points for a hunter-side round win.
* +5 points per elimination.
* +10 points for a runner-side round win.
* Use the best round result rather than incorrectly combining duplicate round awards.

Sky Battle

* +5 points per kill.
* +15 points for winning.

Parkour Warrior

* +1 point per completed level.
* Approximately 15 levels in the existing course.
* +15 points for winning.

TGTTOS

* 1st: +15 points.
* 2nd: +10 points.
* 3rd: +8 points.
* 4th–6th: +5 points.
* Below 6th: +3 points.
* Last place: +1 point if they finish.
* No placement points for failing to finish.

Survival Games

* +5 points per kill.
* +15 points for winning.

Hole in the Wall

* +15 points for winning.

Overall tournament results

Track:

* Every player’s individual points.
* Every team’s total points.
* Game-by-game points.
* Individual eliminations and achievements.
* Individual highest scorer.
* Winning team.
* Final team placements.

After the seventh game, calculate everything accurately and announce the final winner.

Do not allow duplicate scoring, repeated result submissions or score manipulation.

4. ELIMINATION TOURNAMENT

Create a separate tournament format.

This must not be confused with the Overall Tournament.

Requirements:

* Players compete in elimination rounds.
* Losing players or teams are eliminated according to the selected tournament format.
* Winners advance until the final.
* Display the tournament bracket clearly.
* Show who has advanced and who has been eliminated.
* Include semifinals and a final where the player count allows.
* Support 6–16 players.
* Handle uneven player counts fairly.
* Avoid giving players unfair advantages because of their bracket position.
* Use best-of-three matches where appropriate.
* Allow spectators to follow the bracket and watch ongoing matches.
* Announce every elimination and advancement.

The elimination tournament must have its own rules, progression, results and winner.

5. MCC PRESENTATION & ANIMATIONS

This is extremely important.

Make the tournament feel like a real competitive Minecraft championship.

Implement:

* Animated tournament introductions.
* Team introductions with their colours and identities.
* Player introductions.
* Animated countdowns.
* Game announcements.
* Live team scoreboards.
* Individual player scoreboards.
* Centre-screen kill and elimination notifications.
* Animated point pop-ups.
* Team victory announcements.
* Tournament standings updates between games.
* Final standings reveal.
* Winner announcement.
* A polished final podium ceremony.

Use original artwork, animations and visual assets.

Reuse and improve the Stage 13 presentation system instead of creating inconsistent UI systems.

Final podium

Create a memorable podium ceremony:

* Third place on the third-place podium.
* Second place on the second-place podium.
* First place on the highest podium.
* Display team identity and total points.
* Display the winning team’s players.
* Include the highest individual scorer announcement.
* Use appropriate animations, particles and sounds.

6. LIVE SCOREBOARD

Create a dedicated competitive scoreboard.

During the tournament, players should be able to see:

* Current game.
* Current round.
* Their team’s position.
* Every team’s current points.
* Individual player points.
* How many games remain.
* Recent important events.

Between games, show a full standings screen.

Make score changes animated and easy to understand.

7. PLAYER AWARDS

Add awards such as:

* Individual highest scorer.
* Most eliminations.
* Best Parkour Warrior performance.
* Best TGTTOS performance.
* Most valuable player.
* Winning team.

Awards must be calculated from actual match statistics, not randomly assigned.

8. SPECTATOR SYSTEM

Improve the existing spectator experience.

Spectators should be able to:

* Watch ongoing games.
* Switch between players.
* View team scores.
* View individual statistics.
* See tournament announcements.
* Follow eliminations and advancements.
* Watch the final podium ceremony.

Spectators must never be able to interfere with gameplay.

9. MULTIPLAYER & SERVER AUTHORITY

All tournament logic must be server-authoritative.

The server must control:

* Tournament creation.
* Team assignment.
* Game selection and order.
* Player eligibility.
* Scoring.
* Eliminations.
* Advancement.
* Match completion.
* Final standings.
* Awards.

Requirements:

* Prevent duplicated points.
* Prevent players from joining an ongoing tournament improperly.
* Prevent players from changing teams to gain advantages.
* Handle disconnects and reconnections.
* Preserve tournament state when possible during temporary disconnections.
* Handle server crashes and restarts safely.
* Prevent minigame inventories and items from entering survival worlds.
* Keep separate tournaments isolated.
* Ensure bots follow exactly the same tournament scoring rules as humans.

10. USER EXPERIENCE & CONTROLS

Support:

* Keyboard and mouse.
* Mobile touch in landscape.
* Controller.

Test tournament menus, team selection, scoreboards, spectating, game transitions and podium screens across all control layouts.

Do not claim physical-device testing unless it actually happens.

11. STATISTICS & HISTORY

Save tournament history to player accounts.

Track:

* Tournaments played.
* Overall tournament wins.
* Elimination tournament wins.
* Team placements.
* Individual points.
* Highest individual score.
* Awards earned.
* Games played.
* Tournament history.

Ensure statistics persist across logout, server restart and reconnecting.

12. TESTING & QUALITY CONTROL

Test both tournament formats thoroughly.

Test:

* Every player count from 6–16.
* Balanced and uneven team arrangements.
* All seven games in the correct order.
* Every scoring rule.
* Team totals and individual totals.
* Tie handling.
* Elimination brackets.
* Advancement and final rounds.
* Bots and human players together.
* Multiple simultaneous tournaments.
* Disconnections and reconnections.
* Server restarts.
* Scoreboard synchronisation.
* Spectator restrictions.
* Podium and award calculations.
* Desktop, mobile emulation and controller emulation.
* Regression tests for every earlier stage.

Do not weaken existing tests to make them pass.

Fix actual game bugs rather than hiding them with test changes.

13. FINAL REPORT

When finished, provide:

1. Exact features implemented.
2. Both tournament formats and their rules.
3. Exact scoring implementation.
4. Team assignment and balancing details.
5. All visual and animation additions.
6. Multiplayer testing results.
7. Unit, network and browser test totals.
8. Exact failures and how they were resolved.
9. Performance and memory measurements.
10. Hardware and testing limitations.
11. Any remaining incomplete features.
12. Exact branch and commit hash.
13. Confirmation that Stages 1–13 remain functional.

Be honest about what was actually tested. Do not claim real-device or real-internet testing if only emulation was used.

⸻

FINAL REQUIREMENT

Stage 14 must deliver two complete tournament experiences:

* Overall Tournament: seven games, cumulative individual and team scoring, final standings and championship podium.
* Elimination Tournament: competitive elimination rounds, bracket progression and a final winner.

Both must feel like polished MCC-inspired competitive events.

Do not begin Stage 15 until Stage 14 is fully implemented, tested and reported.

Stage 15 is Multiplayer Minigames.

---

# Second message, the same day (verbatim)

BLOCKBOUND — STAGE 14: TOURNAMENT FLOW ADDITION
Build a complete MCC-style tournament experience. The tournament must have a clear beginning, middle and ending. Do not just connect seven minigames to a scoreboard.
1. Tournament lobby
Support 6–16 participants.
Allow human players, AI bots or both.
Include solo mode: one human competing against AI bots, with no other humans needed.
Select tournament type, participant count and bot difficulty.
Assign balanced teams and distinct MCC team identities.
Show teams, participants and readiness.
Start with an animated countdown.
2. Opening ceremony
Introduce the tournament.
Reveal every team's name, colour and members.
Explain the tournament format.
Show the seven-game sequence.
Announce the first game.
3. Overall Tournament — exact sequence
The games must happen in this order:
Battle Box
Parkour Tag
Sky Battle
Parkour Warrior
TGTTOS
Survival Games
Hole in the Wall
For EACH game:
Announce the game.
Show its map and rules.
Give participants preparation time.
Start the game.
Run all rounds.
Determine winners and placements.
Calculate points using the existing Stage 14 scoring rules.
Display results.
Update the overall leaderboard.
Return everyone to the tournament lobby.
Then proceed to the next game.
4. Between games
Show:
Points earned by each participant.
Team points.
Updated team rankings.
Updated individual rankings.
Eliminations and achievements.
Highlights of outstanding performances.
5. Overall Tournament finale
After all seven games:
Calculate final team scores.
Announce the winning team.
Show final individual and team rankings.
Announce MVP and additional awards.
Run an animated podium ceremony.
Save tournament results.
6. Elimination Tournament
Build a separate complete progression:
Tournament lobby.
Participant introductions.
Fair bracket generation.
First-round match announcements.
Matches begin.
Losing participants are eliminated.
Bracket updates.
Subsequent rounds.
Semifinals.
Final.
Champion announcement.
Final podium ceremony.
Handle uneven participant counts fairly.
7. Solo tournament against AI bots
This is essential.
One human must be able to play a complete tournament against AI bots.
No other human players required.
Bots fill all remaining positions.
Bots compete in every game.
Bots earn points using the same scoring rules.
Bots can win the tournament.
Bots can eliminate the human in Elimination mode.
The human can also defeat every bot and become champion.
Support Easy, Normal, Hard and Expert.
No unfair bot stat boosts.
The entire experience must work offline against bots, including the lobby, introductions, games, standings and final ceremony.
8. MCC presentation
Include:
Animated team introductions.
Team-coloured interfaces.
Centre-screen elimination notifications.
Point pop-ups.
Game announcements.
Animated leaderboard transitions.
Tournament progress indicator.
Winner announcements.
Podium animations and awards.
Appropriate sound and visual effects.
9. Reliability
Preserve scores between games.
Prevent duplicate scoring.
Keep team assignments consistent.
Handle reconnects and disconnects.
Handle server restarts fairly.
Keep tournament inventories separate from survival inventories.
Save tournament history.
10. Testing
Test complete tournaments from beginning to end:
Both tournament types.
6–16 participants.
Solo human-versus-bots tournaments.
Mixed human-and-bot tournaments.
Correct game order.
Scoring after every game.
Team balancing.
Bracket progression.
Ties and uneven participant counts.
Final rankings and podium.
Saving and reconnecting.
Provide genuine test evidence and identify anything incomplete.
FINAL OBJECTIVE: The player enters a tournament lobby, receives a team, competes through the games in sequence, watches the standings update after every game, and eventually reaches a proper championship ceremony.
Do not begin Stage 15 until Stage 14 is fully implemented and tested.
