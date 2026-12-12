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

BLOCKBOUND is an independent project. It is not affiliated with Mojang or
Microsoft, and all textures are painted procedurally at startup.

## Running

```bash
npm install
npm run dev          # dev server at http://localhost:5173
npm run build        # production build in dist/ (static, works from any path)
npm run preview      # serve the production build at http://localhost:4173
```

Requirements: a browser with WebGL2 and IndexedDB (any current Chrome, Edge,
Firefox or Safari).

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

| Action | Key |
| --- | --- |
| Move | W A S D |
| Look | Mouse (click the game to capture the pointer) |
| Jump | Space |
| Fly (creative) | Double-tap Space. Space rises, C descends |
| Sprint | Left Shift, or double-tap W |
| Break block | Left click (hold) |
| Place block | Right click |
| Pick block | Middle click |
| Hotbar | 1 to 9, or the mouse wheel |
| Inventory | E |
| Pause | Esc |
| Debug overlay | F3 (shows biome, light, weather, culling and memory) |

### Mobile and tablet (landscape)

| Action | Control |
| --- | --- |
| Move | Drag anywhere on the left half (floating joystick) |
| Look | Drag on the right half |
| Place block | Tap |
| Break block | Hold (a tap with an empty hand also breaks) |
| Jump / fly | ▲ button (double-tap to toggle flight in creative) |
| Sprint | » button (toggles) |
| Descend while flying | ▼ button (shown only while flying) |
| Hotbar | Tap a slot |
| Inventory | ⋯ button beside the hotbar |
| Pause | II button (top right) |

Touch controls switch on automatically on touch devices. You can force them on
or off under Options → Mouse & Touch → Touch Controls.

## Game modes

- **Survival**: blocks take real time to break (vanilla hardness formula), and
  breaking drops the block into your inventory. Blocks that need a tool (stone,
  cobblestone, bricks and so on) drop nothing until tools are added in a later
  stage. Bedrock cannot be broken.
- **Creative**: blocks break instantly, you have unlimited blocks, you can fly,
  and the inventory shows every block, with a search box.

## Project layout

```
src/
  main.ts                 entry: capability checks, boots App
  game/                   App shell (menus, lifecycle), Game session, settings, protocol
  server/                 GameServer (authoritative rules) and WorldSim (fluids, random ticks, weather)
  world/                  blocks, biomes, chunks, World, light engine, fluids, survival rules,
                          scheduled ticks, ChunkManager, workers
  world/gen/              climate, terrain, caves, ores, trees and vegetation (generator v2; v1 in legacy/)
  engine/                 renderer, chunk meshing, cave culling, weather, shaders, procedural textures
  player/physics.ts       movement and collision (20 TPS, vanilla constants)
  interaction/            raycast, break timing, interaction controller
  inventory/              items and inventory model
  input/                  input abstraction, keyboard and mouse, touch
  save/                   IndexedDB storage, chunk codec
  ui/                     HUD, inventory screen, menus, item icons
tests/unit/               Vitest
tests/e2e/                Playwright (desktop.spec.ts, stage2.spec.ts, mobile.spec.ts)
tools/                    world analysis scripts (biome finder, world statistics, leak checks)
docs/ARCHITECTURE.md      how the systems fit together
docs/ROADMAP.md           stages and progress
```

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how the engine, saving,
the protocol and the extension points work, and lists the known limitations.
