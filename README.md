# BLOCKBOUND

A voxel sandbox game for the browser, inspired by the Java Edition of
Minecraft. It is written in TypeScript and uses three.js on WebGL2. The project
is being built in stages (see [docs/ROADMAP.md](docs/ROADMAP.md)):

- **Stage 1, Core World:** the voxel engine, deterministic world generation,
  player movement and physics, breaking and placing blocks, a hotbar and
  inventory, saving to IndexedDB, menus and settings, and desktop and mobile
  controls.
- **Stage 2, Advanced World Generation & Exploration:** 1.18-style terrain
  (mountains, plateaus, valleys, coastlines, overhangs), 36 biomes with their
  own colours, trees and plants, caves and ravines, vanilla ore distribution,
  oceans, rivers, lakes and waterfalls, flowing water and lava, a sky and block
  light engine, rain, thunder and snow, 3D clouds, water that reflects the
  sky and glints in the sun, terrain that fades in instead of popping, and
  cave culling for fast rendering. Worlds made in Stage 1 keep their original
  terrain.
- **Stage 3, Survival:**
  - Blocks drop as items that bob, spin and fly to you when you walk over
    them. Items can be thrown, merge into stacks and are saved with the
    world.
  - Wood, stone, iron, gold and diamond tools wear out and break. Mining
    needs the right tool and tier.
  - A 2×2 crafting grid in the inventory and a 3×3 crafting table, with 43
    recipes.
  - Furnaces with 9 smelting recipes, fuel, live gauges and a lit glow.
  - Health, hunger and saturation following vanilla's FoodData.
  - Damage from falls, lava, fire, drowning, suffocation, cactus and the
    void.
  - Eating, death messages, a death screen and respawning.
  - Block-breaking, mining and eating particles, and a first-person hand and
    held item animated like vanilla.
- **After Stage 3 (survival gaps, done):**
  - Difficulty (Peaceful, Easy, Normal, Hard), chosen when creating a world
    and changeable in Options. It changes starvation, regeneration and fire.
  - Sneaking: a lower view, slow walking, no falling off edges, and placing
    against crafting tables and furnaces.
  - Fire: flint and steel, fire that spreads and burns wood, leaves and wool
    away, lava that sets things alight, burning items, and smoke and flame
    particles. Animated fire and lava textures.
  - A day and night cycle with vanilla timing: the sun, a moon with 8
    phases, stars, sunrise and sunset glow, darker nights and lightning bolts
    in thunderstorms.
  - Torches (standing and on walls) that light the night, and beds: sleeping
    at night skips to morning and sets your respawn point.
  - Sand and gravel fall when nothing holds them up.
  - Buckets (three iron ingots): scoop up water and lava and pour them out;
    a lava bucket is long-lasting furnace fuel.
  - Saplings drop from leaves and grow into trees; leaves cut off from their
    logs decay (leaves you place stay). Sugar cane and cactus grow.
  - Farming: till grass with a hoe, keep farmland watered, plant seeds from
    grass, harvest wheat and bake bread.
  - Sounds for footsteps, digging, placing, mining, eating, pickups, damage,
    falls, fire, lava, furnaces, buckets, rain and thunder. Each block uses
    its material's sound, at vanilla volumes, pitches and timings. Sounds
    fade with distance and pan with your facing, rain is quieter under a
    roof, everything is muffled underwater, and Options has a master volume
    slider.
  - The first-person hand matches Java Edition: how items are held, the
    swing, eating, the dip and recovery after each attack (sword, axe and
    other attack speeds, with the crosshair indicator), view bobbing, and
    the hurt and death camera tilt.
  - Mobs: pigs, cows, sheep and chickens graze, wander, panic when hit and
    follow you for their favourite food. Zombies, spiders and skeletons
    spawn in the dark and hunt you. Zombies raise their arms and swing,
    spiders climb walls and leap, and skeletons strafe and shoot arrows.
    Undead burn in daylight. Husks roam deserts and leave you hungry,
    strays haunt snowy plains with slowing arrows, drowned lurk in rivers
    and oceans and swim after you, and cave spiders poison. Zombies left
    under water turn into drowned, and husks into zombies. Mob stats, AI,
    spawning and despawning follow Java Edition; models, skins and sounds
    are this game's own.
  - Animal farming: feed two animals their breeding food (wheat for cows
    and sheep, carrots or potatoes for pigs, seeds for chickens) and they
    fall in love, find each other and have a baby that grows up in 20
    minutes (faster if you feed it). Dye sheep any of 16 colours; lambs mix
    their parents' wool colours. Throw eggs: one in eight hatches a chick.
  - Combat: attack strength, critical hits, sprint knockback, sword sweeps,
    loot (cooked when the mob burned), shearing, poison and hunger from bad
    food. Monsters keep you from sleeping.
  - Bows and arrows: draw to charge (with the zoom and pulling stages),
    arrows that arc, stick in blocks and can be picked up again.
  - Hardcore worlds: survival locked at Hard with one life and hardcore
    hearts. After "Game over!" you can only spectate, flying through blocks
    without touching anything.
