# Stage 10: Structures, Dungeons and Exploration

**Read this first.** All browser tests ran in headless Chromium on a computer without a graphics card. They show that things work and what is on the screen;
they say nothing about the frame rate on your own devices. No real phone and no real controller was used: both were imitated. I cannot hear, so sounds were
checked for being there and being played, not for how they sound. All layouts are our own: like Java's in kind, size and contents, not copied block for block.

## 1. The structures, and where they are

Every place follows from the world's seed alone. "One in" is the size of the field, in chunks of 16 blocks, in which there is at most one.

| Structure | Where | One in | What is there |
| --- | --- | --- | --- |
| Village: plains, desert, savanna, taiga, snowy | Plains, sunflower plains, meadow, desert, savanna, taiga, snowy plains | 34 | Five peoples with their own houses, workplaces, farms, paths, lamps, a meeting place with a bell; villagers, iron golem, cats, animals |
| Pillager outpost | Open land and mountains, never near a village | 32, a fifth of them | Watchtower with a chest, tents, cages, one with an iron golem, pillagers with a captain |
| Woodland mansion | Dark forest | 80 | Three floors of different rooms, hidden rooms; vindicators, evokers, vexes |
| Desert pyramid | Desert | 32 | Four chests over a pressure plate with TNT; suspicious sand |
| Jungle temple | Jungle, bamboo jungle | 32 | Tripwires with arrow dispensers, a riddle of three levers, a hidden chest |
| Witch hut | Swamp | 32 | A witch and her black cat |
| Igloo | Snowy land | 32 | Half of them with a cellar: a villager and a zombie villager with what heals it |
| Ocean monument | Deep oceans | 32 | Rooms, sponge, gold; guardians and three elder guardians |
| Shipwreck | Oceans, beaches | 24 | Whole and broken ones, upright and on their side; supplies, treasure, a treasure map |
| Ocean ruins | Oceans | 20 | Warm ones of sandstone, cold ones of stone; drowned, suspicious sand and gravel |
| Buried treasure | Beaches | 1 in 100 chunks | A chest under the sand, with a heart of the sea |
| Ruined portals | As before | as before | As before |
| Trail ruins | Taiga, snowy taiga, birch forest, jungle | 34 | A buried street with suspicious gravel |
| Mineshaft | Everywhere under the ground | 1 in 250 chunks | Tunnels, stairs, big rooms, rails, chests in carts, cave spider spawners |
| Dungeon | Caves at every height, also far below y 0 | 1 in 8 chunks | A spawner (zombie, skeleton or spider) and up to two chests |
| Treasure vault (our own) | Underground | 14 | Treasure rooms behind a danger or a riddle |
| Fossil | Desert, swamp | 8 | Bones, with coal or diamonds |
| Stronghold | 128 of them in rings round the origin, as in Java | | Corridors, library, prison, fountain, the room with the End portal's frame |
| Ancient city | Under mountains and forests, y −60 to −17 | 24 | Streets, halls, the great frame; sculk, sensors, shriekers, the warden; Swift Sneak and echo shards |
| Trial chambers | Everywhere, y −50 to −19 | 34 | Halls, corridors, trial spawners, vaults, the breeze |

No two of them overlap: where they would, the rarer one stays. Buildings stand on the ground, with foundations under them, and trees keep away. A chunk can be made first, last or in another worker: the result is the same.
`/locate structure` knows them all.

## 2. Dungeons and spawners

Spawners wake up when a player is within 16 blocks, hold at most 6 of their kind near them, keep their mob and time when saved, do nothing in Peaceful, and turn for everybody who is near.
Traps and riddles that work with real redstone: the arrow corridor and the lever riddle of the jungle temple, the plate under the pyramid, and the vaults' darts, pits and hidden doors.

## 3. Trial chambers

- **Trial spawners** notice players within 14 blocks, count them, and bring more mobs for more players. When all are beaten each player gets one reward, then the spawner rests for half an hour.
- **Vaults** open for a trial key, once for each player; everybody gets their own loot.
- **Ominous trials:** with Bad Omen from an outpost's captain the trial gets harder, things fall from above, and the ominous vaults open for ominous keys.
- **The breeze** jumps about and shoots wind that also opens doors and flips levers. **Wind charges** can be thrown, and shot by dispensers. **The mace** hits harder the farther you fall, and takes the fall's damage away.
- **Limit for maces on servers** (from your Lifesteal message): the owner sets how many can ever be made.

### Mace, spear and wind in fights

