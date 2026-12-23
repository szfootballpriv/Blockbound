# BLOCKBOUND on your Cloudflare address

Cloudflare can show the game's page, but not run the program that keeps worlds, accounts, friends and messages. That
program runs on **your own computer**, and a **Cloudflare Tunnel** (free) connects your address to it. Nobody sees your
home address, and nothing has to be opened in your router.

This ZIP has everything ready. You only need [Node.js](https://nodejs.org) (22.13 or newer) installed.

## Try it first (no account, one minute)

1. Unpack the ZIP.
2. Open **START-ONLINE.bat** (Windows), **START-ONLINE.command** (Mac), or run `sh START-ONLINE.sh` (Linux).
3. When it asks for a token, just press **Enter**.

It shows an address ending in `trycloudflare.com`. Open it, send it to a friend, play. The address changes each time.

(Mac: if it will not open, right-click the file and choose *Open*. Windows: if it warns about an unknown file, choose
*More info > Run anyway*.)

## With your own address

You need your domain on Cloudflare. Say it is `example.com`; the game will be at `play.example.com`.

1. In Cloudflare's dashboard go to **Networking > Tunnels > Create Tunnel** and give it a name.
2. It shows an install command with a long text that begins with `eyJ`. **Do not run the command**, only copy it.
   Run `node cloudflare/start.mjs --setup` in this folder (or open START-ONLINE, if this is the first time), paste it,
   and type your address: `play.example.com`.
3. Back in the dashboard, open the tunnel, **Routes > Add route > Published application**: subdomain `play`, your domain,
   and as service URL `http://localhost:8080`.

The window says *Checked: the address leads to this server* when it all fits together. From then on, opening
START-ONLINE is all there is to do.

**The token is a password.** Whoever has it can answer at your address. It stays in `data/cloudflare.json` on your
computer. Do not send that file, or the `data` folder, to anyone.

## Your page, always up (optional)

With the steps above, page and multiplayer are there while your computer is on. If the page itself should always be up
(single-player and the PvP bot need no server), let Cloudflare show it, for example at `example.com`:

1. Do the steps above first. They also write your server's address into the folder `website`.
   (By hand: `node cloudflare/site.mjs play.example.com`.)
2. In the dashboard: **Workers & Pages > Create application**, look for **Drag and drop your files** (Pages), and drop
   the folder `website` there.
3. Give the new project your domain under **Custom domains**.

Rather from GitHub? Connect the repository there instead: build command `npm run website`, folder `website`, and a
variable `VITE_SERVER_URL` with `https://play.example.com`. (`wrangler.jsonc` is there for a Worker with static files.)

When your computer is off, *Multiplayer* says that the server cannot be reached, and everything else works.
After an update of the game, upload `website` again: page and server have to be of the same version.

## What players can do

Make accounts, add friends, write to them even while they are away, invite them, form parties, and make, change, stop and
delete servers of their own, each with its world, rules, password, administrators and bans. All of it is in *Multiplayer*.

## Good to know

- **Keep the window open** while people play. Ctrl+C or closing it saves everything first. If the computer dies,
  the worlds go back to the last save, at most about half a minute.
- **Backup**: with the window closed, copy the folder `data`.
- **A new version**: unpack the new ZIP and move your `data` folder into it.
- Another port: set `PORT`, and use the same one in the tunnel's service URL. All other settings are in `docs/HOSTING.md`.
- Something does not work? `data/cloudflared.log` has what Cloudflare's program said.

## What was tested

The starter, with a stand-in for Cloudflare's program: accounts, a world and messages through it, restarts, a tunnel that
falls over, a wrong token, and a page at one address with its server at another. **Not tested: Cloudflare itself**, for that needs
your account, and the double-click starters on a real Windows PC or Mac. The steps in the dashboard follow
[Cloudflare's own guide](https://developers.cloudflare.com/tunnel/get-started/) as of December 2026; names of buttons may change.