- **Stage 4, Advanced Survival, World Interaction & Progression:**
  - Armor in leather, chainmail, iron, gold and diamond. Craft it, then put
    it on with a right click or through the armor slots in the inventory.
    It soaks up damage by Java Edition's rules, wears out with each hit and
    shows in the armor bar. The inventory shows a 3D model of you wearing
    it, turning to follow the mouse.
  - Repair: two damaged tools or armor pieces of the same kind in a
    crafting grid make one with their durability combined, plus 5%.
  - Bone meal (from bones) grows crops and saplings and makes grass,
    flowers and tall grass sprout.
  - Milk cows with a bucket. Drinking milk clears poison and hunger.
  - Logs lie on their side when placed against the side of a block.
  - On Hard, hurt zombies can call more zombies. Skeletons keep to the
    shade by day.
  - Burning and drowning have their own hurt sounds. The mouse wheel sets a
    spectator's flying speed. On phones and tablets, the game goes
    fullscreen in landscape where the browser allows it.
  - Reliability: no item can be duplicated or lost through clicks, shared
    furnaces or saving (tested with thousands of random actions), and items
    left in a crafting grid when quitting come back.
  - The creative inventory has armor slots, and new creative worlds start
    with an empty hotbar, as in Java Edition.
  - On graphics chips that allow fewer texture layers than the game has
    block textures, two textures share each layer, so the game still loads.
- **Stage 5:** 48 kinds of mob and their AI:
  breeding and baby animals, monster equipment and variants (husk, drowned,
  stray, cave spider), and the new land animals: wolf, cat, ocelot, parrot,
  fox, rabbit, goat, polar bear, panda, armadillo, frog, tadpole and bat;
  horses, donkeys, mules, skeleton horses, llamas and camels to ride, with
  saddles, armor, chests, leads, fences and name tags.
  And life in the water: fish, squid, dolphins, turtles with their eggs, and
  axolotls, over floors of seagrass. And bees, with nests on trees, hives,
  honey and honeycomb. And slimes, silverfish in infested stone, bogged and
  witches, with potions to drink and to throw. And villagers, who take up
  one of eleven trades at a work block, sleep in beds, farm, have children
  and trade; zombie villagers to cure; and the wandering trader with its
  llamas. Work blocks do their job for you too: smoker, blast furnace,
  barrel, composter, cauldron, stonecutter and grindstone.
  Doors, carrots, potatoes and sixteen dyes came with them. Test results and known gaps are in
  [docs/STAGE5_REPORT.md](docs/STAGE5_REPORT.md).
- **Stage 6, PvP Bot & Combat AI:** a mode of its own on the main menu. Pick
  a difficulty, one of three arenas and a kit, and fight a bot that has the
  same kit, body and rules as you: it sees only what is in front of it, reacts
  late like a person, and hits through the same combat code. Shields with
  Java's rules, an offhand, cobwebs and other players' bodies came with it.
  Results and known gaps are in [docs/STAGE6_REPORT.md](docs/STAGE6_REPORT.md).
- **Stage 6.5, Advanced Combat & Equipment:** crossbows that stay loaded,
  tripwire hooks, snowballs, and shields, arrows and eggs checked against the
  newest Java version. The bot uses all of it. Results are in
  [docs/STAGE6_5_REPORT.md](docs/STAGE6_5_REPORT.md).
- **Stage 7, XP, Enchanting & Brewing:** experience orbs and levels; the
  enchanting table with its bookshelves; 31 enchantments that do what their
  tooltips say; anvils, grindstones and brewing stands; every status effect,
  and potions to drink, throw and leave hanging in the air. Villagers sell
  enchanted goods, monsters wear them, and kits against the bot can have both.
  Results are in [docs/STAGE7_REPORT.md](docs/STAGE7_REPORT.md).
