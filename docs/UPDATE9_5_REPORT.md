# Update 9.5

Compared with the live version (Update 9.3).

## New

- **Gallery** (main menu and pause menu): your clips are kept inside BLOCKBOUND, to watch, rename, delete and share (AirDrop, Photos and so on, where the browser can share files; otherwise they are downloaded). Clips live in the browser: clearing website data deletes them.
- **Mods**: one screen with switches for Low Fire, Fullbright, Armor Durability, potion times, coordinates, FPS, waypoints, the combat timer and clips.
- **Waypoints**: save places with a name and a colour; signs with the distance and beams of light in the world; the place of your last death by itself; on servers they can be shared.

## Repaired

- **Skins online:** a friend's game asked for your skin once and gave up when the server was too busy to answer. Now it asks again until it has it, and sending yours is repeated too. "Others' Skins" counts at once, also for players who are there already. (This is the likely cause of "my friend can't see my skin", found by reading and imitating; the live server could not be looked into.)
- **Caves:** monsters no longer gang up. At most two of a kind come at once and only few near one player. In a test walk the biggest gang went from 13 to 3. Nights above ground are as before. Dark mob farms below sea level get slower through this.
- **Skeletons, strays, bogged:** they shoot more slowly, less precisely and do about a third less damage; skeletons and strays have 15 health instead of 20.
- **Render Distance online:** the free server held everybody to 4 chunks and the slider did not say so. Now it goes up to 11 there: the first 4 always come, what lies farther off comes bit by bit while the server has time and memory for it, and the haze draws back as it arrives. Far land is only to be looked at (nothing grows or walks there), so it costs little. The slider says when a server allows less than you ask for.
- **Hitting a friend:** they no longer sink into the floor or a wall on your screen, and no longer snap back.
- **Bisons** (and whatever hits and throws in one): you are not put back any more after being thrown.
- **No animals** in the arenas of Bot PvP.
- **Lag on the small free server:** new land is made in small bites and animals far away have fewer turns. Held to a tenth of a processor, with two players exploring, it made 11.6 updates a second instead of 3.8. That is better, not perfect: 20 would be full speed.

## Tests

- **Rules and network tests** (complete run, after the last change to the game): 2081 of 2082 passed. The one that failed expected the old view limit; the test was corrected and passes (that file run by itself).
- **Browser tests:** all 67 parts passed once each on this update before the Render Distance change (42 of them before the last fixes to skins and hitting friends). After it, the 12 parts it touches and a new one for Render Distance were run again and passed; the other 55 were not run again.
- **Type checks** of the game, the server and the tests, and both builds: clean.

Browser tests ran in headless Chromium without a graphics card; no real phone, no Safari and no real AirDrop were tried.

## Files

76 files changed. New: `src/clips/Gallery.ts`, `src/ui/GalleryMenu.ts`, `src/ui/Mods.ts`, the waypoint files, `src/world/gen/breath.ts`, and tests for all of it. The rest are changes in place; no feature was taken out.
