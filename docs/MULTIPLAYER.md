# Multiplayer: audit and architecture (Stage 7.5)

Written before the first line of networking code, as the brief asks. The first part
says what was found in the game as it stood after Stage 7; the second how online play
is built on it.

## 1. What the audit found

### Already fit for several players

`GameServer` has been authoritative since Stage 1. Players send intentions
(`ClientMessage`), it checks and applies them, and answers with what happened
(`ServerMessage`). All messages are plain JSON. Each `ServerPlayer` has their own
inventory, health, hunger, experience, effects, open screen, spawn point and list of
known entities. Mobs, dropped items and arrows are told only to players in range. The
PvP bot is a second real player, so combat between players, being seen by others, death
and drops have run with two players since Stage 6.

Kept as they are: world simulation, combat, mobs, menus, crafting, stations, loot,
effects, the mesher and the renderer.

### What assumed one player, or one machine

| Where | Assumption | What it needs |
| --- | --- | --- |
| `Game.world` | Server and client share one `World` object, so blocks are never sent | A copy on each client, fed by chunks and block changes |
| `ChunkManager` | One centre: the player in this browser | A server version with one centre for each player, and a record of who holds which chunk |
| `Game.save`, `Game.load` | The client reads and writes the save | Online, only the server saves |
| `WorldStorage` | IndexedDB | A database on the server |
| `WorkerPool` | Browser workers | Node worker threads |
| `handleMove` | Believes any position | Checks on speed, flight, walls and rate |
| `GameServer.handle` | Messages have the right shape | Every field checked before it gets there |
| `attackEntity` | Checks distance only | Also a clear line to the target |
| `breakFx`, sounds, `playerMoves` | Told to everyone, or in a range fit for one | Only those near |
| `ServerPlayer.op` | The host is the operator | Owner, administrator, member |
| Pausing | Stops the world | Online the world goes on |
| Breaking and placing | The world changes at once, as the call is direct | The client shows its own change at once and corrects it if the server disagrees |
| Death, sleep, difficulty | World-wide rules of a private world | Set by the owner of the server |
| Texts | "Player" as the name | The gamer tag, over heads and in messages |

## 2. How it is built

```
 Browser (desktop or phone)                     Node process (one, `server/`)
 ┌───────────────────────────┐    WebSocket     ┌─────────────────────────────────────┐
 │ App ── menus, chat         │ ◄─────────────► │ Gateway  shape, size and rate checks │
 │ Game ── LocalLink          │   JSON + binary │   │                                  │
 │    or── RemoteLink ────────┼─────────────────┤   ├─ Accounts, sessions              │
 │          World (a copy)    │                 │   ├─ Social: friends, parties, blocks│
 └───────────────────────────┘                 │   ├─ Directory: list of servers      │
                                                │   └─ Room (one for each open server) │
                                                │        GameServer (the same class)   │
                                                │        RoomChunks ─ worker threads   │
                                                │        MoveGuard                     │
                                                │ Store ── SQLite file or PostgreSQL   │
                                                └─────────────────────────────────────┘
```

**One process, many servers.** What players call a server is a *room*: a saved world with
settings, members and its own `GameServer`. A room starts when someone joins and closes,
saved, a while after the last one leaves. That suits a free host, where one small
process is all there is.

**One simulation.** `Room` runs the same `GameServer` that single-player runs. There
is no second combat, crafting or mob code.

**The client is told which link to use.** `Game` talks to a link. `LocalLink` is
single-player exactly as before: the server in the page, sharing its world.
`RemoteLink` sends over the socket and keeps a copy of the world.

### Messages

One WebSocket carries everything. Text frames are JSON; binary frames are chunks.

- *Requests* (`{ r, op, … }` and an answer with the same `r`): log in, list servers, create,
  join, friends, and so on.
- *Game*: the existing `ClientMessage`s. The server gathers all that a player is to be
  told in a tick into one frame.