- **Skins**: draw your own straight onto the 3D character or on the flat picture, or bring one in
  as a PNG (64 x 64, wide or slim arms, old 64 x 32 ones too); it is seen in the hand, in the
  inventory and by everybody online, and follows your account to other devices
- **Stage 7.5, Online Multiplayer & Servers:** a server program that runs shared,
  saved worlds; accounts, public, private and password servers with roles, kicks
  and bans, a server browser, friends, parties, invitations, chat, and practice
  arenas for players against each other, on computers and phones together. It needs
  the server running somewhere: see [CLOUDFLARE.md](CLOUDFLARE.md) for the short way and
  [docs/HOSTING.md](docs/HOSTING.md) for others. Results are in
  [docs/STAGE7_5_REPORT.md](docs/STAGE7_5_REPORT.md).
- **Stage 8, The Nether:** a dimension of its own behind obsidian portals: five
  biomes over a sea of lava, fossils, fortresses and four kinds of bastions with
  loot and spawners, eleven kinds of mobs, bartering, quartz, ancient debris and
  netherite at the smithing table, respawn anchors, explosions, magma and soul
  fire. It works alone and online, with players in both worlds at once. Results
  are in [docs/STAGE8_REPORT.md](docs/STAGE8_REPORT.md).
- **Stage 8.5, Nether Completion & Sound:** signs, shelves, lanterns, campfires,
  banners, armor trims, spears, fishing, happy ghasts, phantoms, ruined portals and
  more; then all sounds replaced by recordings: 907 of them, a voice for every
  mob, five Nether atmospheres, music, and a volume slider for each kind. Also key binds,
  superflat worlds, coordinates, and Sneak and Sprint held or switched on. Results are in
  [Part 1](docs/STAGE8_5_PART1_REPORT.md) and [Part 2](docs/STAGE8_5_PART2_REPORT.md).
- **Stage 8.6, Wildlife Expansion & Deep Caves:** thirteen wild animals, each with its own
  temper, family and young, and its health over its head; a motor boat, an iron expedition boat
  and a submarine; the Overworld down to y -64 with deepslate and giant caves; and controllers
  for play, menus and boats. Results are in [docs/STAGE8_6_REPORT.md](docs/STAGE8_6_REPORT.md).
- **Update 8.7, Smoother Online Play, Clips and Animal Fights:** quicker joining and
  less lag on small servers, mounts and boats that answer at once, faster pictures,
  clips of the last 16 seconds to 5 minutes, Fullbright, mouse buttons as keys, spears
  in PvP kits; three times the animals, and wild ones fight their rivals, mend after a meal and leave meat of
  their own. Results in [docs/STAGE8_7_REPORT.md](docs/STAGE8_7_REPORT.md).
- **Stage 9, Redstone, Commands and Automation:** a signal engine with Java's timing: dust,
  torches, levers, buttons, plates, repeaters, comparators, observers, targets, daylight
  detectors, tripwire, lamps, note blocks and TNT; pistons that move blocks and people, slime and
  honey; hoppers, dispensers and droppers; four kinds of rails and six minecarts; about forty
  commands with colours, suggestions and Tab; three kinds of command blocks; pages in the
  creative inventory. In the same update: Lifesteal and Hardcore servers, team fights against bots,
  Shield Training, a recipe book, and online play that hides the way to the server.
  Results in [docs/STAGE9_REPORT.md](docs/STAGE9_REPORT.md).
- **Stage 10, Structures, Dungeons and Exploration:** five kinds of villages whose people work, trade and
  sleep; outposts, mansions, pyramids, jungle temples, witch huts, igloos, ocean monuments, wrecks, ruins and
  buried treasure; mineshafts, dungeons, vaults, strongholds, ancient cities with the warden, and
  trial chambers with the breeze; loot, treasure and explorer maps, brushes; the mace, wind charges and
  attribute swapping. Worlds from before keep what they have and get the new things in new land.
  Results in [docs/STAGE10_REPORT.md](docs/STAGE10_REPORT.md).
- **Stage 11, The End:** a dimension of its own behind the strongholds' portals, with the main island, the
  void and the outer islands; the Ender Dragon with her crystals, breath, boss bar and return; gateways, End cities
  and ships, shulkers and shulker boxes, chorus and purpur; elytra and fireworks on keyboard,
  touch and controller. In the same update: mace training, an immortal bot, totems in kits.
  Results in [docs/STAGE11_REPORT.md](docs/STAGE11_REPORT.md).
