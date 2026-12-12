# BLOCKBOUND architecture (Stage 1)

This document explains how the Stage 1 systems fit together, which formats and
contracts later stages must keep, and where new content plugs in.

## 1. Overview

```
            ┌──────────── main thread ─────────────────────────────────────────┐
 input ───► │ InputState ──► Game (session) ──ClientMessage──► GameServer      │
 (KBM/touch)│   ▲                 │  ▲                          │ (rules,       │
            │   │                 │  └──────ServerMessage───────┘  validation)  │
            │  UI (Menus, HUD,    │                                             │
            │  InventoryScreen)   ▼                                             │
            │              World ◄── ChunkManager ──► WorldStorage (IndexedDB)  │
            │                │            │                                     │
            │                ▼            ▼                                     │
            │          ChunkRenderer   WorkerPool ──► chunk.worker.ts × N       │
            │                │          (generate + mesh jobs, transferables)   │
            │                ▼                                                  │
            │            Renderer (three.js, WebGL2)                            │
            └───────────────────────────────────────────────────────────────────┘
```

- `App` (`src/game/App.ts`) is the shell. It owns the renderer, the worker
  pool, storage, input, menus and the HUD, and it holds at most one `Game`.
- `Game` (`src/game/Game.ts`) is one open world: the world, the chunk manager
  and renderer, the integrated server, the local player's physics state and
  the interaction controller.
- The simulation runs at a fixed **20 ticks per second**. Rendering
  interpolates the player's position between ticks.

## 2. World data

| Concept | Where | Notes |
| --- | --- | --- |
| Constants | `world/constants.ts` | 16×256×16 columns, 16 sections of 16³, `SEA_LEVEL` 62 |
| Blocks | `world/blocks.ts` | Registry keyed by namespaced id (`blockbound:stone`) with numeric runtime ids |
| Biomes | `world/biomes.ts` | Grass and foliage colours, surface hints |
| Chunk column | `world/Chunk.ts` | Sections are `Uint16Array(4096)`, or `null` when all air. Also stores a heightmap, biomes and `dirty`/`modified` flags |
| World | `world/World.ts` | Chunk map plus `getBlock`/`setBlock`/`getHeight` and change events |

- **Block index** inside a section is `(y << 8) | (z << 4) | x`.
- **Chunk key** is `(cx + 2^21) * 2^22 + (cz + 2^21)`, an exact float64
  integer.
- **Runtime block ids are not stable.** Only the namespaced string ids are
  ever saved or sent over the protocol.

Each `BlockDef` carries:
- `hardness`, `tool` and `requiresTool`
- `drops`
- `supportedBy` (plants pop off when their support is removed)
- `tint` (grass or foliage)
- per-face `textures`
- `selectionBox`
- `renderType` (`none`, `cube`, `cutout`, `cross`, `liquid`)
- solidity and opacity flags

The flags are precomputed into lookup tables (`IS_SOLID`, `IS_OPAQUE`,
`IS_AO`, `RENDER_TYPE`) so the mesher and physics can read them quickly.

**Adding a block:** add an entry to `blocks.ts`. If it needs new artwork, also
add tiles to `engine/tiles.ts` and paint them in `engine/TexturePainter.ts`.
The inventory, creative palette, icons, saves and protocol pick it up
automatically.

## 3. World generation (`world/gen/`)

- **Determinism:** everything is a pure function of `(seed, x, z)`.
  - Integer hashing comes from `mix32` and `hashInts`, and the PRNG is
    mulberry32.
  - Noise is seeded simplex in 2D and 3D, with fBm and ridged variants.
  - Text seeds use Java's `String.hashCode`. Integer seeds within int32 are
    used as-is; larger integers are folded to 32 bits.
  - The same seed always produces the same world, on any thread and in any
    generation order. Unit tests check this, including cross-chunk tree
    placement in different orders.
- **Pipeline** (`OverworldGenerator`):
  1. **Climate and shape:** continentalness, erosion, ridges, detail,
     temperature and humidity noise feed into the column height and biome
     (ocean, deep ocean, beach, plains, forest, birch forest, taiga, desert,
     windswept peaks).
  2. **Base terrain:** bedrock floor, stone, and water up to sea level.
  3. **Surface rules** per biome: grass and dirt, sand and sandstone, gravel,
     clay, snow above the snow line, and stone on steep peaks.
  4. **Carvers:** a reserved stage, empty in Stage 1. Caves and ores go here.
  5. **Trees** (oak, birch, spruce). Each chunk looks at candidates from its
     3×3 neighbourhood, so trees that cross chunk borders are identical no
     matter which chunk generates first.
  6. **Vegetation:** grass, ferns, flowers and dead bushes.
- **Dimensions:** `DIMENSIONS` maps `blockbound:overworld` to a
  `createGenerator(seed)`. Other dimensions register here later.