- *Chunks*: the save format, compressed. Light is not sent; each copy works it out.
- *Notices*: chat, invitations, who came and went.
- *Messages between friends* are chat of the private kind that is also stored (table `messages`, the latest 200 of each
  pair), so they wait for whoever is away. `talk` reads a conversation and marks it as seen; the counts of what is new
  travel with the friends list. For anyone who is not a friend, private lines still need both to be online.

The first message must log in or sign up; the token is never part of an address, where logs would keep it.

### What the server checks

1. **Shape**: known message, right types, whole and finite numbers, bounded texts, bounded
   size. Anything else is dropped and counted; too much of it closes the connection.
2. **Rate**: a budget of messages and of moves for each connection. A clock that runs fast gains nothing.
3. **Movement** (`MoveGuard`): distance against what walking, sprinting, swimming, effects and
   knockback allow; no hovering without permission; no passing through blocks. A move that
   fails puts the player back; it is never punished harder than that, since lag looks alike.
4. **Actions**: reach, a clear line of sight for attacks, mining time, item cooldowns, whose turn a
   slot is. Most of it was there; line of sight is new.
5. **Permission**: creative, difficulty, kicking and so on by role, never by what the client says.

Clients never say what they gained, hit for, or how much health is left. No such message exists.

### Latency

The player's own movement is worked out at once on their own machine, as before. Breaking and placing
show at once and are confirmed: after every such request the server sends the true blocks, so a refusal
undoes itself. Everyone and everything else is drawn sliding between the last two known places.
WebSockets run over TCP: lost packets are sent again in order, so loss shows as delay, not as
missing blocks.

A dropped connection keeps the player's body out of the world, saved, and the client tries
to return by itself. The same account joining twice replaces the older connection, so no one is there twice.

### Saving

A room saves everything in **one transaction**: changed chunks, all players, and the world's clock and
weather. If chunks and players were saved separately, a crash between the two could copy an
item (in the chest and still in the bag) or lose it. A crash therefore returns to the last whole save.
Saves happen every 30 seconds, when someone leaves, when the room closes, and when the process is asked to stop.

### Accounts

A username, a gamer tag and a password. No e-mail address or real name is asked for. Passwords are kept as
scrypt hashes with their own salt. Sessions are random 256-bit tokens; the database holds
only their hash. A recovery code, shown once at sign-up, resets a forgotten password, since
there is no e-mail to send one to.

### Where it runs

A static page cannot run this server. It needs a machine that keeps a process alive. The
options are compared in [HOSTING.md](HOSTING.md). The same build runs on a computer at home, on a free
host with a free database, or on any Linux machine. The server can also hand out the game's page itself, so one
address is enough.

### Practice arenas

A server can be an arena instead of a world (`server/arenaHost.ts`): the arenas, kits and rounds of the
PvP Bot mode, with players on both sides. Everyone gets the same kit, others wait and watch, and
the arena is put back after each round. Nothing is carried between it and a world.

### Left out on purpose

End, audio overhaul, redstone, commands and minigames (later stages); voice. (The Nether came with Stage 8.)

## 3. Order of work

| | Package | Proof |
| --- | --- | --- |
| A | Links: `Game` works with a server that is elsewhere | All earlier tests pass unchanged |
| B | Server process: gateway, rooms, chunks, worker threads, saving | Two real sockets in one world |
| C | Checks: shapes, rates, movement, line of sight | Attacks written as tests |
| D | Accounts, sessions, profiles | Attacks on logging in as tests |
| E | Servers: create, settings, roles, passwords, kick, ban, browser | Permission table as tests |
| F | Screens: multiplayer menu, joining, errors, reconnecting | Browser tests, desktop and phone |
| G | Chat, friends, parties, invitations, mute, block, report, filter | Two browsers |
| H | Hosting set-up, measurements, full regression, report | Numbers, separate processes |
