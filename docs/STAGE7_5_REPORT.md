# Stage 7.5 report — Online Multiplayer & Servers

**In one paragraph.** Several people, each in their own browser, can play in one shared world that is kept on a real
server: survive, build, trade blows, use the same chests, chat, and find it all as they left it, also after the server
restarts. It works over real network connections between separate browser processes, desktop and phone sized.
**It is not on the internet yet.** That takes an account at a host, which only you can make;
[HOSTING.md](HOSTING.md) has the steps. Nobody has played it from two real devices in two places yet.

## What the words mean here

| Kind of test | What it is |
| --- | --- |
| **Unit** | A piece of the code by itself |
| **Network** | Real clients without a screen, over real WebSockets, against a real server. In most, client and server share a process; in the restart and bad-line tests, and in all measurements, the server is a process of its own |
| **Browser** | The real page in Chromium. Each player has **their own browser process**; everything between them goes through the server |
| **Deployed** | Over the internet, on a host: **not done** |

All of it ran on one Linux container with four cores and no graphics card. "Phone" means Chromium set up as a Pixel 7
with touch, not a phone.

## 1. Networking architecture

- One Node program (`server/`) serves the page, the accounts and every server players make. Browsers connect
  over a single WebSocket.
- **The server decides.** It runs the same `GameServer` as single-player, 20 ticks a second. There is no second
  copy of the combat, crafting or mob rules. Single-player still runs inside the page, with no network.
- **It should not feel delayed:** your own steps, digging and building show at once, and the server corrects what was not
  allowed. Others are drawn gliding between known places, a little in the past.
- **What it checks:** the shape and rate of messages, every step against the game's own physics, reach, walls in
  between, digging time, attack speed, and what your role allows. A client cannot say "I now have a diamond" or "I hit for 20": no
  such message exists.
- Terrain is made in other threads, so that a new area does not hold up everybody.

[MULTIPLAYER.md](MULTIPLAYER.md) has the audit made first, and the details.

## 2. Accounts

- Username, gamer tag, password. No e-mail, no real name, no paid service.
- Passwords are stored as salted scrypt hashes; login tokens and recovery codes only as hashes. A test reads the whole
  database and looks for any of them in plain text.
- A forgotten password is replaced with a code shown once at sign-up. **Without the code nobody can get the
  account back**, for there is no e-mail to send anything to.
- Guessing is slowed down, sign-ups are limited, changing the password logs out other devices, and an account can be deleted with everything in it.
- Profiles: tag, a few words, clothes and colours, statistics, and who may see or invite you.

## 3. Servers

- Up to three each, 2 to 20 places, survival, creative or PvP arena, with difficulty, PvP on or off, and a world
  that is new, or one of your earlier ones.
- **Public, private, or with a password.** A private one lets in only those invited, with the code, or with the password.
- Owner, administrator, member. Kick and ban with a reason, silence, change somebody's mode, change settings while people play, stop, start
  and restart, read reports.
- Worlds outlive their server.

## 4. A shared world

- Blocks, liquids, day and night, weather, dropped items, chests, furnaces, mobs and other players with their
  armor, held things and movements are the same for all.
- Two people placing in the same spot at once: one block, one used up, no ghost. Two picking up the same item: one gets it.
  Two taking from the same chest: nothing doubles.
- A save is all or nothing: chunks, chests and players together. After a crash the world goes back to its last save, at
  most about 30 seconds, and nothing is copied or half saved. The saves are made when somebody leaves, every 30 seconds, and on stopping.

## 5. Survival and combat

- Everything of Stages 1 to 7 runs on the server, for each player by themselves: health, hunger, levels, enchantments,
  potions, bags. *The rules were tested in full in single-player; over the network I tested the main ones (digging, building,
  chests, drops, mobs, fights, death and coming back), not each of the hundreds again.*
- Fights between players: damage, knockback, shields, bows and so on by the same code as against the bot. PvP can be turned off.
- **Practice arenas**: two players fight with the same kit, others watch, the winner stays, the arena is put back each round. Nothing in it
  touches a survival world.
- Sleeping: the night passes when everyone in the world is in bed.

## 6. Friends, invitations, chat

- Friend requests, who is online and where, parties of up to 8, invitations to a server or party, and codes or links to share.
- Chat with everybody on the server, your party, or one friend. T or Enter on a computer, a button on a phone.
- Mute, block, report, and a filter for foul words. A filter of this kind never catches all of it.
- Reports go to whoever runs that server. No central team reads them.

## 7. Server browser

Lists public servers with their mode, places and **true** player counts, and shows your own ping: a server nobody is on says 0. Search, filter by mode,
sort. When there is none, it says so and offers to make one.

## 8. Hosting

- [HOSTING.md](HOSTING.md): your own computer, an evening with friends through a free tunnel, or Render with a free Neon database. `render.yaml` and a
  `Dockerfile` are included.
- Free hosting has real limits: it sleeps after 15 minutes, takes about a minute to wake, and is weak (section 11). **Your
  own computer runs far more players than the free host.**