- **Stage 12, New Land and Caves:** new worlds have the shape, climate and all 68 biomes of the newest Java Edition, up to
  y 320 and down to y −64: lush, dripstone, sulfur and ice caves, the deep dark, amethyst geodes, coral reefs, icebergs,
  five new kinds of wood; creepers, the Wither, the warden's calibrated sensors, sulfur cubes, copper golems, sniffers,
  nautiluses and more; tipped arrows and every potion of Java's; copper tools and armor; six new wild animals. Worlds from before keep
  their land. What of Java is still missing is listed in [docs/PARITY.md](docs/PARITY.md).
  Results in [docs/STAGE12_REPORT.md](docs/STAGE12_REPORT.md).
- **Bots that play along:** up to three companions in a world of your own, in Survival, Creative or Hardcore, with the
  names you give them. See "Bots in your world" below. Results in [docs/BOTS_REPORT.md](docs/BOTS_REPORT.md).

BLOCKBOUND is an independent project. It is not affiliated with Mojang or
Microsoft. All textures are painted procedurally at startup: there are no image
files. Sounds and music are made from recordings whose licences allow it (CC0,
CC BY and MIT), none of them Minecraft's; their authors are named in
[docs/AUDIO_CREDITS.md](docs/AUDIO_CREDITS.md) and in the game, under Options >
Music & Sounds > Sound Credits.

## Running

```bash
npm install
npm run dev          # dev server at http://localhost:5173
npm run build        # production build in dist/ (static, works from any path)
npm run preview      # serve the production build at http://localhost:4173
npm run server       # build everything and start the multiplayer server with the page at http://localhost:8080
npm run online       # the same for the internet, through a Cloudflare Tunnel (see CLOUDFLARE.md)
npm run website      # the page alone in website/, to upload to Cloudflare
```

Requirements: a browser with WebGL2 (any current Chrome, Edge, Firefox or
Safari). Worlds are saved in IndexedDB; where a browser blocks it (some
embedded or private views), the game still runs and says on the title screen
that worlds last only until the page closes.

## Testing

```bash
npm run typecheck    # tsc --noEmit
npm test             # Vitest unit tests (world gen, light, fluids, simulation, physics, mesher, server, storage, ...)
npm run test:e2e     # Playwright browser tests (desktop and mobile), builds and serves dist/ first
npm run test:all
```

The Playwright config uses the Chromium at `/opt/pw-browsers/chromium` if it
exists. Set `CHROMIUM_PATH` to use another one. Rendering runs on SwiftShader
when no GPU is available.

## Controls

### Desktop

Every key and mouse button below can be changed under Options > Key Binds.

| Action | Key |
| --- | --- |
| Move | W A S D |
| Look | Mouse (click the game to capture the pointer) |
| Jump | Space |
| Fly (creative) | Double-tap Space. Space rises, C descends |
| Sprint | Left Ctrl, or double-tap W. Options > Sprint: hold the key, or press it to switch on and off |
| Sneak | Left Shift. Options > Sneak: hold, or press to switch on and off |
| Break block | Left click (hold). Clicking a fire puts it out |
| Place block / use | Right click: places the held block, opens a crafting table or furnace, sleeps in a bed, lights a fire with flint and steel, puts on armor, uses bone meal, milks a cow with a bucket, or eats and drinks (hold) |
| Raise a shield | Right click (hold), from either hand |
| Crossbow | Hold right click until it is drawn, let go to load, click to shoot |
| Swap hands | F |
| Drop item | Q (one), Ctrl+Q (whole stack) |
| Pick block | Middle click |
| Hotbar | 1 to 9, or the mouse wheel (as a spectator the wheel sets flying speed). Options > Mouse & Touch makes the wheel slower, faster or turns it off |
| Inventory | E (armor slots and 2×2 crafting grid; shift-click moves stacks and puts armor on, right click splits, clicking outside the window throws) |
| Recipe book | The green book beside a crafting grid: what you can make is on plain slots, what you cannot on red ones. Click lays a recipe out, Shift+click as many as there are, right click shows other ways to make it |
| Chat and commands | T or Enter; / starts a command. Tab puts in what is proposed (without a slash it lists the players online), the arrows choose, Esc closes the list |
| Pause | Esc (in bed: gets you up) |
| Fullscreen | F11, or Options |
| Coordinates | Top left; Options > Coordinates turns them off |
| Tilt when hurt | Options > Damage Tilt, down to off |
| Smoother on slow devices | Options > Dynamic Resolution (on): the picture gets coarser when the graphics card cannot keep up, and sharp again when it can |
| Debug overlay | F3 (shows biome, light, weather, culling and memory, the game's own work per picture, the picture's size and the graphics card in use) |

