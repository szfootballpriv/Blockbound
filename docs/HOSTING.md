# Putting BLOCKBOUND online

The game page alone is a set of files; any static host can show it, and single-player and the PvP bot work from there.
**Multiplayer needs the server program running somewhere.** It is one Node process that serves the page, keeps the
accounts and the worlds, and runs every server players create. A static site cannot do that.

Nothing here costs money, and the project needs no paid service. What needs an account with somebody (Render, Neon) is
for you to sign up for: no account was made for you.

**You have a domain on Cloudflare?** [CLOUDFLARE.md](../CLOUDFLARE.md) is the short way: one file to open, and one place to paste a token.

## What was tested, and what was not

| | |
|---|---|
| The commands below, on a fresh copy of the project | tested |
| The server with SQLite, and with a real PostgreSQL 16 | tested, with restarts and crashes |
| The `Dockerfile` | built and run |
| A small host's limits (0.1 of a core, 512 MB) | measured with a container held to those limits |
| Render, Neon, or any other host on the internet | **not tested**: that needs your account. The settings follow their documentation |

## 1. On your own computer (two minutes)

Needs [Node.js](https://nodejs.org) 22.13 or newer.

```sh
npm ci
npm run server
```

Open `http://localhost:8080`, press **Multiplayer**, make an account. Others in the same house open
`http://<your computer's address>:8080` (on Windows `ipconfig` shows it, on a Mac `ipconfig getifaddr en0`).
Everything is kept in `data/blockbound.db`; copy that file while the server is stopped to back it up.

To let friends elsewhere in for an evening, Cloudflare's free quick tunnel needs no account. `npm run online` (or START-ONLINE
in the main folder) starts server and tunnel together. By hand:

```sh
cloudflared tunnel --url http://localhost:8080
```

It prints an address ending in `trycloudflare.com` that works until you stop it. It changes every time, Cloudflare means
it for trying things out, and accounts belong to your computer, not to the address. Set `PROXIES=1` when you use it.

This is also the option with the most power: an ordinary computer runs far more players than any free host.

## 2. On a free host: Render, with a free database at Neon

A free Render service has no disk that lasts, so the worlds go into a PostgreSQL database elsewhere.

