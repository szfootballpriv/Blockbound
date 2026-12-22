# Stage 6 report — PvP Bot & Combat AI

What Stage 6 added, how it was tested, the results as they happened, what it
costs and what is missing. Everything ran in this repository's own test setup:
headless Chromium with SwiftShader (software WebGL) on a cloud Linux container
with four processor cores. **No real GPU, phone or tablet was used**, and no
person has fought the bot in these tests: scripted players and other bots did.

**Completed:** the combat audit and fixes, shields, the offhand, cobwebs,
other players' bodies, three arenas, matches with full resets, the bot and its
four levels, setup, kit editor, results, rematch, desktop and touch.
**Partly completed:** nothing knowingly left half done; section 10 lists where
details may differ from Java Edition.
**Not implemented:** more than one bot in a match, several saved kits, online
play. New events reuse existing sounds.

## 1. Combat audited

Each mechanic was tested rather than read. What already worked was kept:
attack strength and its curve, critical and sweeping hits, armor, hurt
immunity, bows, hunger and healing. The first-person hand was kept too, and
extended to two hands.

| Found | Now |
| --- | --- |
| Players could not hit players at all | They can, by the same calculations as hits on mobs, within reach and in line of sight |
| Every hit of one long sprint counted as a sprint hit | One per sprint, until it is stopped and started again (what W-tapping is for) |
| Knockback on players was approximate | Vanilla's formula, both pushes of a sprint hit, and none on a hit that only adds the excess during immunity |
| One could attack while eating or drawing a bow | Refused, as in vanilla |
| Nothing stopped riders from landing critical hits | Refused, as in vanilla |
| No shields, offhand or cobwebs | Added |
| The first mouse movement after capturing the pointer could throw the view at the sky (all modes) | That false jump is ignored |
| Asking for the pointer twice could pause the game right after a rematch | One request at a time |
| The attack bar was a solid block, and it and the crosshair stayed white on bright ground | Java's thin sword, 16 pixels long, with a plus when a full hit is ready; both invert what is behind them |
| Item cooldowns shaded the whole slot | Only the item's 16 pixels, as in Java |

**Shields:** a quarter second before they stop anything, the front half only,
wear from 3 damage up, and an axe hit disables them for five seconds, shown on
the item. They stop blows and arrows, not falls, fire or magic.

## 2. The bot

It is a real player to the game: its own body, physics, inventory, reach and
attack clock, sending the same messages a browser sends. The server refuses it
the same things. It can sprint, jump, block, eat, shoot, switch weapons,
place webs, water, lava and fire, and get itself out of them.

**Fairness**

- It sees only within 52 degrees to either side and never through blocks. It
  hears running feet within 12 blocks, roughly.
- All of that reaches it late: 500, 350, 250 or 200 ms by level.
- Its view turns at a limited speed and wanders, and it must have the player
  under its crosshair to hit. No teleporting, no snapping.
- A test plays whole fights and checks that the server never refuses a move or a
  hit of the bot, and others that it cannot hit through a wall or know of a
  rival behind it.

## 3. Decisions and movement

Each moment it is doing one of: searching, approaching, fighting, retreating,
eating, shooting, using a trick, or rescuing itself.

- **Spacing:** comes in for a hit when its weapon will be ready on arrival, and
  hangs back while the rival's is ready and its own is not.
- **Sprint resets:** W-taps, or S-taps when close, after a hit.
- **Critical hits:** jumps early enough to come down as the weapon recovers.
  Less often while the rival is being knocked about, since sprint hits keep a
  combo going.
- **Defence:** raises its shield when a blow is due while its own weapon
  recovers, strafes, and jumps into blows to soften the knockback.
- **Shields:** takes its axe to one held up, then returns to the sword, and
  trusts its own less against an axe.
- **Losing sight:** goes to where it last saw or heard the rival.
- **Obstacles:** walks round pillars, rocks, lava and fire.

## 4. Difficulty

Health, damage, reach, speed and cooldowns are the same for all four.

Per minute against a scripted fighter with a perfect aim but no tricks (Axe &
Shield kit, ten rounds each):

| | Easy | Normal | Hard | Expert |
| --- | --- | --- | --- | --- |
| Reaction | 500 ms | 350 ms | 250 ms | 200 ms |
| Swings that land | 74% | 86% | 90% | 98% |
| Sprint hits | 4.8 | 22.2 | 25.8 | 17.8 |
| W-taps and S-taps | 0 | 23.5 | 46.8 | 49.6 |
| Critical hits tried | 1.8 | 8.6 | 13.4 | 29.3 |
| Shield raised | 2.4 | 26.1 | 39.7 | 46.5 |
| Hangs back out of reach | 0 | 1.3 | 2.9 | 16.2 |

Expert has fewer sprint hits than Hard because it goes for more critical ones,
and a hit cannot be both.

## 5. Equipment and loadouts

Every option on the setup screen cycles: armor (none, turtle shell, leather,
gold, chainmail, iron, diamond), sword and axe (none and every tier), shield,
food (none, steak, golden apples: 10, 16, 32 or 64), cobwebs (none, 10, 16, 32,
64), water, lava, bow with arrows, flint and steel. Five presets: Sword, Axe &
Shield, UHC, Archer, Everything.

- The bot always has exactly the player's kit.
- The kit editor lays things out over inventory, hotbar and offhand, with
  clicks, number keys and F, or taps. Setup and layout are remembered.

## 6. Arenas and matches