- **All enchantments of both:** the mace takes Density, Breach, Wind Burst, Smite, Bane of Arthropods, Fire Aspect, Unbreaking and Mending; the spear Lunge, Sharpness, Smite, Bane of Arthropods, Fire Aspect, Knockback, Looting, Unbreaking and Mending. The lists and numbers are those of the newest version's data.
- **Wind Burst** throws you up with Java's force (1.2, 1.75 and 2.2 blocks a tick for the three levels), so one smash leads to the next.
- **Attribute swapping** works as in Java, for every weapon: change and strike in the same moment (one tick, a twentieth of a second), and the blow has the damage and the speed of the weapon before with the enchantments, the smash or the lunge of the new one. Breach on a sword's blow, an axe's damage in a smash, an instant lunge with the spear. Change earlier than that and the arm begins anew.
- **PvP kits** (Bot PvP and arenas on servers): Mace (Density, Breach or both) and Wind Charges (16, 32, 64), and a ready-made kit "Mace". The bot goes up on wind charges and dives at you, hits a raised shield with the axe first, and from Hard on swaps and lunges too.

### The bot, pearls and clips (asked for on the way)

- **More critical hits:** the bot jumps into its blows much more often, on every level. Share of its blows that are critical with the Sword kit, over ten fights each: Normal 8% before, 21% now; Hard 20%, now 40 to 50%; Expert 30 to 35%, now 55 to 60%. The harder level still wins every time against the one below.
- **Ender pearls in kits:** none, 4, 8, 16, 32 or 64, for Bot PvP and arenas. They keep the motion you had, so they work together with a wind charge as in Java. The bot uses them to close in and to get away.
- **Clips have the game's sound** in every browser that can record them. Safari before version 26 cannot encode sound by itself; there the browser's own recorder is used. No Safari was at hand: that way was tried in Chromium with the usual one taken away. Both ways were tested in a browser: bells rung in the game are heard in the saved film at the moment they rang.
- **Online, a wind charge lifts you the moment it bursts**, not when the server has answered.

## 4. Villagers and golems

Villagers live by the clock: they work, meet at the bell, and sleep in beds of their own. In the tests all of a village had a bed and slept at night, and took jobs by themselves in the morning. Iron golems guard them; a bell rings them home; at night zombies may besiege a village.
Trading, breeding and farming are the ones from Stage 5, not replaced. New: the cartographer, with explorer maps.
Some houses have beds upstairs, so our villagers know how to climb ladders (in Java they do not); zombies do not.

## 5. Loot

62 tables, one or more for each structure, with the newest version's numbers: food, ores, gear with enchantments, potions, music discs, armor trims, banner patterns, maps, pottery sherds.
A chest's contents come from the world's seed. They are made once, when it is first opened or broken, and saved from then on, so nothing fills up again, and two players share what is in it. Fortress and bastion loot is as it was.

## 6. Exploring

- **Maps** are drawn while you walk, show players, can be copied, made bigger and locked at the cartography table, and are the same for everybody who holds one.
- **Treasure maps** from shipwrecks and ocean ruins lead to buried treasure; **explorer maps** from cartographers to villages, jungle temples, witch huts, monuments, mansions and trial chambers.
- **Archaeology:** a brush gets things out of suspicious sand and gravel.
- **The air of a place:** mansions, strongholds, mineshafts, temples, monuments and ancient cities have quiet sounds of their own. The deep city goes dark when a shrieker calls.

## 7. Multiplayer, saving, old worlds

- The server decides about everything: loot, trials, vaults, maps, villagers, sculk. The page only shows it.
- **Old worlds keep everything that is there.** New structures come only in land nobody has been to, and never cut in two at the edge of the known land. Old servers the same.

### Under the ground

Everything below fits into the caves, ravines and deepslate of Stage 8.6, down to y −60. Tunnels of mineshafts cross caves on wooden bridges; dungeons open into caves; ancient cities and trial chambers push the caves aside, so that no lake runs into them. Ores, giant caves and their lakes are as they were.

## 8. Looks

New blocks, items and mobs have textures, models and pictures of our own: pillager, vindicator, evoker, vex, iron golem, guardian, elder guardian, warden, breeze; copper in all ages, prismarine, sculk, tuff bricks, trial spawner and vault, and many more. All 18 armor trims now have their own pattern.

## 9. Faults found by the tests, and mended

- A far flight over an ocean monument stopped the game with an error: tens of thousands of blocks of water were looked at in one moment. Now only water that can really flow is looked at. For nine kinds of structures it was checked that the end is the same, block for block.
- Villagers with a bed upstairs stood all night in front of the ladder.
- A spectator inside rock saw nothing of the caves around. Now it is as in Java.
- The set-up screen of Bot PvP had grown too tall for a screen.