1. **Database.** Make an account at [neon.com](https://neon.com) (no card), create a project, and copy its connection
   string. It starts with `postgresql://` and contains a password: **give it to nobody and never put it in a file of
   the project.**
2. **Server.** Make an account at [render.com](https://render.com) (no card), choose *New > Blueprint*, and pick this
   repository. Render reads `render.yaml` and asks for `DATABASE_URL`: paste the connection string there. That is the
   only place it belongs.
3. Wait for the build, then open the address Render shows (`https://...onrender.com`). The page and the server are at
   the same address, so there is nothing else to set.

### What the free tier really gives you

Limits as their pages gave them in December 2026 ([Render free](https://render.com/docs/free),
[Neon plans](https://neon.com/docs/introduction/plans)):

- **It sleeps.** After 15 minutes without a visitor the server stops, and the next one waits about a minute. The game
  says so while it waits. Worlds are saved before.
- **Little processor.** A tenth of a core. Measured in a container held to that (view of 4 chunks): two players walking
  about get the full 20 ticks a second on average, but with hitches of 0.2 to 0.4 seconds; four who all explore new land at
  once drag it down to 5. The first one to join waits about 6 seconds. Good for trying it with a friend, not for a crowd.
  `render.yaml` therefore allows four players and a short view.
- **512 MB of memory.** The start command and `THREADS=1` keep the server below that with the player numbers set in
  `render.yaml`.
- **5 GB of traffic a month.** A player walking about takes 10 to 12 KB a second, so that is around 120 hours of one player,
  or 30 hours of four.
- **Neon**: 1 GB of storage and 100 compute hours a month, plenty for a server that sleeps when nobody plays.
- Free offers change. Look at their pages before you rely on them.

### Other ways

- **Any machine with Docker**: `docker build -t blockbound . && docker run -p 8080:8080 -v blockbound:/data blockbound`
- **Oracle Cloud Always Free** gives a much stronger machine, but asks for a card when you sign up.
- **The page on one host, the server on another**: write the server's address into `<meta name="blockbound-server">` of the built `index.html` (`node cloudflare/site.mjs https://your-server.example` does), or build the page with `VITE_SERVER_URL=https://your-server.example npx vite build`,
  and set `ALLOWED_ORIGINS=https://your-page.example` on the server. Players can also type an address into
  *Multiplayer > Can't Connect > Server address*.
- The game as a Claude artifact is a page without a server. Single-player works there; its Multiplayer button
  cannot connect to any server, for such pages may not open connections to other sites. It says so.

Use **https** for anything on the internet: the hosts above do it for you. Without it, passwords travel unprotected.

## Settings

All by environment variable; none is needed on your own computer.

| Name | Usual | Meaning |
|---|---|---|
| `PORT`, `HOST` | 8080, every address | Where to listen |
| `DATABASE_URL` | none | A PostgreSQL database, `postgresql://...`. Secret |
| `DATA_FILE` | `data/blockbound.db` | The SQLite file, when there is no `DATABASE_URL` |
| `SITE_DIR` | `dist`, else `website` | The built page to serve |
| `PROXIES` | 0 | How many proxies stand before the server (1 at Render), to know visitors' real addresses for the limits. Too high, and visitors can make theirs up |
| `ALLOWED_ORIGINS` | any | Pages that may connect, separated by commas |
| `MAX_SERVERS` | 8 | Servers open at the same time |
| `MAX_PLAYERS` | 60 | Players in all |
| `MAX_VIEW` | 10 | So far, in chunks, every player gets their land in any case, and the game goes on in it. The strongest way to help a weak host |
| `FAR_VIEW` | 13 | So far a player can see at most (one less than this), if they ask for it. What lies beyond `MAX_VIEW` is only to be looked at, and is sent only while the server has time and room for it |
| `MAX_CHUNKS` | 600 | So many chunks loaded, all players and worlds together, and no more far land is; with a quarter more than that everybody goes back to `MAX_VIEW` |
| `MCC_MATCHES` | 3 (2 on a small host) | Minigame matches at the same time in one world of minigames |
| `MCC_BOTS` | 32 | Bots in those matches together. When there are fewer than a match wants, its sides are smaller. Where the host cannot keep up with so many, those far from every person move in fewer, longer steps until it can (`resting` in `/stats`); measured with a tenth of a processor: 32 bots at 19 to 20 steps a second after the first seconds of a match |
| `IDLE_SECONDS` | 60 | How long an empty server stays open |
| `CONNECTIONS_PER_IP` | 20 | From one address |
| `SIGNUPS_PER_HOUR` | 6 | New accounts from one address |
| `THREADS` | cores less one, 3 at most | Threads that make terrain |
| `COMPRESS` | 0 | `1`: a fifth less traffic, more work for the processor. Terrain is always sent packed |
| `STATS` | off | `1`: anyone can read measurements at `/stats`. Not for the internet |

`/health` answers whether the server is up, and where it saves: `database` (PostgreSQL) or `file` (SQLite). On a host whose disk
does not last, such as a free Render service, it must say `database`, or accounts and worlds are gone with every update.

## Keeping it

- **Stopping** (Ctrl+C, or the host's own way) saves everything first. While playing, worlds are saved every so often in one
  piece: if the machine dies, a world, its chests and its players go back together to the last save.
- **Updating**: stop, `git pull`, `npm ci`, `npm run server`. Players whose page is older are asked to reload.
- **Moving**: with SQLite, move the file. Between SQLite and PostgreSQL there is no converter yet.
- **You run it, you answer for it**: reports go to the owner of the server a player was on. Nobody watches over all of them. Only
  usernames, gamer tags, what people write about themselves, and hashed passwords are kept; no email, no real name.