### Mobile and tablet (landscape)

| Action | Control |
| --- | --- |
| Move | D-pad, bottom left: ▲ ▼ ◀ ▶ (slide your thumb between them; while walking forward, two diagonal buttons appear above ▲) |
| Look | Drag anywhere off the buttons (split controls: actions aim at the crosshair) |
| Place block / use | Tap (opens crafting tables and furnaces, sleeps in beds) |
| Break block | Hold (a tap with an empty hand also breaks) |
| Eat, drink, draw a bow, raise a shield | Hold the item button above Jump (eating also works by holding the screen) |
| Crossbow | Hold the item button to load, tap it or the screen to shoot |
| Throw a potion, egg or snowball | Tap the item button |
| Swap hands | Tap the offhand slot beside the hotbar |
| Drop a stack | Long-press its hotbar slot |
| Right click in inventories | Long-press a slot (splits a stack or places one item) |
| Jump / fly up | △ button, bottom right (double-tap to toggle flight in creative) |
| Sprint | Double-tap ▲ and keep holding it |
| Sneak | Middle of the D-pad: tap to switch on and off, or hold it, as set under Options > Sneak |
| Descend while flying | Hold the middle of the D-pad (▼ while flying) |
| Button size | Options → Mouse & Touch Settings → Button Size (60–160%) |
| Hotbar | Tap a slot |
| Inventory | ⋯ button beside the hotbar |
| Pause | II button (top right) |

World type: Default, or Superflat (four layers, plains everywhere), chosen when a
world or an online server is created.

Touch controls switch on automatically on touch devices. You can force them on
or off under Options → Mouse & Touch → Touch Controls.

### Controller

Any controller the browser knows as a standard one (Xbox, PlayStation and the like). Plug it in and press a button.

| Action | Button |
| --- | --- |
| Move / look | Left stick / right stick (speed under Options > Mouse & Touch) |
| Jump, fly up / sneak | A / B; right stick pressed switches Sneak on and off, left stick pressed sprints |
| Attack, break / use, place | Right trigger / left trigger |
| Hotbar / inventory / swap hands | Bumpers / Y / X |
| Drop / pick block / player list / chat | Direction pad down / left / up / right |
| Pause | Start |
| Menus | Left stick moves a pointer, direction pad jumps from button to button, A presses, X is a right click, Y a shift-click, B goes back, right stick scrolls |

### Boats

Right click (tap, left trigger) one to get in, Sneak (✕ on a touch screen, B on a controller) to get out.

| Action | Keys | Touch | Controller |
| --- | --- | --- | --- |
| Ahead, astern, steer | W S A D | D-pad | Left stick |
| Submarine up / down | Space / C | △ / ▽ | A / X |
| Cargo | E | ⋯ | Y |

## Game modes

- **Survival**:
  - Blocks take real time to break (vanilla hardness and tool formula) and
    drop as items. Blocks that need a tool, such as stone and ores, drop
    nothing without the right one.
  - You have health, hunger and air. Taking damage, starving and falling
    work like Java Edition at the world's difficulty.
  - When you die, your items scatter, and you respawn at the bed you last
    used, or at the world spawn if it is gone.
  - Bedrock cannot be broken.
- **Hardcore**: survival locked to Hard with one life. After dying you can
  only spectate the world.
- **Creative**: blocks break instantly, you have unlimited blocks, you can fly,
  and the inventory shows every block, on pages by kind and with a search box.
- **Commands**: in a world of your own they work if it was made with *Allow Commands* on
  (Creative worlds are) or after switching them on in the game's Options; `/help` lists them. Online the owner and those with
  *Commands: yes* may use them, and the owner sets for every command who may (Server > Commands).
  Everyone may use `/help`, `/me`, `/msg` and the like.
- **Command blocks** can be placed, opened and broken only in Creative by someone who may use commands. An owner can switch
  them off for a server.