- **Spawn:** `findSpawnColumn` searches outward for dry land near the origin.

## 4. Chunk streaming (`world/ChunkManager.ts`, `world/WorkerPool.ts`)

- Columns within **render distance + 1** of the player are requested,
  nearest first. Columns beyond **render distance + 3** are unloaded. The
  2-chunk gap stops chunks from repeatedly loading and unloading at the edge.
- A requested column is **loaded from IndexedDB** if it was ever modified.
  Otherwise a worker **generates** it. Unmodified columns are never saved,
  because regenerating them is cheaper than storing them.
- `WorkerPool` runs `min(4, hardwareConcurrency − 1)` workers with two jobs in
  flight each. Jobs are re-prioritised by distance to the player every frame,
  and queued work for columns that are no longer needed is cancelled.
  Results arrive as transferable `ArrayBuffer`s.

## 5. Meshing and rendering (`engine/`)

- **Mesher** (`mesher.ts`) is a pure function, so it can run in workers and
  in tests.
  - **Input:** an 18³ padded copy of one section. The border comes from the
    neighbouring sections and is used for face culling, AO and lighting
    across chunk edges.
  - **Culling:** faces between opaque blocks are culled, and so are faces
    between two blocks of the same liquid.
  - **Ambient occlusion:** each vertex samples three neighbours. Each quad's
    diagonal is flipped to avoid AO anisotropy.
  - **Sky light (approximate):** columns at or above the heightmap get light
    15, and a flood fill (BFS) inside the padded volume spreads it sideways
    into overhangs and caves near openings.
  - **Shapes:** cross plants are drawn as two diagonal quads, and the liquid
    surface sits at 14/16 of a block.
  - **Vertex format** (18 bytes): position `Uint16×3` (×16 fixed point), uv
    plus texture layer `Uint8×4`, tint `Uint8×4`, and light `Uint8×4`
    (shade·AO, sky).
- **Textures** (`TexturePainter.ts`) are 16×16 tiles painted procedurally
  into a `DataArrayTexture` with mipmaps. Pixels with alpha 191 are tinted by
  the biome colour in the shader.
- **ChunkRenderer**
  - Builds one opaque mesh and one water mesh per section.
  - A column is meshed only once all 8 of its neighbours are loaded, so edge
    faces are never wrong.
  - Block edits remesh synchronously on the main thread, along with any
    neighbouring sections the edit touches and the sections between the old
    and new height, so there is no visible frame of lag. All other meshing
    goes to the workers, and uploads are limited by a per-frame time budget.
- **Renderer**
  - Uses three.js's frustum culling per section mesh.
  - Draws opaque geometry first, then translucent water.
  - Also draws the sky dome, sun, fog, the selection outline and the crack
    overlay (10 destroy stages).
  - Brightness follows vanilla's light curve `l / (4 − 3l)`, blended toward a
    brighter curve by the Brightness setting.

## 6. Player and physics (`player/physics.ts`)

Vanilla constants per tick:

| Constant | Value |
| --- | --- |
| Gravity | 0.08 |
| Vertical drag | 0.98 |
| Jump velocity | 0.42 |
| Sprint-jump boost | 0.2 |
| Walk speed | 0.1 |
| Sprint multiplier | ×1.3 |
| Air acceleration | 0.02 (0.026 sprinting) |
| Slipperiness | 0.6 |
| Flying speed | 0.05 |
| Step height | 0.6 |

The player's box is 0.6 × 1.8, with eyes at 1.62.

**Collision** is a swept AABB against block collision boxes. The y axis
resolves first, then the larger horizontal axis, then the other. Chunks that
aren't loaded count as **solid**, so the player can never fall into a hole
that hasn't loaded yet. Placing a block that would overlap the player is
refused by the server.

## 7. Interaction (`interaction/`)

- **Raycast:** a DDA voxel walk, then a ray–box test against each block's
  selection box. It returns the block hit and the face, which decides where a
  new block goes.
- **Breaking:** the vanilla break-time formula, with 5 ticks of delay between
  breaks when holding the button. Creative breaks instantly.
- **Placing:** a 4-tick repeat when holding. The new block goes on the face
  you're pointing at; replaceable blocks such as grass are replaced instead.
- **Reach:** 4.5 blocks in survival, 5 in creative.

## 8. Client–server protocol (`game/protocol.ts`, `server/GameServer.ts`)

The client never edits the world directly. It sends `ClientMessage`s, for
example:

- `move`
- `startBreak`, `breakBlock`
- `placeBlock`
- `pickBlock`
- `inventoryClick`
- `creativeSetSlot`

`GameServer` validates every message:

- **Reach:** measured from the eye position the server knows.
- **Break time:** survival breaks must take at least 70% of the expected
  break time, to allow for latency.
- **Placement:** the target must be replaceable, must not overlap any player,
  and must have support where the block needs it.
