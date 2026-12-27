# Stage 13 brief (as given by the user, 27 Dec)

BLOCKBOUND — STAGE 13: MCC MINIGAMES

Main Objective

Build seven complete, playable MCC-inspired minigames inside BLOCKBOUND.

This is a major multiplayer gameplay stage. These must feel like proper competitive minigames, not simple prototypes or small demonstrations.

All seven games must work with real players, bots where specified, shared multiplayer servers, desktop controls and mobile touch controls.

The exact game order is:

1. Battle Box
2. Parkour Tag
3. Sky Battle
4. Parkour Warrior
5. TGTTOS (To Get To The Other Side)
6. Survival Games
7. Hole in the Wall

Do not replace, remove, rename or reorder these games.

⸻

1. Audit Before Development

Before implementing anything:

* Inspect the entire existing BLOCKBOUND project.
* Review the current multiplayer/server architecture, combat, movement, inventory, world generation, blocks, mobs, bots, maps, UI and existing PvP systems.
* Review the Stage 13 roadmap and all previous stage reports.
* Reuse existing systems wherever possible.
* Identify any existing features that can support these minigames.
* Ensure the new games do not break survival, creative, PvP, the Nether, the End, redstone, commands or previous multiplayer functionality.

Do not rebuild working systems unnecessarily.

Create a clear implementation plan before development.

2. Shared MCC Lobby

Create a dedicated MCC-style minigame lobby.

Include:

* A central lobby with attractive architecture and clear game-selection areas.
* Seven game-selection options.
* Player list and player count.
* Party support using the existing multiplayer system.
* Game-specific instructions and rules.
* Waiting areas and countdowns.
* Spectator support.
* Match results and scoreboards.
* Return-to-lobby functionality.
* Proper loading and match transitions.

Players must be able to join games with friends.

The lobby must display real player counts and actual match states, not fake numbers.

3. Battle Box

4v4 team-based PvP.

Implement:

* Two teams of four.
* A compact, symmetrical arena.
* A central wool objective.
* Each team receives its own wool and combat kit.
* Players must fight and place wool in the central objective.
* A team wins by completing the wool objective or by winning according to the match rules when time expires.
* A proper countdown.
* Match timer.
* Team score.
* Kill tracking.
* Round resets.
* Victory and defeat screens.
* Spectating after elimination.

Combat must use BLOCKBOUND’s existing Java-inspired combat mechanics.

Bots should fill missing team positions where appropriate.

4. Parkour Tag

Implement the hunter-versus-runners format.

* One or more hunters chase the runners.
* Runners must survive until the timer ends.
* Hunters must tag every runner before time expires.
* Tagged runners are eliminated from that round.
* Players can climb, jump and navigate the parkour arena.
* Hunters and runners must have clearly distinguishable appearances.
* Proper round timers and results.
* Rotating hunter roles so players get opportunities to hunt.
* Track hunter wins, runner wins and eliminations.

Create a well-designed arena with multiple routes, platforms, obstacles and vertical movement.

Bots must be capable of navigating the arena and pursuing or avoiding players intelligently.

5. Sky Battle

Implement a complete floating-island survival minigame.

* Players spawn on separate floating islands.
* Gather resources from chests.
* Build bridges and expand towards other islands.
* Fight opponents using weapons, armour, projectiles and BLOCKBOUND combat.
* Include a shrinking border that gradually reduces the playable area.
* Players who fall into the void are eliminated.
* Last player or team standing wins, depending on the match mode.
* Proper spectator mode.
* Match timer and elimination announcements.
* Loot distribution and island generation.
* Different arena layouts.

Make sure the islands are balanced and that players do not spawn with unfair advantages.

6. Parkour Warrior

Build a complete parkour progression course.

* Multiple stages with increasing difficulty.
* Checkpoints throughout the course.
* A clear progression system.
* Individual player progress tracking.
* Timer and completion records.
* Death and respawn at the latest checkpoint.
* Final course completion area.
* Leaderboard based on completion time and progress.
* Multiplayer visibility so players can see others progressing.
* Spectator support.

Create varied obstacles, including jumps, narrow platforms, ladders, climbing sections, timed jumps and challenging routes.