- A separate mode on the main menu. Nothing of it is saved, and survival
  worlds are never opened by it.
- Three arenas: Colosseum, Glade and Ruins. A test walks everything reachable
  from the start and finds it all inside the wall; another runs, jumps and
  climbs against the wall all the way round.
- Arena blocks cannot be broken or burned. What a player places can be taken
  away again, and nothing can be put on or beyond the wall.
- Matches: first to 1, 3, 5 or 10, a three-second count with everyone held in
  place, swapped ends, an optional time limit, and a replayed round if both die
  together.
- After each round every changed block, both kits, health, hunger and effects
  are put back.
- Health bars and score at the top, victory and defeat screens with hits and
  damage, rematch, restart, change setup, leave.

## 7. Automated results

| Check | Result |
| --- | --- |
| Type check and production build | clean |
| Unit tests | 798 of 798 passed |
| Browser tests, full run of all stages (desktop, phone-sized touch) | 82 of 86 passed, 4 failed |
| Those 4 after correcting the tests | all passed |

The four failures were looked into one by one. None was a fault in the game:

- Three (menu and HUD, touch layout, creative armor slots) counted the hotbar or
  the armor slots and did not expect the new offhand slot beside them. They now
  name what they mean, and the last one checks for exactly those five slots.
- One (sounds) walked for a fixed time, reached the edge of a slope and found no
  block to punch. The walking speed was measured and is right, 4.32 blocks a
  second. The test now goes back to flat ground first.

The game itself did not change between the full run and this report. The four
corrected tests were run again on their own, not the whole suite.

New in this stage: 23 unit tests of player combat, 29 of arenas, kits and
matches, 35 of the bot, and 7 browser tests of the mode.

## 8. Gameplay results

**Bot against bot**, rounds won (12 a pairing with the Sword kit, 9 with UHC):

| | Sword | UHC |
| --- | --- | --- |
| Easy – Normal | 0 – 12 | 0 – 9 |
| Normal – Hard | 0 – 12 | 0 – 9 |
| Hard – Expert | 1 – 11 | 3 – 6 |
| Same level, Easy to Expert | 5–7, 6–6, 9–3, 4–8 | 6–3, 5–4, 6–3, 3–6 |

Rounds took 13 to 43 seconds on average. With the Everything kit two Experts
can heal and shoot for nearly five minutes; the longest round seen was 291
seconds, and the optional time limit is there for that.

**Against the scripted fighter with perfect aim**, rounds the bot won out of 12:

| | Easy | Normal | Hard | Expert |
| --- | --- | --- | --- | --- |
| Sword | 0 | 0 | 3 | 9 |
| Sword and shield | 0 | 0 | 10 | 12 |

No person aims that well, so against people each level should do better than
this. How hard they feel to a person has not been measured.

**In the browser**, with real key presses and clicks but the view held on the
bot by the test: four of four fights against Normal were decided properly, with
the player landing 13 hits and the bot 4 to 8.

## 9. Performance

| What | Result |
| --- | --- |
| Bot's thinking, 20 minutes of play | median 0.04 ms a tick, 99% under 0.6 ms, worst 7.4 ms (a tick lasts 50 ms) |
| Server and two bots together | 0.4 to 1.5 ms a tick |
| Match and bot in the browser, desktop | median 0.1 ms, 99% 10.2 ms, worst 33 ms (another test was running beside it) |
| Same, phone-sized with the processor slowed four times | median 0.7 ms, 99% 4.2 ms, worst 26 ms |
| Memory, 40 minutes of play | 20.7 MB after eight minutes, 21.7 MB at the end |
| Browser memory after each of six matches | 21.3 to 21.8 MB, no growth |
| Finding ways | searches cut from 600 to 300 nodes, which took the worst tick from 32 to 7 ms |

Mobs were measured again for regressions: 150 at night take 2.4 ms a tick, 300
take 8.2 ms (Stage 5: 2.9 and 9.7).

Only one bot can be in a match, so several at once were measured only as the two
in bot-against-bot fights.

## 10. Known limitations

- Three details could not be confirmed against the newest version: the exact
  angle a shield covers, the damage from which it wears, and whether eggs and
  snowballs push players back.
- The bot never sneaks. Bots do not talk, taunt or learn from one match to the next. Expert adapts
  within a fight, to shields, axes, eating and distance.
- With the Everything kit, rounds between evenly matched fighters can be long.
- One saved kit layout, not several.
- Shields have no banners, and there is no third-person view of oneself.
- Real phones, tablets and graphics cards are untested.

## 11. Files

- **New:** `src/bot/` (client, senses, brain, ways, skills), `src/pvp/` (arenas,
  kits, match, session), `src/server/pvp.ts`, `src/server/playerSync.ts`,
  `src/engine/player/`, `src/ui/PvpMenus.ts`, `src/ui/MatchHud.ts`,
  `src/world/gen/ArenaGenerator.ts`.
- **Changed most:** `GameServer.ts`, `PlayerStats.ts`, `Inventory.ts`,
  `HeldItem.ts`, `InteractionController.ts`, `Game.ts`, `App.ts`, `Menus.ts`,
  `Hud.ts`, `KeyboardMouse.ts`, `styles.css`.
- **Tests:** `pvp-combat`, `pvp-match` and `pvp-bot` unit tests, `pvp` and
  `pvp.mobile` browser tests. **Measuring:** `tools/duels`, `swinger`, `habits`
  and `botperf`.