- **Inventory:** the player must own what they place, and creative-only
  actions are refused in survival.

The server answers with `ServerMessage`s (`inventory`, `blockChange`,
`actionRejected`). Every message is plain JSON-safe data. In singleplayer the
server runs in the same thread. A multiplayer stage can move `GameServer`
behind a WebSocket without changing message shapes.

Survival drops go straight into the inventory for now. Item entities arrive
in a later stage.

## 9. Inventory (`inventory/`)

- 36 slots: 0–8 are the hotbar, 9–35 are the main inventory. There is also a
  `cursor` stack (the item you're carrying in an inventory screen).
- `click(slot, button, shift)` follows vanilla rules:
  - Left click picks up, places or swaps a stack.
  - Right click splits a stack or places one item.
  - Shift-click moves a stack between the hotbar and the main inventory.
- `snapshot()` and `load()` are used for saving and the protocol. `load()`
  cleans up bad data (unknown items, bad counts).

## 10. Persistence (`save/`)

IndexedDB database `blockbound`, version 1:

| Store | Key | Value |
| --- | --- | --- |
| `worlds` | world id | `WorldMeta` |
| `players` | world id | `PlayerData` |
| `chunks` | `"<worldId>/<cx>,<cz>"` | Encoded chunk |

- **`WorldMeta`** holds the name, seed text and number, game mode,
  dimension, created and last-played times, play time, spawn and save version.
- **`PlayerData`** holds position, rotation, flying state and the inventory
  snapshot.
- **Chunk codec v1** (`chunkCodec.ts`) stores:
  - a palette of string block ids
  - (palette index, run length) pairs over the sections up to the highest
    non-empty one
  - a biome palette with one biome per column
  - Typical modified chunks are a few kilobytes.
- **When saving happens:**
  - every 30 s (autosave)
  - when pausing
  - on Save and Quit
  - on `pagehide`, and on `visibilitychange` to hidden
  - when a modified column is unloaded
- **Large worlds** stay cheap because only modified columns are stored and
  loaded columns are capped by render distance. Memory does not grow with
  distance travelled; the e2e performance test checks this.
- **Changing formats:** keep the version fields and add a migration step in
  `decodeChunk` and in `WorldStorage.open` (`onupgradeneeded`).

## 11. Input and UI

- `InputState` is the one structure the game reads. Two sources write to it:
  - `KeyboardMouse`: pointer lock, sensitivity follows vanilla's curve.
  - `TouchControls`: a floating joystick on the left half, look and tap or
    hold on the right half, plus jump, sprint, descend, inventory and pause
    buttons.
- Short presses (jump, inventory, pause, pick) are latched until the next tick
  reads them, so a tap shorter than one tick is never lost.
- The UI is DOM-based and scales in whole steps, like vanilla's GUI scale.
  - `Menus`: title, world list, create world, loading, pause, options,
    controls.
  - `Hud`: crosshair, hotbar, item name, debug overlay, toasts.
  - `InventoryScreen`: survival grid, or the creative palette with search.
- Settings are stored in `localStorage` (`blockbound.settings`) and clamped
  when loaded.

## 12. Testing

| Suite | Covers |
| --- | --- |
| `tests/unit/worldgen.test.ts` | Seed parsing, determinism, order-independence, terrain invariants (bedrock, water, surface, trees, biomes) |
| `tests/unit/physics.test.ts` | Gravity, landing, jump height, collisions, wall sliding, step-up, never falling through terrain, unloaded chunks counting as solid |
| `tests/unit/raycast.test.ts` | Hit block and face, reach, selection boxes |
| `tests/unit/chunk-mesher.test.ts` | Culling, AO, cross-section borders, liquids, plants |
| `tests/unit/inventory.test.ts` | Vanilla click semantics, stacking, sanitising |
| `tests/unit/server.test.ts` | Reach, break-time, placement and support validation; refusing placement inside the player |
| `tests/unit/storage.test.ts` | IndexedDB round trips (fake-indexeddb) |
| `tests/e2e/desktop.spec.ts` | Real Chromium: menus, world creation, movement, break and place, inventory, save and reload, settings, performance |
| `tests/e2e/mobile.spec.ts` | Pixel 7 landscape: touch joystick, look, tap and hold, hotbar, flying, multi-touch |

## 13. Known limitations (planned for later stages)

- Sky light is a per-section approximation, so large player-built roofs that
  span chunks can show light seams. A full light engine (sky plus block
  light) comes with light-emitting blocks.
- Water does not flow. Sand and gravel do not fall.
- There are no item entities (drops go straight into the inventory), no tools
  (so blocks that need a tool drop nothing in survival), and no health,
  hunger or fall damage.
- There are no caves or ores yet; the carvers stage is reserved for them.
- Logs have no axis orientation.
- Mobile has no fullscreen or orientation lock. A rotate-device hint is shown
  in portrait.