The course must be physically playable, not randomly generated obstacles that cannot be completed.

7. TGTTOS — To Get To The Other Side

Implement competitive race-based parkour maps.

* All players start together.
* Each map has a finish platform.
* Players must reach the finish as quickly as possible.
* Players can build, jump and use available blocks to create routes.
* Include different map layouts and obstacles.
* Players who finish receive placement points.
* Track finish order and completion time.
* Display a live leaderboard.
* Support multiple rounds with different maps.
* Players who do not finish receive the appropriate result.

Create multiple original maps with different mechanics and routes.

Ensure maps are fair and do not contain impossible jumps or unintended shortcuts that ruin competition.

8. Survival Games

Implement a complete battle-royale-style survival minigame.

* Players spawn around a large arena.
* Chests contain weapons, armour, food and useful supplies.
* Players explore, gather equipment and fight.
* Include different terrain types and structures.
* A shrinking world border forces players together.
* Players can be eliminated.
* Last player or team standing wins.
* Spectator mode.
* Kill announcements.
* Match timer.
* Proper loot distribution and respawns between matches.

The arena must be large enough for exploration but designed to prevent matches from lasting unnecessarily long.

Use original maps and layouts.

9. Hole in the Wall

Implement the moving-wall survival minigame.

* Players stand on a platform.
* Large walls move towards them.
* Each wall contains openings that players must pass through.
* Players must jump, move or position themselves correctly.
* Falling off the platform eliminates the player.
* Walls become progressively more difficult.
* Include different wall patterns and speeds.
* Display the remaining player count.
* Last surviving player wins.
* Support multiple rounds.
* Spectator mode and proper results.

Wall collision must be accurate and consistent for all players.

The server must decide wall positions and collision results.

⸻

10. Maps and Visual Quality

Every minigame needs original, polished maps.

Requirements:

* Distinct visual identity for each game.
* Proper block palettes and architecture.
* Clear navigation and objectives.
* Balanced spawn positions.
* No unfinished areas or placeholder structures.
* No accidental holes, broken collisions or unreachable locations.
* Optimised geometry and rendering.
* Maps must be saved and loaded correctly.

Do not simply reuse one arena for all seven games.

11. Bots and Match Filling

Use the existing BLOCKBOUND bot architecture.

Bots should:

* Join available minigame matches when configured.
* Fill empty positions without pretending to be real online players.
* Understand the rules of their current minigame.
* Navigate parkour and obstacles.
* Fight intelligently in combat games.
* Gather equipment in Sky Battle and Survival Games.
* Pursue and evade players in Parkour Tag.
* Compete in TGTTOS and Hole in the Wall.

Bots must obey the same game rules as human players.

Do not give bots unfair health, speed, damage or other hidden advantages.

12. Multiplayer and Server Authority

All minigames must use the existing authoritative server architecture.

* The server controls match state, timers, scoring, eliminations, movement validation and objectives.
* Players on different devices must see the same match.
* Team assignments must be consistent.
* Match state must survive temporary disconnects where appropriate.
* Reconnection must restore the correct match and player state.
* Prevent duplicate rewards, scoring exploits and item duplication.
* Players must not carry unintended items between minigames and survival worlds.
* Match inventories must reset correctly.
* Private and public matches should work with existing server permissions.

Test using separate browser processes and actual network connections.

13. Controls and Devices

Support:

* Keyboard and mouse.
* Mobile landscape touch controls.
* Controller support using the existing input system.

Mobile requirements:

* Responsive HUD.
* Accessible jump and movement controls.
* Camera controls that do not interfere with gameplay buttons.
* Clear match information.
* Proper inventory and item interactions.
* No overlapping buttons or inaccessible menus.

Do not claim real-device testing when only emulation has been used.

14. Match Results and Statistics

Every game must have proper results.

Track:

* Wins.
* Losses.
* Eliminations.
* Finishes.
* Completion times.
* Game-specific performance.
* Personal bests.
* Match history.

Display relevant statistics in the lobby and results screens.

Do not reset a player’s existing survival statistics or account information.

15. Performance and Reliability

These minigames may contain many players, bots, moving objects and effects.