- No service was bought, signed up for or switched on. The database address goes into the host's settings, never into the project.
- **Multiplayer cannot work on the Claude page**: such pages may not connect to other servers. The button there says
  that no server can be reached; single-player and the bot work as before.

## 9. Tests with several players at once

| | Tests | Result |
| --- | --- | --- |
| Unit and network, together | 1099 | all pass |
| Multiplayer in browsers | 26 | all pass, three full runs in a row |
| All earlier stages in browsers, desktop and phone-sized | 93 | all pass; 2 of them only after the test was corrected |

**What failed on the way.** In the full run of every browser test, 3 failed. All three were tests that depended on chance,
not faults in the game: an experience bottle worth exactly one level leaves the bar empty, as it should; a bee sometimes roams off the
small floor before it sees the flower; and one multiplayer test walked into a lake. Repeating the multiplayer tests brought out
two more of the kind (a zombie burned in the sun between two blows; a check that looked too early), and two in the network
tests. I corrected the tests without asking less of the game and ran them again, the one with the zombie twelve times.

What the brief asked for:

| | Network | Browser |
| --- | --- | --- |
| Two players join one server, see each other move | yes | yes |
| Both change the same world; at the same moment | yes | yes; same moment in network tests |
| Bags stay apart | yes | yes |
| Shared chest | yes | yes |
| Shared mob | yes | yes |
| Fighting each other | yes | yes |
| Same item at once | yes | – |
| Leaving, a cut line, coming back | yes | yes |
| Server restart, world kept | yes, also after a crash, with SQLite and PostgreSQL | yes |
| Private servers, passwords | yes | yes |
| Roles, kick, ban | yes | yes |
| Slow lines (150 to 200 ms, uneven, with stalls) | yes | yes |
| Desktop with phone | – | yes, emulated phone |
| Most players at once | 20, walking about | 3 |

## 10. Desktop and phone

- A desktop page and a phone-sized one met on one server, saw each other, talked and built.
- All multiplayer screens and the chat work by touch in landscape.
- **No real phone or tablet, and only Chromium.** Safari and Firefox were not tried.

## 11. Performance

The server alone in its process, players walking about in new land, view of 6 chunks:

| Players | Tick, average / 99% under (50 ms allowed) | Of one core | Data to each | Memory |
| --- | --- | --- | --- | --- |
| 1 | 4.9 / 21 ms | 17% | 9 KB/s | 222 MB |
| 10 | 5.0 / 14 ms | 31% | 10 KB/s | 312 MB |
| 20 | 5.7 / 14 ms | 33% | 12 KB/s | 383 MB |

All at the full 20 ticks a second. The first player is dearest, for the land and its mobs are all new.

- Each player sends about 4 KB/s and gets some 32 messages a second. Standing still: 8 KB/s.
- Worst case, ten flying as fast as they can through new land: 19 ticks a second, 18 ms each, 39 KB/s each, 545 MB.
- A server with nobody on it takes 112 to 124 MB. The first to join waits 0.4 s. Saving takes about 50 ms, stopping with 20 players 130 ms.
- **20 is the most tried.** I make no claim beyond it.

A weak host, imitated by a Docker container held to these limits (512 MB):

| Power | Players | Ticks a second (20 is full) | 95% of ticks under |
| --- | --- | --- | --- |
| Half a core | 4 | 20 | 80 ms |
| **A tenth of a core (Render free)** | 1, just arrived | 7 | 299 ms |
| | 2, a little later | 20 | 202 ms |
| | 4 at once in new land | **5** | 300 ms |

So on the free host two can play with hitches, and four will struggle. That is the price of free.

The memory creep noted in Stage 7 was traced: not a leak in the game. Half was the measuring tool itself, the rest the JavaScript engine's compiled code.

## 12. Bugs found and fixed

- Every chunk read back from storage was garbled on the server.
- Play time and statistics were lost when someone came back quickly.
- The chat layer swallowed every touch on phones.
- Closing the chat quickly opened the pause menu.
- After a server restart the page gave up instead of coming back.
- After one hitch, others were shown up to 0.4 seconds late for a long while.
- The server's memory grew past 400 MB with 20 players; the terrain threads now have a limit.
- The name filter let through foul words with letters around them.
- The chat's hidden close button had the same internal name as that of every other window.
- Ping bars were empty at first; a few labels and tables did not fit.
- A host can now limit how far players see, which weak ones need.

## 13. Known limitations

- Not deployed, no real devices, no test between two homes.
- One process runs everything: no more than one computer can carry.
- Playing always needs a server; there is no direct browser-to-browser play.
- Lost packets show as short delays, since browsers offer WebSockets over TCP.
- No voice. Moderation is by server owners alone.
- No converter from SQLite to PostgreSQL.
- Single-player worlds cannot be moved onto a server yet.

## 14. Not finished

- **Going online**: the set-up is ready; the account and the first real test over the internet remain.
- Sounds, by your wish, were not touched.
- Nothing of Stage 8 was begun.
