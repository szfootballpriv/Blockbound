# Stage 13: MCC Minigames, the report

**Read this first.**
- All seven games are finished, can be played alone with bots or online, and have been live since 1 January (Update 13.4). Update 13.5 with the later list is live since 2 January.
- Browser tests ran in headless Chromium on a computer without a graphics card. They show that things work and what is on the screen, not how many pictures a second your own devices make.
- **Not used:** a real phone, a real controller, Safari, or a connection over the real internet between two people. The phone and the controller were imitated. The online tests used real WebSocket connections and separate browser processes, all on one computer; slow lines were imitated.
- **I cannot hear.** Sounds were checked for being there and being played at the right moment, nothing more.
- Maps, models, textures, signs and animations are our own. The MCC pages could not be opened from here; the rules come from what search results say about them. The sources are in [STAGE13_PLAN.md](STAGE13_PLAN.md).

## 1. The seven games

All seven share one lobby, team colours, countdowns, spectating, results, statistics and bots on four levels.

| | Game | How it is played | Players |
|---|---|---|---|
| 1 | **Battle Box** | Take one of five kits off the wall, the glass goes, and the middle opens after ten seconds. Fill its nine blocks with your wool, or hold more of it after a minute. First side with five rounds wins | 4v4, 2v2, 1v1 |
| 2 | **Parkour Tag** | Each side picks a hunter (ring the bell, press H, or the button on a phone). Two hunts at once, one touch and a runner is out, one minute, Runner Vision shows the hunter through walls | 4v4, 3v3, 2v2 |
| 3 | **Sky Battle** | Islands over the void, chests in tiers, wool bridges without end, a round border that also comes down from above, last one up wins | 8 alone, 4x2, 4v4 |
| 4 | **Parkour Warrior** | Five stages of three obstacles, 15 checkpoints, side ways for bronze, silver and gold, three ways to the finish, ten minutes, overtime at the end | 8 alone, 4x2, 2x4 |
| 5 | **To Get to the Other Side** | Up to six rounds on six maps, 90 seconds each, hit a chicken at the end, shove others off, wool on building maps, eight modifiers | 8 alone, 4x2, 2x4 |
| 6 | **Survival Games** | Empty hands, chests all over the land, 25 quiet seconds, airdrops, enchanting, a border that closes, a last stand | 32, 16 or 8 |
| 7 | **Hole in the Wall** | Walls come from four sides, faster and faster, the platform shrinks, eleven sorts of walls, last one up wins | 32, 16 or 8 |

**Points follow MCC** wherever they could be found out. The tables that hold theirs against ours, game by game, are in [STAGE13_PLAN.md](STAGE13_PLAN.md).

**The presentation you asked for on 27 December** is in all seven: the name of whoever was tagged, knocked out or eliminated under the crosshair in their team's colour, points that fly up, animated titles and countdowns, team bars, a panel with map, rounds and scores, round changes, a podium at the end, signs for spectators, and sounds that go with them. Every event has a number of its own, so that it cannot be shown twice.

**Added on your word:** talking to your team, bots included (they answer one at a time, follow orders and ask for things themselves); bots that learn how you play during a match and try something else, and start fresh in the next one; start places that take turns between left, middle and right.

## 2. Maps: 41 of our own

| Game | Maps |
|---|---|
| Battle Box (6) | Crossfire, Overgrown, Sakura, Foundry, Icecap, Sunken |
| Parkour Tag (6, each with two equal arenas of 61x61) | Rooftops, Canopy, Ice Garden, Obelisks, Harbour, Lantern Street |
| Sky Battle (6) | Blossom, Copperworks, Frostfall, Castaway, Kingdom, Glowcap |
| Parkour Warrior (4) | The Ascent, The Depths, The Playroom, The Funfair |
| To Get to the Other Side (8) | Red Gorge, Treetops, Cold Run, The Siege, The Broken Span, Rainbow Run, The Well, Seven Walls |
| Survival Games (5, 160x160) | Crossroads, Harvest, Downtown, Frostpeak, Bonefield |
| Hole in the Wall (6) | Arcade, Magma Heart, Coral Lagoon, Moon Temple, Sugar Rush, Orbit |

Maps are drawn by code, the same on every computer, and never saved. After a match every changed block, chest and dropped item is put back.
Tests walk the maps: both sides alike, every chest and potion within reach, every obstacle possible for a body that jumps as a player does, no place one cannot leave again.

## 3. Bots

- A bot is a body like yours: the same speed, reach, health, cooldowns and keys. It only knows what it sees and hears. The level changes how fast it thinks and how often it gets something wrong, never its strength.
- They are marked `[BOT]` everywhere and only take places nobody wants. Online a match can also be opened without any.
- **Battle Box:** poke from cover, go in together, fill and guard. **Parkour Tag:** run laps, split up, hunt. **Sky Battle:** search chests, bridge, fight at the edge. **Parkour Warrior and the race:** run the same courses with the same keys. **Survival Games:** gear up, pick fights, open airdrops, enchant. **Hole in the Wall:** they do not know what a wall is about to do; they look, as you do.
- What they cannot do: obstacles made of slime, honey or a dive in Parkour Warrior. There they turn round.

## 4. Online