Optimise:

* Server simulation.
* Player movement.
* Collision detection.
* Map loading.
* Rendering.
* Network updates.
* Match transitions.
* Memory usage.

Avoid unnecessary updates and duplicated simulations.

Test different player counts and clearly report the maximum actually tested.

16. Testing Requirements

Run comprehensive tests for all seven games.

Test:

* Solo play where supported.
* Multiplayer matches.
* Bots.
* Match start and end.
* Team assignments.
* Scoring.
* Eliminations.
* Spectators.
* Reconnection.
* Match resets.
* Inventory isolation.
* Map collisions.
* Spawn positions.
* Mobile controls.
* Controller controls.
* Server restarts.
* Multiple simultaneous matches.
* Regression tests for all previous stages.

Fix real gameplay bugs before declaring completion.

If a test fails, investigate the cause. Do not simply weaken or remove the test to make the suite pass.

Run the complete test suite again after the final game-code changes.

If the complete suite cannot pass, clearly report what remains broken.

17. Final Report

When finished, provide:

1. A summary of each of the seven completed games.
2. Maps and arenas created.
3. Bot capabilities.
4. Multiplayer implementation.
5. Controls supported.
6. Test totals and exact pass/fail results.
7. Performance measurements and the hardware used.
8. Any features that remain incomplete.
9. Any known bugs or differences from the intended design.
10. Exact changed and new files.
11. Git branch and commit hash.
12. Confirmation that previous stages were regression-tested.

Be completely honest about what was actually tested.

Do not claim that real phones, controllers, graphics cards or internet deployment were tested unless they genuinely were.

⸻

Completion Rule

Stage 13 is complete only when all seven games are genuinely playable, multiplayer-compatible, properly tested and integrated into BLOCKBOUND.

Do not begin Stage 14 until Stage 13 is complete and its final report is provided.

Stage 14: MCC Tournaments & Competitive Features.

---
Later the same day the user added: "After stage 13 do everything Java has". So the gaps in PARITY.md come next, before Stage 14.

---

# Addition (27 December): MCC-style visual presentation & event feedback

Implement a polished MCC-inspired visual presentation system across all seven minigames.

1. Centre-screen notifications
   - When a player kills, tags, eliminates or defeats another player, display the eliminated player's username prominently in the centre of the screen.
   - Smooth animations, readable typography, appropriate team colours and clear visual hierarchy.
   - Show the event type, such as TAGGED, ELIMINATED, KNOCKED OUT or KILLED.
   - Notifications must appear immediately and disappear smoothly without obstructing gameplay.
2. Event announcements, animated: round starts and countdowns; kills, tags and eliminations; team victories and round wins; checkpoint achievements and course completions; final placements and game victories; important tournament-style moments.
3. Score pop-ups: points earned immediately after an event; score increases animated clearly; team and individual score updates; important achievements visually noticeable.
4. Presentation: a consistent visual identity across all seven games: animated game titles and introductions; team-coloured UI elements; countdown animations; smooth transitions between rounds; victory screens and podium presentations; spectator notifications and match announcements.
5. Sound and effects: pair important events with suitable sounds, particles and visual effects; use the existing Stage 8.5 audio system; avoid excessive effects or overlapping sounds.
6. Technical requirements: synchronise notifications correctly across multiplayer clients; never show duplicate kill or tag notifications; correct player names, teams and scores; desktop, mobile and controller layouts; UI readable and not covering important gameplay areas; test every notification and animation in all seven minigames.

IMPORTANT: this should feel like a polished MCC-style competitive experience, not a collection of basic text messages. Use original visual assets and animations rather than copying copyrighted MCC graphics.

The user's picture with it (27 December), a Battle Box round on MCC Island, shows: the name of whoever one has just killed right under the crosshair in their team's colour, with a sword and their team's shield before it; gold coins flying up; a ring of sparks where they stood; at the top who is still alive on each side ("skull skull person VS person"), the time, and one's own kills and deaths; on the right a panel with game, map, rounds as [W] [L] [/], the score of every team with dotted lines, and one's own place and points; at the bottom left the feed ("... was slain by ... [+45]").