- **Bots in your world** (single-player):
  - **Create World > Bots: None / 1 / 2 / 3** and a name for each. Later: the game menu's **Bots** (add, rename, send away).
  - Open the chat and write as you would to a friend. With several, start with a name (`Max, get 20 iron`) or `everyone`;
    without a name whoever is free does it. Several things in one go work: `get wood and then build a house`.
  - They follow, stay, come, guard a place or you, and fight; get, mine, chop, craft, smelt, cook, hunt, farm, breed,
    store, give and share; put up light, sleep, explore, dig tunnels and holes, clear ground; get themselves better gear;
    and build: house, mansion, castle, tower, lighthouse, barn, pen, farm, wall, bridge, road, pool, pyramid and more,
    `big` or `small` and of what you say (`build a big castle out of deepslate`). `undo` takes the last one away again.
  - They speak up themselves: ask for what they are missing, call for help in a fight, warn you, and suggest things to do.
  - They are players like you: same speed, reach, hunger and damage, and nothing out of thin air (in Creative they have
    everything, as you do). If one dies in Survival it comes back and fetches its things; in Hardcore it is gone.
  - They understand a set of orders in many wordings, not everything one can say. When they do not get it they say so.

- **PvP Bot** (its own entry on the main menu, no world is saved):
  - Easy, Normal, Hard and Expert differ in how the bot sees, aims and
    decides, never in its health or damage.
  - Every button on the setup screen cycles; right click goes back one. The
    bot always gets your kit. **Edit Kit** lays yours out for every round.
    On a PvP server it is in the game menu, for everyone; its owner and
    administrators change what is in the kit there too.
  - **Teams:** 1v1, 1v2, 1v3, 2v1, 2v2, 2v3, 3v1, 3v2 or 3v3. You are always on
    the left side; the others on it are bots of the same level with blue names.
    Nobody can hurt their own side. A side is out when all of it has fallen;
    if you fall first, you watch the rest from the air.
  - First to 1, 3, 5 or 10 rounds. Before each one the arena, all kits and
    all fighters are put back exactly as they were.
  - The arena cannot be dug, burned or left. What you place can be removed.

- **Online servers** can also be:
  - **Lifesteal**: kill a player and one of their hearts is yours. Everyone
    starts with 10, the most is 20. Dying any other way costs nothing. At 0
    you are banned until the owner lets you back in, with 10 again. (Owners
    look on instead, and can set themselves back.)
  - **Hardcore**: Hard, one life, then only watching.
  - and in every mode but PvP Practice: a **border** (2000: nobody gets past
    2000 blocks from the middle, at any height and in every dimension) and
    **Combat Logging: Deadly** (for 15 seconds after a hit between players,
    whoever leaves dies there), and **Elytra in Combat: Not Allowed** (wings
    stay shut in a fight between players and for 30 seconds after it).
- **On the screen** (each can be hidden under Options): how long potion effects
  last, the durability of your armor on the left, the combat timer on the right.
  **Low Fire** makes the flames small when you burn.

## Project layout

```
src/
  main.ts                 entry: capability checks, boots App
  game/                   App shell (menus, lifecycle), Game session, settings, protocol
  server/                 GameServer (authoritative rules), WorldSim (fluids, random ticks, weather),
                          entities (dropped items, falling blocks, arrows), blockEntities (furnaces), menus, PlayerStats
server/mobs/            mobs, goals (AI), pathfinding, monsters, natural spawning
mobs/defs.ts            mob types and stats shared by server and client
  world/                  blocks, biomes, chunks, World, light engine, fluids, survival rules,
                          scheduled ticks, ChunkManager, workers
  world/gen/              climate, terrain, caves, ores, trees and vegetation (generator v2; v1 in legacy/);
                          nether/ (land, features, fortresses and bastions)
  engine/                 renderer, chunk meshing, cave culling, weather, shaders, procedural textures,
                          item models, dropped items, particles, first-person hand,
                          mobs/ (mob models, GPU-skinned mob and arrow renderers)
  player/physics.ts       movement and collision (20 TPS, vanilla constants)
  pvp/                    arenas, kits, the course of a match
  bot/                    the PvP bot: its client, senses, ways round things, tactics and skill levels
  interaction/            raycast, break timing, interaction controller
  audio/                  sound engine, voices, block sounds, ambience, music; bank/ and music/ hold the recordings
  inventory/              items, tools, food, recipes and the inventory model
  input/                  input abstraction, keyboard and mouse, touch
  save/                   IndexedDB storage, chunk codec
  ui/                     HUD (hearts, hunger, air), inventory/crafting/furnace screens, death screen, menus, icons
tests/unit/               Vitest
tests/e2e/                Playwright: one spec for each group of systems, and `*.mobile` ones for touch
tools/sounds/             builds the sound banks from the recordings
tools/                    world analysis scripts (biome finder, world statistics, leak checks)
docs/ARCHITECTURE.md      how the systems fit together
docs/ROADMAP.md           stages and progress
```

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how the engine, saving,
the protocol and the extension points work, and lists the known limitations.