- **The server decides everything:** clocks, points, who is out, who is through, where a wall is. Whoever claims to be further along, or that a wall went through them, is not believed.
- Several matches run side by side without knowing of one another (two at once on your free server, three elsewhere). Matches are for everyone or only for the party.
- **A lost line:** the place is kept, and one comes back into the same match, side, points and things. Tested for each of the seven games.
- **A server that restarts or crashes in the middle of a match:** the match is gone, nobody gets a win or a loss for it, everybody is back in the lobby, and a new match begins normally. What was won before and what one owns in survival worlds stays. Tested with a proper stop and with a process that was killed.
- Nothing can be taken from a minigame into a world or the other way round, and survival statistics are never touched. Results count once.
- **Statistics:** played, won, lost, eliminations, finishes, best times per map and the latest matches, on the device and online in the account.

## 5. Controls

| | |
|---|---|
| Keyboard and mouse | all seven games played in a browser test, from the menu to the results |
| Touch, landscape | the same tests on an imitated phone (Pixel 7), with checks that everything fits on the screen |
| Controller | all seven, through the menus into a match and out again, each with what it is about (kit, wool, sword, bell, tag, chests, feather, chicken) on an imitated controller. **This test is new, made for this report** |

On a controller a hunter is chosen at the bell; there is no button for it as H is on the keyboard.

## 6. Tests

**After the last change to the game:**

| What | Result |
|---|---|
| All unit and network tests together (226 files) | **3273 of 3274 passed.** The one that failed looked at the other player's screen a moment too early; the test was mended and passes, the game did not have to change |
| All browser tests (122 runs, computer and phone) | 115 passed at once. Seven failed because the tests still expected old values (animal strengths, trial chambers, currents); mended, **then all 122 passed** |

Only tests have been changed since, no game code. I did not run the whole round again for that.

**Of these, for the minigames:** 86 unit tests of the seven games and 27 for team talk and learning; 10 over real connections; 18 browser runs on computer and phone; 6 with two browsers online.

**New with this report, all passed:** a server stopped and killed in the middle of matches; coming back after a lost line in Parkour Tag and Sky Battle (the other five had it already); all seven games with a controller.

**Most players tested:** 32 in one match (2 real connections and 30 bots). Most real connections in the minigames at once: 3, two playing in matches side by side and one looking on. Nobody has tried a match with many real people yet.

## 7. Speed

Measured on an Intel Xeon at 2.1 GHz with 4 cores and 16 GB, no graphics card. Your free server has about a tenth of one such core, so the server was held down to that and two players were connected. 20 steps a second is full speed.

| Game and players | First 13 seconds | Next 13 | Next 13 |
|---|---|---|---|
| Battle Box, 8 | 20.1 | 20.0 | 20.1 |
| Parkour Tag, 8 | 14.0 | 16.2 | 18.2 |
| Sky Battle, 8 | 20.1 | 18.7 | 20.0 |
| Parkour Warrior, 8 | 15.9 | 20.1 | 18.9 |
| To Get to the Other Side, 8 | 16.5 | 19.3 | 20.1 |
| Survival Games, 32 | 8.5 | 18.1 | 12.7 |
| Hole in the Wall, 32 | 14.4 | 16.6 | 19.3 |

Survival Games was measured three times with today's version and once with the one before: the first seconds were slow every time (8 to 12 steps), and later parts went between 13 and 20. In Parkour Tag the count before the round was the slowest part (8 steps).

On a whole core (1 January, 32 bots) the server kept 20. Memory went up to 318 MB in these matches; your free server has 512.

The game's picture rate was not measured for the minigames, because there is no graphics card here.

## 8. Not complete

- One thing asked for cannot be promised: **clips with sound in Safari.** It is built and live, but could only be tried in Chromium. Tell me if you hear sound in a clip on your MacBook.
- Parkour Tag and Battle Box are played by the same two sides for the whole match. MCC lets every team meet every other.
- Each game's most important signs are checked by the browser tests. Not every single sign and animation has a test of its own in all seven.

## 9. Known faults and differences

- With 32 name tags on one platform (Hole in the Wall), the ones right in front of you are very big and lie over each other.
- In narrow windows the line that says what just happened touches the bar of the race.
- On a phone a name tag can stand beside "Victory!" on the podium.
- Once in a while a last bot in Battle Box waits for over 20 seconds on Icecap before it goes in.
- Names of MCC's walls that nobody describes (Trick, Warp, Ghost, Dance and others) are left out rather than made up.
- Our own guesses, because nobody has written them down: how long the traffic lights last, how soon a block crumbles, how often a chicken comes early.
- Fewer players than at MCC: 8 instead of 24 to 40 in five of the games.

- **Three games begin slowly on a server as small as your free one.** Survival Games with 32 runs at about half speed for the first 15 to 20 seconds, Parkour Tag at about half during the count and three quarters after it, and Hole in the Wall loses about a quarter at first. The reason is that all bots look for their first way at once. It gets better by itself. Alone on your own device nothing of this applies. The 16.5 steps I wrote down for Survival Games on 1 January were one good run.

## 10. Files

All new and changed files by name: [STAGE13_FILES.md](STAGE13_FILES.md).

## 11. Where it is

- Live: branch `main`, commit `b51e8ec` (Update 13.5). Stage 13 itself was complete with `c4b20b3` (Update 13.4).
- This report and its new tests: branch `later-list`.

## 12. Earlier stages

Yes, tested again: the complete round in section 6 covers every stage before (survival, mobs, PvP, magic, Nether, End, redstone, structures, world generation, accounts, servers, saves and restarts). Nothing was left out of it, and no test was made easier to let it pass.
