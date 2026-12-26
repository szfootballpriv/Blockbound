# BLOCKBOUND architecture

This document explains how the systems fit together, which formats and
contracts later stages must keep, and where new content plugs in. Stage 1 built
the core world; Stage 2 added the advanced generator, the light engine,
fluids, the world simulation, weather and cave culling. Stage 3 added the
survival layer: item entities, tools, crafting, furnaces, health, hunger,
damage, death and respawning (sections 8b–8e, 9). See
[ROADMAP.md](ROADMAP.md) for progress by stage.

## 1. Overview

```
            ┌──────────── main thread ─────────────────────────────────────────┐
 input ───► │ InputState ──► Game (session) ──ClientMessage──► GameServer      │
 (KBM/touch)│   ▲                 │  ▲                          │ (rules,       │
            │   │                 │  └──────ServerMessage───────┘  validation)  │
            │  UI (Menus, HUD,    │                                             │
            │  InventoryScreen)   ▼                                             │
            │   WorldSim ◄─────── (fluids, random ticks, weather)             │
            │              World ◄── ChunkManager ──► WorldStorage (IndexedDB)  │
            │  (blocks, LightEngine, TickScheduler)                             │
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
| Biomes | `world/biomes.ts` | 36 biomes: temperature, downfall, precipitation, grass/foliage/water/water-fog/sky colours, category |
| Chunk column | `world/Chunk.ts` | Sections are `Uint16Array(4096)`, or `null` when all air. Also stores a heightmap, biomes, light (below), pending ticks and `dirty`/`modified` flags |
| World | `world/World.ts` | Chunk map plus `getBlock`/`setBlock`/`getHeight`, light queries, the tick scheduler and change events |
| Light | `world/light.ts` | Sky and block light engine (section 2a) |
| Scheduled ticks | `world/ticks.ts` | `TickScheduler`: block positions due at a game tick (fluids) |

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
- solidity and opacity flags, `lightOpacity`, `lightEmission`
- `collisionBox` (may differ from the selection box, or be absent), `slipperiness`
- `survive` (a survival rule, see `world/rules.ts`) and `fluid` (kind and level)

**Block states are separate block ids.** Fluid levels (`water`, `water_1` …
`water_8` falling), vine facings and the two halves of tall plants are each
their own block, so a section stays a flat `Uint16Array`. Saves store the
string name, so the scheme can later move to real block states.

The flags are precomputed into lookup tables (`IS_SOLID`, `IS_OPAQUE`,
`IS_AO`, `RENDER_TYPE`, `LIGHT_OPACITY`, `LIGHT_EMISSION`, `FLUID_KIND`,
`FLUID_LEVEL`, `COLLISION`, `SLIPPERINESS`) so the mesher, light engine and
physics read them quickly. Render types: `none`, `cube`, `cutout`, `cross`,
`liquid`, `translucent` (ice), `cactus`, `layer` (snow), `flat` (lily pad),
`vine`.

### 2a. Light (`world/light.ts`)

Vanilla-style light with two channels per block, packed into one byte
(`sky << 4 | block`). Each section's light is a `Uint8Array(4096)`, or `null`
with a uniform fill value (all-15 sky above the terrain, all-0 deep inside
rock), which keeps memory near 12 KB per column.

- Light drops by `max(1, opacity)` per step. Sky light 15 travels straight
  down through fully transparent blocks without loss, as in vanilla.
- **Workers** compute each new column's own light (`computeChunkLight`)
  right after generating it.
- **Stitching:** when a column is added on the main thread, light is
  propagated across its borders with the loaded neighbours, in both
  directions.
- **Edits** relight incrementally: a removal BFS clears light that came
  through the changed block, then an increase BFS refills it. Only sections
  whose light changed are reported for remeshing.
- **Many at once:** during a server tick (and while a frame of block news is
  taken in online) the engine is held: changes gather, and one pass over all of
  them, brightest first, relights the lot at the end (`hold`, `release`,
  `settle`). Whoever reads light in between settles it first. A hundred lamps
  that go on and off cost a tick 2.5 ms so, not 29.
- Unit tests compare the incremental engine against a brute-force global
  relight after 400 random edits, one at a time and many together.

**Adding a block:** add an entry to `blocks.ts`. If it needs new artwork, also
add tiles to `engine/tiles.ts` and paint them in `engine/TexturePainter.ts`.
The inventory, creative palette, icons, saves and protocol pick it up
automatically.

## 3. World generation (`world/gen/`)

- **Determinism:** everything is a pure function of `(seed, x, y, z)`.
  - Integer hashing comes from `mix32` and `hashInts`; the PRNG is
    mulberry32. Noise is seeded simplex in 2D and 3D with fBm and ridged
    variants.
  - Text seeds use Java's `String.hashCode`. Integer seeds within int32 are
    used as-is; larger integers are folded to 32 bits.
  - Features that cross chunk borders (trees, lakes, ore blobs) come from
    deterministic candidates in the 3×3 neighbourhood and are validated with
    pure terrain queries, so a chunk never depends on generation order.
- **Generator versions.** `WorldMeta.generator` records which generator made a
  world: `1` is the Stage 1 generator (kept unchanged in
  `gen/legacy/OverworldV1.ts`, pinned by fingerprint tests) and `2` is the
  Stage 2 generator. Old worlds keep generating new chunks with their own
  version, so their terrain never changes. `CURRENT_GENERATOR` is used for new
  worlds; an incompatible generator change must bump it. Version `3` adds ruined portals and
  magma. A **superflat** world is saved with 100 more (`FLAT`): its Overworld comes from
  `FlatGenerator`, its Nether from the version left over. `World.seaLevel` is 1 there, not 62, for the rules of
  spawning that ask about the sea.
- **Climate** (`climate.ts`), like Java Edition 1.18: continentalness, erosion,
  weirdness (folded into peaks-and-valleys), temperature and humidity, plus a
  river noise. They give each column a terrain height, a 3D noise amplitude
  and a biome. Neighbouring columns share smooth climate values, so biomes
  change gradually and terrain blends across biome borders.
- **Pipeline** (`OverworldGenerator`, version 2):
  1. **Climate** for the chunk plus a 2-column border (cached).
  2. **Terrain:** stone from a 3D density (height plus trilinearly
     interpolated 3D noise from a 4×8×4 lattice, `lattice.ts`) for overhangs,
     cliffs and jagged peaks; bedrock floor; sea filled to `SEA_LEVEL`.
  3. **Surface rules** per biome: grass/dirt, sand/sandstone, red sand and
     terracotta bands with hoodoos (badlands), snow on cold peaks and slopes,
     gravel, podzol, coarse dirt, stone on steep slopes.
  4. **Carvers:** cheese caverns, spaghetti and noodle tunnels at all depths,
     and ravines. Caves under seas and rivers are flooded; dry caves get lava
     below y = 10; a stone barrier keeps water out of dry caves.
  5. **Ores** (`features/ores.ts`): dirt, gravel, granite, diorite and
     andesite blobs, then coal, iron, copper, gold, redstone, lapis, diamond
     and emerald with vanilla vein sizes, counts and height distributions
     (uniform or triangular). Mountains get extra coal, iron and emeralds;
     badlands get extra gold.
  6. **Lakes:** small water lakes in flat ground.
  7. **Springs:** water and lava sources in cave and cliff walls. They are
     listed in `GeneratedChunk.fluidTicks` and start flowing (waterfalls and
     lavafalls) once the chunk is loaded.
  8. **Trees** (`features/trees.ts`): oak, fancy oak, swamp oak, birch, tall
     birch, spruce, pine, jungle, mega jungle, jungle bush, acacia, dark oak
     and huge mushrooms, chosen and sized per biome.
  9. **Vegetation:** grass, ferns, tall grass, large ferns, flowers per biome
     (including lilacs, rose bushes and peonies), mushrooms, cacti, dead
     bushes, sugar cane by water and lily pads in swamps. Jungle and swamp
     trees carry vines. Bamboo jungles get canes (`placeBamboo`) and podzol.
  10. **Freeze:** ice on cold water and snow layers on cold ground and leaves.
- **Structures** are drawn between steps 7 and 8 (section 12b). The Deep Dark is laid out with the ancient cities;
  lush and dripstone caves would extend step 4.
- **Dimensions:** `createGenerator(dimension, seed, version)` picks the generator (`TerrainGenerator.ts`).
- **Spawn:** `findSpawnColumn` searches outward for dry land near the origin.

## 4. Chunk streaming (`world/ChunkManager.ts`, `world/WorkerPool.ts`)

- Columns within **render distance + 1** of the player are requested,
  nearest first. Columns beyond **render distance + 3** are unloaded. The
  2-chunk gap stops chunks from repeatedly loading and unloading at the edge.
- A requested column is **loaded from IndexedDB** if it was ever modified.
  Otherwise a worker **generates** it. Unmodified columns are never saved,
  because regenerating them is cheaper than storing them.
- Generated columns arrive with their light already computed; the main thread
  only stitches borders (about 0.6 ms per column).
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
  - **Smooth lighting:** each vertex averages sky and block light from the
    four cells around it, like vanilla. The vertex light attribute carries
    shade·AO, sky light and block light; the shader applies vanilla's light
    curves separately (block light is warm-tinted) and scales sky light by
    daylight.
  - **Shapes:** cubes, cross plants, cacti (inset sides), snow layers, flat
    lily pads, vines on any face, fire (leaning floor planes or sheets on
    burning walls), torches (vanilla's 2×10-pixel model; wall torches tilted
    22.5° away from the wall), beds (a 6-pixel mattress on four legs, turned
    to the bed's facing; the face between the halves is never drawn) and
    liquids. Liquid corner heights average
    the neighbouring fluid levels like vanilla, so flowing water slopes;
    water gets explicit back faces so it can be seen from below.
  - **Two meshes per section:** opaque (including cutout plants and lava, drawn
    at full brightness) and translucent (water and ice).
  - **Visibility graph:** for each section the mesher also records which pairs
    of its six faces are connected through non-opaque cells (a 15-bit mask).
  - **Vertex format** (18 bytes): position `Uint16×3` (fixed point: model
    pixels plus a 32-pixel bias, ×4, so tilted shapes keep quarter-pixel
    corners and may reach 2 blocks past the section's low edges; see
    `POS_SCALE`, `POS_BIAS`, `decodePos`), uv plus texture layer `Uint8×4`,
    tint `Uint8×4` (in the translucent pass alpha 255 marks water, which
    enables waves; in the opaque pass it encodes an animated texture's frame
    count and speed), and light `Uint8×4` (shade·AO, sky, block).
  - **Animated textures** (fire, lava): frames are consecutive texture-array
    layers; the vertex shader picks the frame from the time.
- **Textures** (`TexturePainter.ts`) are 16×16 tiles painted procedurally
  into a `DataArrayTexture` with mipmaps. Pixels with alpha 191 are tinted by
  the biome colour in the shader.
  - **Packed atlas** (`materials.ts`): there are 632 tiles, but WebGL2
    only guarantees 256 array layers (`MAX_ARRAY_TEXTURE_LAYERS`). When the
    device allows fewer layers than there are tiles, `atlasPack()` picks the
    smallest packing that fits: 2 tiles per 32×16 layer (up to 512 tiles at
    256 layers) or 4 per 64×16 layer (up to 1024). Tile t is layer
    floor(t / pack), slot t mod pack. `?atlas=packed` forces 2 and
    `?atlas=packed4` forces 4. Mip levels stop at 4 (one pixel per slot
    across), so the slots never mix, and filtering is nearest within a
    level, so they never bleed. The `uAtlasPack` uniform (1, 2 or 4) tells
    the shaders.
  - Every shader that samples the atlas includes `ATLAS_GLSL`: `atlasAt()`
    maps a (u, v, tile) coordinate to the packed one, and `atlasTexture()`
    samples it with the unpacked coordinate's gradients divided by the pack in u, so the
    mip level is the one a single-tile layer would use, even on a 2×2 pixel
    quad that straddles two faces. Particles sample level 0 with
    `textureLod`.
- **ChunkRenderer**
  - Builds one opaque mesh and one translucent mesh per section.
  - A column is meshed only once all 8 of its neighbours are loaded, so edge
    faces are never wrong.
  - Edits within 9 blocks of the eye are remeshed on the main thread before the next picture, each section once. Everything
    else (far edits, flowing water, light) goes through the workers. How much they are given at once follows how slowly
    pictures come (`feed`, `WorkerPool.perWorker`), and land not seen yet goes before what is only drawn anew.
  - Light changes from the light engine re-queue only the affected sections.
  - **Cave (occlusion) culling**, like vanilla's chunk visibility graph: a BFS
    over sections starting at the camera's section. It enters a neighbour only
    through a face the current section connects to the face it was entered
    from, and never steps back towards the camera. Sections it does not reach
    are hidden. It is recomputed when the camera changes section (at most
    every 100 ms), so sealed caves and the rock around them cost nothing when
    you are on the surface, and the surface costs nothing when you are deep
    underground.
- **Renderer**
  - Uses three.js's frustum culling per section mesh.
  - Draws opaque geometry first, then translucent sections back to front by
    the distance to each section's centre (three.js would sort by the mesh
    origin, a corner, which drew water over ice at chunk borders).
  - **Environment** (`setEnvironment`): the sky colour is blended from the
    biomes around the camera; the horizon/fog colour leans towards it with
    render distance; rain and thunder grey and darken both and lower daylight
    (vanilla's sky darkening). Inside water the fog is short and takes the
    biome's water-fog colour; inside lava it is red and very short.
  - **Precipitation** (`Precipitation.ts`): rain or snow columns within 10
    blocks, one instanced draw. Each column stops at the block column's
    surface, so it never rains in caves or under roofs, and the biome decides
    rain or snow (snow above the biome's snow height).
  - **Clouds** (`Clouds.ts`), like Java Edition's fancy clouds: 12×12-block
    cells, 4 blocks thick at y 192, drifting along +X. Faces are built only
    where a cell borders open sky and are shaded per face (top 1.0, sides
    0.9/0.8, bottom 0.7). A depth-only pass draws first, then the colour pass
    (depth "less or equal"), so only the nearest cloud surface is blended.
    The mesh covers 40 cells around the camera, is rebuilt only when the
    camera crosses a cell, and fades into the fog over its outer half.
    Options → Clouds turns them off.
  - **Water surface:** Fresnel reflection of the sky colour (stronger at
    grazing angles) and a tight sun glint broken up by per-pixel ripples. Both
    are scaled by the surface's sky light, so water in caves stays dark, and
    rain removes the glint.
  - **Sun halo:** the sky dome adds a soft glow around the sun, dimmed by rain.
  - **Fade-in:** a section seen for the first time fades in from the fog over
    0.6 s (a per-mesh uniform set in `onBeforeRender`), so newly loaded
    terrain does not pop in. Re-meshing an already shown section does not fade.
  - **Day and night** (`world/daytime.ts`, `Celestial.ts`): vanilla's
    time-of-day curve drives the sun and moon angle, sky darkening (with rain
    and thunder), the sky and fog colours, the sunrise/sunset glow (also
    tinting the fog when looking toward the sun) and the terrain's daylight.
    The sun, an 8-phase pixel moon and 1500 stars are drawn additively in the
    opaque pass before terrain, so hills and clouds cover them. Nights are
    tinted slightly blue.
  - **Lightning** (`Lightning.ts`): vanilla's bolt shape (a Java `Random`
    port seeded by the server, 8 jagged segments with branches, 4 glowing
    layers), shown for 2 ticks with 1–3 re-flashes that light the sky.
  - Also draws the sky dome, fog, the selection outline and the crack
    overlay (10 destroy stages).
  - Brightness follows vanilla's light curve `l / (4 − 3l)`, blended toward a
    brighter curve by the Brightness setting.

### 5a. Items, particles and the first-person hand (Stage 3)

- **Item models** (`itemModels.ts`): a block item is a small textured cube;
  a flat item (tools, food, plants) is its 16×16 sprite extruded one texel
  deep, with a side face on every opaque edge pixel (vanilla's
  ItemModelGenerator). So a tool is 1/16 of its width thick, exactly like
  vanilla: 0.68 × 1/16 of a block in the hand, 0.5 × 1/16 on the ground.
  UVs are written in image space and flipped for the atlas, which stores
  tiles bottom-up for WebGL (v = 0 is a tile's bottom row). Models are
  built once per item and cached. They use
  vanilla's two-light entity shading plus the world light at the item,
  which is set per object just before drawing (`lightPerObject`).
- **Dropped items** (`ItemEntities.ts`): the client replica of the server's
  item entities. Positions are interpolated between server ticks. Items bob
  and spin like vanilla's ItemEntityRenderer, and stacks show 1–5 copies by
  count. A picked-up item flies into its collector over 3 ticks. They are
  drawn instanced: one InstancedMesh per item type, with the world light
  as a per-instance attribute. With 400 items in view this is about 10 draw
  calls instead of about 740.
- **Particles** (`Particles.ts`): vanilla TerrainParticle and
  BreakingItemParticle.
  - Breaking a block bursts a 4×4×4 grid of fragments. The server
    broadcasts `blockBreakFx` (level event 2001) to players within 64
    blocks, so others see it too.
  - Every tick of mining chips a small fragment off the hit face.
  - Eating sprays crumbs (5 every 4 ticks, then 16 on finishing), and a
    breaking tool shatters.
  - Each particle shows a random 4×4-texel window of its texture, uses
    vanilla velocities, gravity and friction, collides with blocks, and is
    lit where it is.
  - State lives in flat typed arrays (up to 4096 particles), drawn with one
    instanced draw call.
- **First-person hand** (`HeldItem.ts`): an overlay scene drawn after the
  world with a cleared depth buffer, so it never clips into walls. Every
  step follows vanilla, in vanilla's order:
  - `GameRenderer.renderItemInHand`: the hand's FOV is a fixed 70°
    whatever the FOV setting (× 6/7 with the eyes in water or lava).
    Then `bobHurt` and `bobView` (`viewBob()`).
  - `renderHandsWithItems`: sway, rotating by 0.1 × (view angle − lagged
    angle), with the lagged angle closing half the gap each tick.
    Vanilla's pitch and yaw run opposite to ours, so the signs are
    negated.
  - `renderArmWithItem`: attack-swing translation,
    `applyItemArmTransform` (0.56, −0.52 − 0.6 × equip, −0.72) and
    `applyItemArmAttackTransform`. While eating, `applyEatTransform`
    replaces the swing.
  - Display transform `firstperson_righthand` (vanilla `ItemTransform`:
    translate, rotate XYZ, scale):
    - block items (block/block): [0, 45, 0], scale 0.4;
    - flat items and tools (item/generated and item/handheld): rotation
      [0, −90, 25], translation [1.13, 3.2, 1.13] px, scale 0.68.
  - Equip: the hand lowers to swap items and then rises towards f³, where
    f is the attack strength (`ItemInHandRenderer.tick`). After every
    swing at the air, and after switching to a different item, the
    weapon dips and comes back up as it recharges.
  - Bare arm: `renderPlayerArm`, with the arm model part drawn without the
    entity flip, like `renderHand`.
- **Camera shake**: the world camera gets the same `bobHurt` and `bobView`
  transform, inverted into a camera transform: hurt roll (14°), death
  roll (40 − 8000 / (t + 200) degrees), and walking bob with its sideways
  sway, dip, roll and 5° nod. Water or lava at the eyes narrows the FOV to
  6/7 (scaled by FOV effects).
- **Attack strength** (`InteractionController`, vanilla
  `Player.attackStrengthTicker`): the ticker counts ticks and restarts on
  a swing at the air (or, later, at an entity) and when a different item
  is taken in hand. The strength is ticks / (20 / attack speed). Item
  attack speeds use the vanilla attribute values: sword 1.6, pickaxe 1.2,
  shovel 1.0; axe 0.8 / 0.8 / 0.9 / 1.0 / 1.0 and hoe 1 / 2 / 3 / 1 / 4
  for wood / stone / iron / gold / diamond; anything else 4.0.
  - A survival click at the air also blocks attacking and mining for 10
    ticks (`Minecraft.missTime`). Touch taps skip this lock, as Bedrock's
    touch controls do: on a phone it only made quick taps go missing.
  - A swing restarted part-way carries the old swing on to its end over
    the tick instead of snapping back (vanilla `getAttackAnim`).
  - The crosshair indicator (16×4 GUI pixels, 9 below the centre, filled
    floor(f × 17) pixels) shows while the strength recharges.
  - Damage scaling by strength arrives with mob combat.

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

**Collision** is a swept AABB against each block's own collision box (lily pads,
snow layers and cacti are partial; plants and vines have none). The y axis
resolves first, then the larger horizontal axis, then the other. Chunks that
aren't loaded count as **solid**, so the player can never fall into a hole
that hasn't loaded yet. Placing a block that would overlap the player is
refused by the server.

**Ground friction** uses the slipperiness of the block under the feet (ice
0.98, everything else 0.6). **Fluids:** being in water or lava respects the
flowing fluid's surface height; lava uses vanilla's slower movement (0.02
acceleration, ×0.5 drag, reduced gravity).

## 7. Interaction (`interaction/`)

- **Raycast:** a DDA voxel walk, then a ray–box test against each block's
  selection box. It returns the block hit and the face, which decides where a
  new block goes.
- **Breaking:** the vanilla break-time formula including the held tool
  (`breaking.ts`: tool speed by tier, harvest level, the ×1/3 penalty
  without the right tool, ×5 underwater and ×5 airborne). There are 5 ticks
  of delay between breaks when holding the button. Creative breaks
  instantly, except with a sword (vanilla).
- **Use:** right click (or a touch tap) opens a crafting table or furnace,
  otherwise eats the held food (hold for 32 ticks), otherwise places the held
  block.
- **Placing:** a 4-tick repeat when holding. The new block goes on the face
  you're pointing at; replaceable blocks such as grass are replaced instead.
  Holding a lily pad, the ray also hits water sources, so the pad goes on the
  water surface. Tall plants place both halves; vines attach to the clicked
  face.
- **Reach:** 4.5 blocks in survival, 5 in creative.

## 8. Client–server protocol (`game/protocol.ts`, `server/GameServer.ts`)

The client never edits the world directly. It sends `ClientMessage`s, for
example:

- `move`
- `startBreak`, `breakBlock`
- `placeBlock` (also opens menu blocks)
- `pickBlock`
- `openInventory`, `inventoryClick`, `closeInventory`
- `creativeSetSlot`
- `drop`, `startUse`, `stopUse`, `respawn`

`GameServer` validates every message:

- **Reach:** measured from the eye position the server knows.
- **Break time:** survival breaks must take at least 70% of the expected
  break time, to allow for latency.
- **Placement:** the target must be replaceable, must not overlap any player,
  and must have support where the block needs it.
- **Inventory:** the player must own what they place, and creative-only
  actions are refused in survival.

The server answers with `ServerMessage`s:

- `inventory`, `menu`, `stats`
- `blockChange`, `blockBreakFx`, `weather`
- `entityAdd`, `entityMoves`, `entityRemove`, `itemPickup`
- `hurt`, `death`, `teleport`
- `useFinished`, `toolBroke`, `actionRejected`

Every message is plain JSON-safe data. In singleplayer the server runs in the
same thread. A multiplayer stage can move `GameServer` behind a WebSocket
without changing message shapes.

**Everything is per player.** Each `ServerPlayer` carries its own inventory,
open menu, survival stats, item use, set of tracked entities, teleport id and
dirty flags. After each `handle()` and each `tick()`, the server flushes
changes to each player separately. Nothing assumes a single player.
Broadcasts (pickups, block break effects, weather) go to every player in
range. The unit tests run two players side by side.

**Teleports and stale moves.** The server teleports a player on respawn and
sends a `teleport` message with an increasing `tp` id. The client echoes the
last id in every `move`. Moves that carry an older id were sent before the
client heard of the teleport, so the server ignores them.

### 8a. World simulation (`server/WorldSim.ts`)

Only the authoritative server runs the simulation; clients see its results
as block changes. Every 20 TPS tick it runs:

- **Scheduled ticks** (`TickScheduler`): fluids. Water ticks every 5 game
  ticks and lava every 30. Ticks in a chunk that unloads move into
  `chunk.pendingTicks`, are saved with it, and resume when it loads again.
- **Fluids** (`world/fluids.ts`), following Java Edition's `FlowingFluid`:
  fluid falls first; otherwise it spreads sideways towards the nearest drop
  within 4 blocks (water) or 2 (lava), and in every direction when there is
  none. Water loses 1 level per block (7 blocks), lava 2 (3 blocks). Two
  sources over solid ground make a new water source. Lava touching water
  turns to obsidian (source) or cobblestone (flowing); lava flowing down onto
  water makes stone. Flowing fluid washes away plants. Fluids never flow into
  unloaded chunks; the tick waits until the neighbour loads.
  - What a fluid pours to its side is what that block would become by itself (`newFluidState`). Falling lava once put level 1
    there, the rule level 2: the two took turns for ever, and with them the light and the meshes of every lava fall.
- **Neighbour updates:** every block change checks the changed cell and its
  six neighbours. Fluids get a tick; blocks with a survival rule
  (`world/rules.ts`) that can no longer survive are removed: plants without
  soil, cacti next to solid blocks, sugar cane without water, lily pads
  without water, unsupported vines, snow layers, both halves of tall plants,
  mushrooms in bright light.
- **Random ticks** (`randomTickSpeed` 3 per section, chunks within 8 of a
  player): grass spreads to lit dirt and dies under opaque blocks; ice and snow
  melt near block light.
- **Precipitation ticks** (1 in 16 per chunk per tick): cold water freezes from
  the shore inwards; while it rains, snow layers settle in cold biomes.
- **Fire** (`server/fire.ts`, vanilla `FireBlock`): 16 age states; a fire
  tick every 30–39 game ticks ages it, lets rain put it out, burns away its
  flammable neighbours (no loot) and spreads into air near flammable blocks
  up to 4 blocks above. Odds follow vanilla's encouragement/flammability
  table and the difficulty. Lava random ticks ignite air near flammable
  blocks. Items in fire or lava burn up.
- **Time:** the day clock and total game time advance every tick, are saved
  in `WorldMeta.time` and sent to players every second (`time`).
- **Lightning:** while it thunders, each loaded chunk has a 1 in 100000
  chance per tick of a strike at its surface (where it is raining). On
  Normal and Hard it sets fire; players within 3 blocks take 5 damage and
  catch fire; items burn.
- **Weather:** vanilla rain and thunder timers (rain lasts 12000–24000
  ticks, clear spells 12000–180000; thunder 3600–15600). The state is saved
  in `WorldMeta.weather` and broadcast to players with the `weather` message.
  `setWeather` is the hook for a future `/weather` command.

### 8a2. Beds, sleeping and respawn points (`GameServer.useBed`)

- A bed is two blocks, a foot and a head, per facing (foot → head). Each half
  survives only while its partner is beside it, so breaking either half
  removes both and drops one bed.
- Using a bed (vanilla `BedBlock.use` / `ServerPlayer.startSleepInBed`):
  refuses when more than 3 blocks away ("too far away") or under a solid
  block ("obstructed"), otherwise makes the bed's head the player's
  `spawnPoint` ("Respawn point set", saved with the player), then, unless it
  is day (vanilla `isDay`: sky darkening below 4, so thunderstorms count as
  night), lays the player on the head half. Moves are ignored while asleep.
- The night passes when every living player has slept 100 ticks: the clock
  jumps to the next morning (time 0 of the next day), rain and thunder stop,
  and everyone wakes. With more than one player, "N/M players sleeping" is
  shown as people lie down.
- A sleeper gets up when they press "Leave Bed" (or Esc), take damage, die,
  their bed breaks or day comes. They stand beside the bed (vanilla
  `findStandUpPosition` order), or on it.
- Respawning uses the bed while it stands; breaking a bed clears the respawn
  points that used it, and a missing bed sends "You have no home bed…" and
  falls back to the world spawn.
- The client (`Game`) has a `sleeping` state: the camera lies at the head
  looking along the bed, the hand is hidden, the view darkens like vanilla's
  sleep overlay (colour `#101020`, up to 220/255) and fades back in after a
  night's sleep, and `SleepScreen` shows the Leave Bed button.

### 8a3. Falling blocks, buckets and plants

- **Falling blocks** (`entities.ts`, `FallingBlock`): a sand or gravel block
  with a free cell under it (air, fire, fluid or a replaceable plant) gets a
  scheduled tick 2 ticks later (vanilla `FallingBlock`), then becomes an
  entity: gravity 0.04, drag 0.98, a 0.98 box. On landing it becomes a block
  again where the cell is free, replacing plants and fluids without drops,
  or drops as an item (on a torch, say). After 600 ticks in the air it drops.
  Falling blocks are tracked like items (`kind: 'fallingBlock'`, drawn by
  `ItemEntities` at full size without bob or spin) and saved with their
  chunk.
- **Buckets** (`GameServer.useItem`): the client sends `useItem` with its
  yaw and pitch; the server traces its own ray from the player's eye. An
  empty bucket takes the first fluid source on the ray; a full one pours
  into the clicked cell when it can hold fluid, else in front of the
  clicked face (breaking a plant there with drops). Creative keeps the empty
  bucket and never runs out. A lava bucket burns 20000 ticks in a furnace
  and leaves the bucket (`craftRemainder`).
- **Saplings** (`plants.ts`): six kinds, two stages each. A random tick with
  local light 9+ (sky light dimmed for time and weather) and a 1 in 7 chance
  advances the stage, then grows the tree with the generator's own shapes
  (`growTree`) through the live world. Jungle and dark oak saplings in a 2x2
  grow the big trees; dark oak needs the 2x2. No room for the trunk, no
  tree.
- **Bamboo** (`plants.ts`, `blocks.ts`): 12 stalk blocks (thin or thick, no,
  small or large leaves, still growing or done; `BAMBOO_STATE`) and the shoot.
  `growBamboo` adds one block at the top and moves the leaves up.
  `bambooShiftX/Z` place each cane off the middle of its cell; the mesher,
  collision, ray casting and the outline all use them.
- **Leaf decay:** natural leaves need a log within 6 steps through leaves.
  When a log or leaf is removed, the natural leaves within 6 steps of it get
  a scheduled check after an exponential wait (mean 4096/3 ticks, like
  vanilla's next random tick); a leaf still cut off then decays with its
  loot. Leaves placed from the inventory are separate `persistent_*` blocks
  that never decay but look, burn and drop the same.
- **Farming:** hoes till grass and dirt into farmland (8 moisture levels,
  15/16 tall). A random tick wets farmland with water within 4 blocks (level
  or one above) or rain, otherwise dries it by one; dry, bare farmland
  becomes dirt, as does farmland under a solid block or landed on from a
  fall (chance fall distance − 0.5). Wheat has ages 0–7 and grows with light
  9+ at vanilla `CropBlock` speed (moist farmland under and around it, halved
  in crossed rows).

- **Sweet berry bushes** (Stage 5 H1): four ages (`BERRY_AGE`), cross
  plants with no collision. Ages 0–2 random-tick and grow with local light
  9+ and a 1 in 5 chance; bone meal adds an age. Right-click on age 2 or 3
  (`GameServer.pickBerries`) pops 1–2 or 2–3 berries and sets age 1; bone
  meal on a young bush grows it instead. `STUCK` in `player/physics.ts`
  holds each block's vanilla `makeStuckInBlock` factors: `stuckIn` finds
  the block a body overlaps, and the next move is scaled by them with
  velocity and fall distance reset, for the player (`tickPhysics`) and mobs
  (`Mob.moveSelf`). Moving at least 0.003 blocks in a bush past age 0
  costs 1 damage (`inThornyBush`, mobs in `MobManager.tickSurroundings`);
  `bushProof` mobs (fox, bee) skip both. Mob paths add `BUSH_COST` (8) per
  bush cell.

### 8a4. Sounds and music (`audio/`, `game/GameSounds.ts`, `tools/sounds/`)

- **Recordings.** `tools/sounds/build.py` cuts, layers, filters and pitches licensed recordings (CC0, CC BY, MIT; who made
  what is in [AUDIO_CREDITS.md](AUDIO_CREDITS.md)) into eight banks: `audio/bank/*.mp3`, every variant its own small MP3,
  with `index.json` saying where each is. Its recipes (`tools/sounds/recipes/`) are the only place a sound is described.
  It also writes `names.ts`: 907 names, those of Java's `sound_event` registry where Java has the event. The type
  `SoundName` makes a wrong name a compile error on both sides of the line. How to build them: `tools/sounds/README.md`.
- **Who says what is heard.** The server sends what happened (`fx`, `mobEvent`, `playerEvent`) and, for what is only a
  sound, `{t:'sound', name, x, y, z, volume, pitch}` to everyone within 16 blocks times its volume. `GameSounds` (`game.ear`)
  turns all of it into sounds, and makes those that need no server: steps, swimming, mining, voices of creatures at rest,
  what blocks near by murmur. So two players hear the same thing from where each stands.
- **Whose voice.** `voices.ts` gives each mob its name, volume and pitch for each event, the young and sizes included;
  `blocks.ts` gives each block one of 53 families, by the first rule that fits its name.
- **`SoundEngine`** (Web Audio):
  - The context starts on the first click, key or touch and sleeps while the tab is hidden.
  - Banks stay compressed in memory; a sound is decoded when first needed and kept while 32 MB last. `ready()` decodes
    ahead: `GameSounds` asks for the voices of creatures that come near and the sounds of blocks about.
  - A sound fades in a straight line to nothing at 16 blocks, further when its volume is above 1. Direction is a pan with
    26% left on the far ear.
  - At most 56 sounds at once (32 on touch screens), 7 of the same, two of the same within 35 ms. Past that the least
    important and faintest gives way (`PRIORITY`: screens, players, monsters, the world and animals, weather and air).
  - A sound that would start more than 450 ms late is dropped. `era` rises when the world is left, so that nothing still
    being decoded is heard in the next one.
  - Seven categories with a slider each, then a filter under water, a limiter and the master volume.
  - `stats` and `played` count what was started, late, crowded out or failed; tests and the debug screen read them.
- **`Soundscape`**: the loop and stirrings of each Nether biome, fortress and bastion air (from the blocks around), Java's
  "moodiness" of dark places, the sea about the ears, rain by how much sky is overhead.
- **`MusicPlayer`** plays pieces through two audio elements; a piece is fetched whole, but stays packed (two megabytes or so). Menu, Overworld, Nether and
  records; one fades out before the next begins, never two at once. Pauses between pieces are a setting.
- **`UiSounds`** compares what a click asked for with the bag before and after, so that picking up, putting down, crafting
  and equipping are heard once and only when they happened.
- **A trap.** In single-player the server hands messages to the client by reference. Block data is therefore cloned when
  sent: a record put into a jukebox was silent while both held one object.

### 8b. Item entities (`server/entities.ts`)

- `EntityManager` owns every dropped item, with vanilla rules:
  - a 0.25 block box, gravity 0.04, drag 0.98, ground friction from the
    block below;
  - floating up in water, moving slowly in lava (items do not burn yet);
  - merging with matching stacks nearby;
  - a pickup delay of 10 ticks for block drops and 40 for thrown items;
  - despawning after 6000 ticks or below y −64.
- Players pick up items that touch their box inflated by (1, 0.5, 1).
  Partial pickups leave the rest on the ground.
- **Tracking:** each player tracks the items within 96 blocks. The server
  sends `entityAdd` when an item comes into range, `entityMoves` in batches
  (only items that moved), and `entityRemove` when it leaves range or
  despawns.
- **Persistence:** entities live in their chunk. When a chunk unloads they
  are stored in its record, and when it loads they come back. Saving calls
  `server.prepareSave()` first, which writes every loaded chunk's entities
  without removing them.

### 8c. Block entities and menus (`server/blockEntities.ts`, `server/menus.ts`)

- **Furnaces** follow vanilla AbstractFurnaceBlockEntity:
  - 200 ticks per smelt;
  - fuel burn times from the vanilla table;
  - no burning on the tick the furnace lights;
  - cooking progress decays by 2 per tick while unlit.
- A lit furnace swaps its block for the lit twin (light level 13) and keeps
  its facing.
- Breaking a furnace spills its contents as item entities.
- Smokers and blast furnaces are furnaces with a `kind`; barrels are chests.
- Furnaces are stored in their chunk like entities.
- **Menus** are server-side containers.
  - `CraftingMenu` (2×2 in the inventory, 3×3 at a crafting table) and
    `FurnaceMenu` add their own slots, addressed as 100+i, to the player's
    36.
  - Clicks follow vanilla: left and right click, shift-click quick-move,
    taking a crafting result, and clicking outside the window to throw the
    cursor stack.
  - `StonecutterMenu`, `GrindstoneMenu` and `MerchantMenu` have input slots
    that are only lent: closing gives them back. `menuButton` picks a pattern
    or an offer. `MerchantMenu` sees its mob only through `Merchant`.
  - A menu closes when its block is broken or the player walks more than 8
    blocks away. Closing returns the grid and cursor to the inventory, or
    drops them if it is full.

### 8d. Player survival (`server/PlayerStats.ts`)

`PlayerStats` is one player's health, food, saturation, exhaustion, air, fire
and immunity. The server ticks it each game tick with that player's
environment (water at the eyes, lava, rain, inside a wall, cactus, below the
world).

- **FoodData:**
  - 4 exhaustion uses 1 saturation, or 1 food when saturation is empty.
  - With full food and saturation left, the player heals 1 every 10 ticks.
  - With food 18 or more, the player heals 1 every 80 ticks.
  - At 0 food, starvation does 1 damage every 80 ticks, down to 10 health
    on Normal difficulty.
  - Sprinting needs more than 6 food.
- **Exhaustion:** sprinting costs 0.1 per metre, swimming 0.01 per metre,
  jumping 0.05 (0.2 when sprinting), breaking a block 0.005, and taking
  damage 0.1 for lava and cactus.
- **Damage:**
  - Fall damage is `ceil(fallDistance − 3)`. Water and vines reset the fall
    distance.
  - Lava does 4 damage and sets the player on fire for 15 s. Fire does 1
    damage per second, and water or rain puts it out.
  - Drowning does 2 damage once air runs out (300 ticks of air).
  - Suffocating in a wall does 1, cactus 1, and the void 4 (the void also
    hurts creative players).
  - After a hit the player is immune for 20 ticks. A stronger hit during
    the first half of that window deals only the difference (vanilla).
- **Death** drops the whole inventory, scattered, with a 40-tick pickup
  delay, and sends the vanilla death message. A dead player can only
  respawn. Respawning restores full stats and teleports the player to a safe
  spot near the world spawn.
- Stats are saved in `PlayerData.stats`, and so is being dead: a world saved
  on the death screen reopens on it.

### 8e. Items, tools and recipes (`inventory/items.ts`, `inventory/recipes.ts`)

- `ItemDef` covers the block items plus tools (wood, stone, iron, gold and
  diamond pickaxes, axes, shovels, hoes and swords, and shears), food,
  materials and fuels. Tools have vanilla durability and lose 1 per block
  broken (2 for swords). A tool breaks with a toast and particles.
- Crafting recipes are shaped (any position and mirror) or shapeless, with
  tag ingredients such as `#planks`. Smelting recipes and fuel times follow
  vanilla. Item counts and recipes are listed in the README.

### 8f. Mobs and combat (`mobs/defs.ts`, `server/mobs/`, `server/arrows.ts`, `engine/mobs/`)

There are seven mob types, chosen to be generic creatures: pig, cow, sheep
and chicken (creatures), and zombie, spider and skeleton (monsters). Their
sizes, health, speeds, attack values, armor and spawn rules follow the
current Java Edition. Models, skins and sounds are this game's own.

- **Definitions (`mobs/defs.ts`):** one `MobDef` per type, shared by the
  server and the client. It also holds the state flags sent to clients
  (on fire, sheared, aggressive, climbing, baby, drawing a bow), entity
  reach (3, or 5 in creative), armor reduction
  (`CombatRules.getDamageAfterAbsorb`) and player attack damage
  (`0.2 + 0.8 f²` of the weapon, ×1.5 for a critical hit).
- **Simulation (`server/mobs/Mob.ts`, `manager.ts`):**
  - The server ticks mobs at 20 TPS with the player's physics constants.
    Mobs more than 128 blocks from every player are frozen.
  - Mobs take damage from fire, lava, drowning (not undead), suffocation,
    cactus, the void and falls (not chickens). Zombies and skeletons catch
    fire in daylight unless they are in water or rain or under cover.
  - `hurt` follows `LivingEntity.hurt`: 20 ticks of immunity, where a
    bigger hit in the first half deals only the excess. A hit flashes the
    mob red and knocks it back from the attacker (or along an arrow's
    flight).
  - Mobs drop vanilla loot when they die, with meat cooked if they died
    burning. Chickens lay an egg every 5 to 10 minutes. Sheep can be
    sheared and regrow wool by eating grass.
  - Breeding (`MobManager.feed`, `canMate`, `breed`): an animal's
    `growAge` counts up from −24000 to 0 as a baby (feeding adds a tenth of
    the remaining time) and down from 6000 to 0 after breeding. Breeding
    food (`MobDef.food`) sets `inLove` to 600 ticks, shown with heart
    particles; two animals of a kind in love breed after 60 ticks together
    (`BreedGoal`). Babies follow an adult (`FollowParentGoal`), drop no
    loot and chicks lay no eggs. 5% of animals in a natural spawn group
    after the first are babies. `growAge` and `inLove` are saved.
  - Sheep dyeing (`MobManager.dye`) changes an unsheared sheep's wool; the
    colour goes to clients in `mobData`. A lamb's colour is the dye two
    parent colours craft into (`mixedColour`), else one parent's.
  - Thrown items (`server/thrown.ts`): eggs fly like vanilla snowballs
    (gravity 0.03, drag 0.99), knock back what they hit for no damage, and
    break with crumbs; one in eight hatches a chick, and one in 32 of those
    hatches four. Thrown items save with their chunk.
  - Mobs are saved with their chunk and sent to each player who tracks
    that chunk. `MobEvent`s (hurt, death, ambient, attack, shoot) become
    animations and sounds on the client.
- **AI (`server/mobs/goals.ts`, `monsters.ts`):**
  - A vanilla-style `GoalSelector` runs movement goals and target goals by
    priority, with the same goals, priorities and speeds as each vanilla
    mob.
  - Animals: Float, Panic, Breed, Tempt (wheat, seeds, carrots or
    potatoes), FollowParent, Stroll, EatGrass (sheep), LookAtPlayer and
    RandomLookAround.
  - Monster targets:
    - NearestAttackableTarget checks 1 tick in 10. It needs line of sight,
      a vertical range of 4 plus the mob's height, and the range is ×0.8
      for a sneaking player. A target unseen for 60 ticks is lost.
    - HurtByTarget makes a mob go after whoever hit it.
  - Zombies: MeleeAttack with a 20-tick cooldown and a 6-tick arm swing.
    The path is recomputed every 4–10 ticks, more often when far away.
    Zombies raise their arms while they chase.
  - Spiders:
    - They climb walls and only pick targets when the light is below 0.5.
    - In bright light they have a 1-in-100 chance per tick to give up a
      target.
    - LeapAtTarget leaps at 0.4.
  - Skeletons: RangedBowAttack with a 15-block radius. They shoot every 20
    ticks on Hard and every 40 otherwise, draw for 20 ticks first, and
    strafe around their target. FleeSun sends them to shade when burning.
  - Pathfinding (`pathfinding.ts`) is A* over block cells, after
    `WalkNodeEvaluator`:
    - mobs step up 1 block, drop up to 3, and swim at extra cost;
    - they avoid lava, fire and cactus;
    - spiders check a 2×2 footprint.
- **Arrows (`server/arrows.ts`):**
  - Arrows are entities beside dropped items and falling blocks. They have
    vanilla drag (0.99 in air, 0.6 in water) and gravity 0.05.
  - Damage is `ceil(speed × base)`. A critical arrow adds a random bonus of
    up to `damage / 2 + 2`. A hit knocks the target back by 0.4 along the
    flight.
  - An arrow that hits an immune target bounces off at -0.1× its speed.
  - Arrows stick in blocks with a shake and fall out when the block goes.
    They despawn after 1200 ticks stuck in a block.
  - Pickup is allowed, creative-only, or disallowed (vanilla
    `AbstractArrow.Pickup`).
  - Skeleton arrows are aimed at the target's lower third, plus a lift of
    0.2 per block of distance. Their speed is 1.6, their spread is
    `14 − 4 × difficulty` and their base damage depends on the difficulty.
- **Player bow (`GameServer.startUsing` / `releaseBow`):**
  - Drawing needs an arrow, except in creative.
  - Power is `min(1, (f² + 2f) / 3)` with `f = ticks / 20`. A shot below
    power 0.1 does not fire.
  - The arrow flies at `power × 3` with a spread of 1, and is critical at
    full power.
  - In survival a shot uses 1 arrow and 1 of the bow's 384 durability. A
    creative shot leaves a creative-only arrow.
  - On the client the FOV narrows by `f² × 0.15`, the bow icon steps
    through three pulling stages, and the hand uses vanilla's first-person
    bow transform.
- **Player combat (`GameServer.attackMob`):**
  - Hits use attack strength. A falling full-strength hit is critical.
  - A sprint hit adds knockback.
  - A sword hit on the ground sweeps nearby mobs.
  - Weapons wear.
  - Mob melee damage is scaled by difficulty: Easy `min(d/2 + 1, d)`,
    Hard ×1.5. Damage is reduced by armor.
  - Spider eyes poison you. Raw chicken and rotten flesh can give Hunger.
- **Spawning (`server/mobs/spawner.ts`, `manager.chunkGenerated`):**
  - Animals: groups are placed when a chunk is generated (chance 0.25 for
    each further group, biome tables; vanilla: 0.1). Later, every 400 ticks,
    animals spawn on lit grass (light above 8). Big wild animals (`risky`)
    are never born within 40 blocks of the world spawn.
  - Monsters follow `NaturalSpawner`:
    - The cap is 70 (60 for creatures; vanilla: 10), scaled by the number of chunks
      within 128 blocks of a player divided by 289.
    - Each tick, 3 groups wander from a random point in each chunk, with
      at most 4 mobs per chunk.
    - Mobs spawn 24 to 128 blocks from players and never within 24 blocks
      of the world spawn.
    - They need a solid, opaque floor that is not bedrock.
    - The light check is vanilla's: any block light fails; sky light fails
      at random above `rand(32)`; the remaining level must be at most
      `rand(8)`, with the sky darker during thunder.
    - 5% of zombies are babies (faster, half size).
  - Despawning: Peaceful removes monsters, except piglins and hoglins (as in Java since 26.2). A mob vanishes beyond 128 blocks
    from every player. Beyond 32 blocks it has a 1-in-800 chance each tick
    once idle for 30 s.
  - Beds refuse sleep while a monster is within 8 blocks horizontally and
    5 vertically.
- **Rendering (`engine/mobs/`):**
  - Models are boxes with procedurally painted skins (`animals.ts`,
    `monsters.ts`). They use vanilla model proportions converted to this
    engine's axes.
  - `MobRenderer` skins each mob on the GPU with up to 24 bones, so each
    mob is a single draw call. Texels with alpha below 0.8 are drawn unlit,
    for the spiders' glowing eyes.
  - Animation:
    - vanilla walk cycle and head look;
    - zombie arms raised, skeletons aiming their bow, attack swings;
    - spider leg gait, grazing and chicken wings;
    - a red hurt flash, and a death fall (spiders roll onto their back)
      followed by a puff.
  - Burning mobs show vanilla's stacked fire sheets.
  - Equipment (Stage 5): zombies and skeletons (and their variants) wear
    their armor as separate meshes built from the player's armor layers
    (`armorModel`). Those meshes share the mob's bone uniform and light, so
    they move and darken with it and, like vanilla's armor layer, do not
    flash red. The held item is an `itemModel` mesh on the right arm. Its
    matrix is vanilla's ItemInHandLayer chain (turn the arm frame, move to
    the fist, the thirdperson_righthand display transform for block,
    generated, handheld or bow items), carried into this engine's axes by a
    half turn about z at the arm's pivot (`heldMatrix`). The skeleton's bow
    is carved into its model (cubes marked `held`), and shows only while it
    holds a bow.
  - Baby animals keep a full-size head on a half-size body (vanilla
    BabyModelTransform offsets per animal). Riders sit with vanilla's riding
    pose (legs forward and splayed, arms raised) and do not walk.
  - Status effects show vanilla's swirl particles (`Particles.effect`, an
    original 8-frame sprite tinted by the effect colour). Mobs with effects
    make one a tick in four, the player too (only below the shoulders, so
    none are born at the camera), and tipped arrows two a tick in flight
    and one every 5 ticks once stuck.
  - Soft shadows can be turned off with the Entity Shadows setting.
  - `ArrowRenderer` draws flying and stuck arrows (shaft, flint head and
    crossed fletching) with the stuck-arrow shake.
- **Variants (Stage 5, `MobDef.family`, `familyOf`):** husk, drowned,
  stray and cave spider share their family's AI, model shape and
  animation; most `type === 'zombie'` checks are family checks.
  - Husk: no sun burning, 3 damage, 2 armor; a bare-handed hit gives
    Hunger for 140 ticks per level of local difficulty; spawns in deserts
    (husk 80, zombie 20), only under open sky; drawn 1.0625 times larger.
  - Stray: a skeleton whose arrows carry Slowness for 30 s (`Arrow.effect`,
    saved); spawns on snowy plains (stray 80, skeleton 20) under open sky.
  - Cave spider: 12 health, 0.7 x 0.5 box, model at 0.7; poisons for 7 s on
    Normal and 15 s on Hard; spawns with no effects or riders.
  - Drowned: spawns with no armor or weapons and never breaks doors. Spawn
    placement is in water over water, in the dark: rivers 1 in 15 (weight
    100, frozen rivers 1), oceans 1 in 40 and more than 5 below sea level
    (weight 5), one at a time. Drops rotten flesh and, for a player kill,
    a copper ingot 11% of the time. Its goals are vanilla `Drowned`'s:
    by day it heads for water and only attacks targets in water; at night
    it hunts anything, swims up from the depths and makes for the shore.
    While chasing something in water, or heading up, it swims
    (`Mob.wantsToSwim`): straight-line water navigation and vanilla's
    `DrownedMoveControl` (3D steering, 0.9 drag, no gravity).
  - Conversion (vanilla `Zombie.tick`): 600 ticks with the eyes under water
    start a 300-tick conversion. The mob shakes (`MOB_CONVERTING`), then a
    zombie becomes a drowned and a husk a zombie, keeping its equipment,
    drop chances, age, persistence, effects, rider and mount; zombie
    attributes are rolled again. Both timers are saved.
  - Reinforcements are the caller's own type, placed by its own rules.
  - Player movement speed: `StatsSnapshot.speed` (speed +20% and slowness
    -15% a level, multiplied) scales the client's ground speed and FOV.
  - Natural spawning reaches up through water (vanilla's `WORLD_SURFACE`
    heightmap) and uses the column's biome table; spawn entries carry a
    smallest and largest group.
- Pets and the wolf (Stage 5 H2, `server/mobs/tamable.ts`):
  - `Mob.owner` makes a mob tame. `orderedToSit` is what its owner asked,
    `sitting` what it is doing (`SitWhenOrderedToSitGoal`). Owner, orders,
    collar, coat and anger at a player are saved.
  - `FollowOwnerGoal` walks after an owner more than 10 blocks away until
    within 2, and teleports beside them past 12 (never onto leaves).
  - `MobManager.noteFight` records what each player last hit and was last
    hurt by, for 100 ticks; `OwnerHurtTargetGoal` and
    `OwnerHurtByTargetGoal` act on it. A pet never targets its owner or
    the owner's other pets.
  - Goal tables in files of their own register through `setMobGoals`.
  - Wolf anger lasts 400–780 ticks and runs down only while it is not
    after a player. `HurtByTargetGoal(…, alertOthers)` calls the pack.
  - `MobDef.spawnOn` lists the blocks a kind spawns on.
- Goat (`server/mobs/goat.ts`): `RamGoal` picks a straight run-up, and its hit
  goes through `MobEnv.ram` (no feud, big knockback). `LongJumpGoal` solves
  the launch with `longJump`, and `Mob.discardFriction` keeps the flight free
  of drag. Horns are bits in `MobExtra.horns`, one skin per combination.
- Panda (`server/mobs/panda.ts`): `Mob.genes` holds both genes and
  `Mob.variant` the personality they make, which picks the skin. What it does
  by the tick (eating, sneezing, rolling) is in `tickPanda`, the rest are
  goals; `pandaFree` says whether it can do something else. In the renderer
  `tumble` turns the whole mob to sit, lie or roll.
- Swimmers: `MobDef.swimmer` is `'fish'` (lives in water) or `'amphibious'`.
  It picks the path search (`Evaluator.through` in `pathfinding.ts` goes through
  water in three dimensions), the steering (`Mob.tickSmoothSwim`) and the drag
  in `Mob.travel`. Fish lose air on land; neither kind drowns.
- Frog and tadpole (`server/mobs/frog.ts`): frogs share `LongJumpGoal` with the
  goat through a `LeapStyle`. Breeding sets `Mob.pregnant`; `LaySpawnGoal` calls
  `MobEnv.laySpawn`. The frogspawn block hatches from a scheduled tick
  (`WorldSim.onHatch` to `MobManager.hatch`). `ItemStack.data` carries a
  tadpole's age in its bucket, and `ItemDef.holds` names the mob inside.
- Fish, squid and dolphins (`server/mobs/water.ts`): `MobDef.darts` (schooling
  fish swim in bursts), `drifts` (squid pulse, steered by `tickSquid`) and
  `dolphin` choose the movement in `Mob.tickMove`. Schools are `Mob` leaders and
  followers. `bucketData`/`bucketVariant` (defs.ts) pack a mob's looks, and an
  axolotl's age, into `ItemStack.data`.
- Turtle (`server/mobs/turtle.ts`): `Mob.home` is saved. Breeding sets
  `Mob.pregnant`; `LayEggGoal` places a `TURTLE_EGGS[eggs][hatch]` block;
  `WorldSim` cracks it on random ticks and `MobManager.hatchTurtles` spawns the
  young. `addTurtleGoals` adds egg stamping and hatchling hunting to other mobs.
  `Mob.tickTurtle` is its move control; `MobDef.babyScale` its small young.
- Axolotl (`server/mobs/axolotl.ts`): `Mob.playDead` makes it no valid target;
  `Mob.huntWait` is its hunting cooldown. `MobExtra.stage` tells clients about
  playing dead, and for turtles about eggs and digging.
- Bee (`server/mobs/bee.ts`): `Mob.bee` holds pollen, sting, hive and flower.
  `MobDef.hovers` takes its weight away. `BlockEntityManager.hives` keeps a
  `Hive` (`server/hive.ts`) for every nest and hive block; a bee that goes in
  leaves the world and waits there as a `SavedMob`. Honey and facing are in the
  block id (`HIVE_STATE`, `hiveBlock`). Nests in new terrain come from the pure
  `nestSpot` (trees.ts) and get their bees through `WorldSim.onNest`.
- Slime (`server/mobs/slime.ts`): its size is its `variant`; `slimeSize` and
  `sizeFactor` (defs.ts) scale the box, health and drawing. `MobManager.split`
  runs at the end of the death animation. The jelly is a second mesh on the
  same bones with the `CLEAR` shader variant (`MobRenderer.wear`).
- Silverfish (`server/mobs/silverfish.ts`): `INFESTED_HOST` (blocks.ts) maps an
  infested block to the stone it looks like; breaking one in survival lets a
  silverfish out, and `MobEnv.wakeBlock`/`vanish` move them in and out.
- Witch (`server/mobs/witch.ts`): `chooseThrow` and `chooseDrink` pick from
  `POTIONS` (`inventory/potions.ts`). `GameServer.splash` applies a broken
  potion to players and mobs by distance; `MobManager.takePotion` does it for a
  mob, the other way round for the undead.
- Seagrass: plants that are water. Its blocks have a fluid level, so flow,
  swimming and drawing treat them as a source; `remnant` is what is left when
  one goes. The mesher draws the liquid and the plant.
- Bat (`server/mobs/bat.ts`): category `ambient`, with its own spawn table and
  cap (`AMBIENT_CAP`). It has no goals; `tickBat` steers it directly, and
  `Mob.sleeping` means it hangs from the block above.
- Villager (`server/mobs/villager.ts`): `Mob.trader` (`TraderData`) holds its
  job, level, offers, pockets, bed, work block and opinions of players; zombie
  villagers and wandering traders have one too, so a conversion only copies it.
  `hourOf` is the schedule and the goals ask it. Offers and prices are pure
  (`mobs/trades.ts`). What a client sees is the look `job:face:level`, sent as
  the mob's `variant`. `Places` (`places.ts`) indexes bed heads and work blocks
  per chunk, scanned the first time a villager asks; who owns one is asked of
  the villagers themselves (`MobManager.claimed`), so nothing needs undoing
  when one dies.
- Wandering trader (`server/mobs/trader.ts`): `TraderSpawner` keeps vanilla's
  clock (saved in the world's meta as `trader`); `MobManager.visit` brings one
  with its llamas, and `Mob.leaveIn` counts down to their leaving.
- Mounts (`server/mobs/horse.ts`, `llama.ts`, `camel.ts`): `MobDef.mount`
  says how many seats there are and what gear fits; `Mob.steed` holds the
  gear, temper, speed and jump. The rider sends its input, the server moves
  the mount (`Mob.controller`), and the client predicts nothing but the view.
- Leads (`server/mobs/leash.ts`): `Mob.leash.holder` is a player's id,
  `knot:x,y,z` or `mob:<id>`. Knots are not entities: one exists while a lead
  ends in it. `tickLeash` runs before the AI and turns the movement goals off
  while the mob is dragged. `CaravanGoal` links llamas through `caravanHead`
  and `caravanTail`. `engine/mobs/leads.ts` draws every rope and knot in one
  mesh, and the name of the mob looked at.
- Name tags: `ItemStack.name` (at most 50 characters, cleaned by the server)
  becomes `Mob.customName`, which is saved, sent in `extra` and stops
  despawning. `ui/NameTagScreen.ts` stands in for the anvil.
- Fences: `fenceBoxes` in `world/blocks.ts` gives the post and rails for
  drawing and picking, and the 1.5 block high shape for collisions.
- Armadillo (`server/mobs/armadillo.ts`): `Mob.danger` counts down from the last
  scare and `BallUpGoal` walks `Mob.roll` through its states. `MOB_ROLLED` tells
  clients, which swap the body for the ball part.
- Wolf armor sits in the wolf's `chest` equipment slot, so saving, syncing and
  dropping it are the usual equipment code. `MobManager.hurt` lets it absorb
  the damage; `wolfArmorModel` is drawn over the wolf's own bones.
- Polar bear (`server/mobs/polarBear.ts`): `MeleeAttackGoal.strike` is the hook
  for mobs with their own way of striking; `MOB_STANDING` is the rearing pose.
  `biomeAllows` limits spawning floors by biome.
- Parrot (`server/mobs/parrot.ts`, `engine/mobs/parrot.ts`): `MobDef.flySpeed`
  makes a mob a flier. `findPath` then searches all 26 neighbours of a cell
  (`Evaluator.around`), `Mob.tickFlyMove` steers with vertical input and no
  gravity while it has a goal, and `MOB_FLYING` tells the client. Shoulder
  riders are `ServerPlayer.shoulders`, saved mobs kept with the player
  (`takeOnShoulder`, `releaseShoulders`). It heads down as fast as it climbs;
  vanilla brakes the descent, which can leave it hanging over its owner, and stops a block
  short of them, often just out of reach of the shoulder.
- Cat and ocelot (`server/mobs/cat.ts`, `engine/mobs/cat.ts`): one model and
  goal file for both. `MobManager.interactPet` serves every tameable kind
  (`MobDef.tameItems`), `interactOcelot` the ocelot's trust. `MobPlayer`
  carries where a player looks and the bed they lie in, for shy animals and
  for cats joining a sleeping owner. `MobDef.flutters` (sinking slowly on
  wings) is separate from `noFallDamage`.
- Fox (`server/mobs/fox.ts`, `engine/mobs/fox.ts`): goals in fox.ts share
  the state flags on `Mob` (`sleeping`, `crouching`, `pouncing`,
  `faceplanted`, `interested`; `clearFoxStates`), sent to clients as mob
  flags. `MobManager.tickFox` ends states and eats what it carries;
  `foxTakes` is its item pickup and `foxPicksBerries` its harvest (through
  `MobHost.harvestBerries`, shared with players). The mouth is the
  `mainhand` slot, drawn on the head bone. `MobDef.safeFall` is the fall
  height a kind survives unhurt.
- Rabbit (`server/mobs/rabbit.ts`, `engine/mobs/rabbit.ts`):
  `MobDef.hops` swaps the walk for `Mob.tickHop` (wait after landing, then
  leap towards the next path node); each leap sends a `hop` event for the
  animation. `MoveToBlockGoal` (goals.ts) is the shared "walk to the
  nearest such block" goal; `RaidGardenGoal` builds on it.
  - Client: `engine/mobs/wolf.ts` paints nine coats, calm and angry. All
    skins pack onto one texture layout, so they share geometry and only
    the texture is swapped. The collar uses the sheep's wool tint channel.
    The crosshair's `PickedMob.view` (tame, mine, angry) tells the client
    whether a click acts on the wolf.

### 8g. Hardcore and spectator mode

- **Hardcore** is a world flag (`WorldMeta.hardcore`), not a game mode,
  as in vanilla.
  - The create screen's Game Mode button cycles Survival, Hardcore and
    Creative. In Hardcore the difficulty button is greyed out and reads
    "Hardcore".
  - The server (`GameServer.hardcore`) forces Hard difficulty and locks
    it. The in-game Options button is disabled too.
  - The HUD draws hardcore hearts, this game's own sprite with a thorned
    top.
  - Dying drops the inventory as usual. The death screen reads "Game
    over!" and offers "Spectate World" or "Title Screen".
  - Spectating sends `respawn`. The server respawns the player at their
    bed or the world spawn, then sets them to spectator (vanilla
    `handleClientCommand`).
  - Leaving from the death screen keeps the player dead in the save, so
    the world reopens on it.
  - The world list shows "Hardcore Mode!" in dark red.
- **Spectator** is a per-player `GameMode`.
  - The player's own mode is saved in `PlayerData.gameMode` when it
    differs from the world's. The server tells the client about changes
    with a `gameMode` message.
  - Server (`setGameMode`): a spectator wakes up, menus close, item use
    stops, and mobs drop them as a target.
    - Spectators accept only move, close, respawn, leave-bed,
      slot-select and operator difficulty messages. Others are rejected.
    - They take no damage and get no hunger, air or fire. They pick
      nothing up.
    - Mobs and arrows ignore them. They do not count for sleeping or for
      mob spawning and despawning (vanilla `EntitySelector.NO_SPECTATORS`).
  - Client: physics runs with `noClip`, always flying, with no collision
    and no landing, so the player passes through blocks and fluids.
    - The hotbar, crosshair, bars and hand are hidden.
    - The mode label reads "Spectator Mode".
    - E, Q and the hotbar keys do nothing.
    - On touch, the inventory button goes and the descend button replaces
      sneak.

### 8h. Stage 4: armor, repair, bone meal, milk, log axis

- **Armor** (`inventory/items.ts` `armor` field, `mobs/defs.ts`
  `damageAfterArmor`, `GameServer.armorAbsorb`):
  - Leather, chainmail, iron, golden and diamond pieces for head, chest,
    legs and feet, with vanilla points ([1,3,2,1], [2,5,4,1], [2,6,5,2],
    [2,5,3,1], [3,8,6,3]) and toughness (diamond 2).
  - Durability is the slot base (11, 16, 15, 13) times the material
    multiplier (5, 15, 15, 7, 33).
  - The inventory snapshot holds `armor[4]`. Click addresses 36–39 are
    head, chest, legs and feet. Only the matching piece fits a slot, one at
    a time.
  - Using a held piece (right click or tap) equips it, swapping with what
    is worn. In creative the held piece is copied.
  - Damage not in `BYPASSES_ARMOR` (fall, fire ticks, suffocation, drowning,
    starving, the void, magic, generic) is reduced by vanilla's
    points-and-toughness formula.
  - Each hit first wears every worn piece by max(1, floor(damage / 4)). A
    piece that breaks plays the break sound and no longer counts for that
    hit.
  - Death drops worn armor with the rest of the inventory.
  - The HUD armor bar sits above the hearts: one chestplate per two
    points, a half one for an odd point. It shows only while armor is worn
    (`data-points` for tests).
- **Inventory screen**:
  - Four armor slots with outline silhouettes.
  - A live 3D player (`ui/PlayerPreview.ts`) wearing the armor. It uses the
    mob box-model system (`engine/player/playerModel.ts`: the `PLAYER`
    model, plus `armorModel(slot, material)` as inflated cubes painted with
    plates, rims, rivets and see-through mail).
  - The preview follows the mouse like vanilla's inventory player and
    breathes. It has its own small WebGL canvas, and falls back to a 2D
    image without WebGL.
- **Repair** (`inventory/recipes.ts` `repairResult`): two damaged items of
  the same kind, alone in a crafting grid, make one with remaining +
  remaining + 5% of max durability (vanilla `RepairItemRecipe`).
  Enchantments do not exist, so nothing is lost. Crafting now leaves
  container remainders, such as the empty bucket from a milk bucket.
- **Inventory overflow** (`Inventory.overflow`):
  - When saving, crafting-grid items that do not fit back into the
    inventory are stored with the player.
  - On load they are thrown at the player's feet, so nothing is lost when
    quitting with a full inventory and a busy grid.
  - Slot numbers must be integers, which closes a NaN or fractional-slot
    duplication bug.
  - `tests/unit/conservation.test.ts` runs 15,000 random clicks,
    shift-clicks, drags, drops and menu opens by two players sharing a
    furnace, and checks that no item is created or lost. Taking crafting
    results is left to the crafting tests.
- **Bone meal** (`GameServer.fertilize`), crafted from a bone (×3):
  - Crops grow 2–5 stages.
  - Saplings have a 45% chance to advance to the next growth stage. After
    two successes the tree grows if it has room.
  - Grass blocks spread short grass and the biome's flowers with 128
    random walks (vanilla `GrassBlock.performBonemeal`). Short grass and
    ferns become tall.
  - Fully grown or unsuitable targets use nothing.
  - Green sparkles and the bone meal sound are sent as `fx` to nearby
    players.
- **Milk**: a bucket used on an adult cow becomes a milk bucket (one per
  slot, creative keeps the bucket). Drinking takes 32 ticks with gulping
  sounds, clears every effect (poison, hunger) and leaves the bucket.
- **Log axis** (`world/blocks.ts` `LOG_AXES`):
  - Each wood kind has `_log_x` and `_log_z` states next to the upright log.
  - Placing on an east or west face lays the log along X. North or south
    lays it along Z. Top or bottom keeps it upright, as in vanilla
    `RotatedPillarBlock`.
  - The states drop, pick and burn as the plain log and count as logs for
    leaf decay.
  - The mesher rotates the bark texture 90° on the faces listed in
    `BlockDef.rotatedFaces` (`FACE_ROT`), so the grain follows the log.
- **Zombie reinforcements** (`MobManager.callReinforcements`):
  - On Hard, a hurt zombie with a target, or one hurt by a player, rolls
    its reinforcement chance. A new zombie's chance is 0–10%, and it is
    saved.
  - On success it tries 50 spots 7–40 blocks away on each axis that pass
    the zombie spawn rules and have no player within 7 blocks.
  - The new zombie targets the same player, and both zombies lose 0.05 of
    their chance.
- **Sun avoidance**: skeletons run `RestrictSunGoal` by day, which sets
  `Mob.avoidSun`. A skeleton standing in shade cuts every new path at its
  first sunlit cell (vanilla `GroundPathNavigation.trimPath`).
  `FleeSunGoal` still sends a burning skeleton to shade.
- **Smaller pieces**:
  - Burning and lava damage play `hurt.fire`, and drowning plays
    `hurt.drown` (vanilla `DamageEffects`).
  - A spectator's scroll wheel sets flying speed, 0.005 a notch from 0 to
    0.2 (default 0.05). A game-mode change resets it.
  - On touch screens, opening a world asks for fullscreen and a landscape
    orientation lock, inside the tap's user gesture. Browsers that refuse
    either one keep the rotate hint.

### 8p. PvP matches and the bot (`server/pvp.ts`, `pvp/`, `bot/`)

**Players hitting players.** `attackPlayer` checks reach and line of sight,
then uses the same `blow`, `strike` and `knock` as every other hit. A sprint
hit spends the sprint until the client has stopped and started again, which is
what W-tapping resets. A shield covers the front half after 5 ticks; an axe
disables it for 100. `playerSync.ts` tells clients of each other's
look and gestures; `engine/player/` draws them.

**A match.** `Match` is the server's `WorldRules`: it decides who can be hurt,
what may be placed or broken, and whether everyone is frozen. It hears of block
changes before the simulation reacts to them and notes what each block was, so
the arena can be put back exactly, repeating until nothing differs. The world
has its own dimension (`blockbound:arena`), no storage, and a simulation that
stands still but for fluids and fire (`sim.still`).

**Sides.** `Match.sides` holds up to three ids on each side; a score or a winner
is named by the first of a side. `WorldRules.allied` keeps partners from hurting
one another: `strike` and `attackPlayer` refuse, arrows and spears pass by them
(vanilla `canHarmPlayer`). Splash potions do reach everyone near, as in Java. A
round ends when all of a side is in `fallen`. Those in `watchers` (the person
playing) become spectators 30 ticks after falling and players again with the
next round. `PvpSession` makes the bots; the arenas on servers stay one against one.

**The bot is a client.** `BotClient` is a real `ServerPlayer` with its own
`PlayerPhysics` and `InteractionController`, and sends the messages a browser
would. The server cannot tell the difference and refuses the same things.

- `Senses` is the only way it learns about its rival: a 104-degree view, line of
  sight, running feet within 12 blocks (blurred), all late by the level's
  reaction time.
- `Brain` picks what to do (search, approach, fight, retreat, eat, shoot,
  trick, rescue) and steers like a player: keys, a view that turns at a limited
  speed, clicks.
- `nav.ts` finds ways round things with the mobs' `findPath`, at most 300
  nodes a search.
- Against several, `Brain` keeps one `Senses` for each and `choose` looks for
  the best target twice a second: near and in view, not one a partner has called
  out (`BotClient.fighting`), and at the higher levels whoever is nearly beaten.
- `SKILLS` holds everything that differs between levels. Nothing in it touches
  health, damage, reach, speed or cooldowns.

**Crossbows.** `ItemDef.loads` marks what is loaded before it shoots, and
`ItemStack.loaded` says what is in it (`'arrow'`, or `'free'` in creative). It is
part of the stack, so it survives saving, dropping, swapping and death.
`startUse` draws, `stopUse` after `CROSSBOW_LOAD_TICKS` (25) loads, and
`useItem` with a loaded one calls `shootCrossbow`, without swinging the arm. The
bolt is an ordinary arrow at 3.15 blocks a tick, always critical. Others see
the state in `PlayerLook.loaded`; `drawnLook` in `HeldItem.ts` picks the picture
for hand, hotbar, other players and the inventory preview.

**Item art.** `engine/weaponTiles.ts` (tools, bows, crossbows) and
`engine/itemTiles.ts` (ingots, gems, small tools) paint their tiles as filled
shapes with a dark rim, darkest at the bottom right.

**What a shield stops** depends on where the attacker or missile *is*: `Arrow`
moves to the point of impact before the server asks. An arrow that glanced off
leaves its target alone for five ticks.

**Thrown items on players:** only snowballs push (vanilla tag
`knocks_back_players_even_with_zero_damage`), through a `strike` of 0 damage, so
immunity and shields apply. Eggs only break.

**The bot's newer habits** (`footwork`, `sidestep` in `SKILLS`): it learns of
missiles from the same `entityAdd` and `entityMoves` messages as a browser, after
its reaction time and only in view. `tools/ablate` plays a level with a habit
against the same level without it. Hiding behind cover was built, measured
to win nothing, and removed.

**Client order each tick:** server tick, then match and bot (`Game.onTick`),
then the player's own physics.

**Kits** (`pvp/kit.ts`): `kitPieces` gives one stack for each piece that can be
laid out; `kitExtras` the potions beyond the first, which `laidOut` puts in
whatever slots are free. The editor and `giveKit` both use `laidOut`, so what is
shown is what is given.

**The bot's potions:** `wantsPotion` picks one it has a use for, `playPotion`
drinks or throws it with the ordinary button, `rummage` opens its inventory and
moves one stack every few clicks while it stands still, as the screen makes
anyone do. How often it thinks of any of this is `potions` in `SKILLS`.

**The sight** (crosshair and attack bar) sits on the page itself, outside the
HUD: `mix-blend-mode: exclusion` gives vanilla's inverted colours, and any
stacking context around it would stop it from seeing the world.

### 8q. Stage 7: experience, enchanting, brewing

**Experience** (`player/xp.ts`, `server/xpOrbs.ts`). Levels and the way to the
next live in `PlayerStats.xp`. Orbs are entities of their own: like values near
one another merge into one with a count, and they are stored with their chunk.

**Enchantments** (`inventory/enchantments.ts`) are one table: what each goes on,
weight, costs, highest level, which exclude one another. A stack has them in
`ench`; `enchantsOf` answers for a stack in use (a book answers with none).
Damage, digging, breathing and the rest ask there. Their effects on a hit are in
`server/enchantHits.ts`.

**Stations** (`inventory/stations.ts`) are plain functions: `tableOffers` (item,
shelves, seed), `anvilWork`, `grindResult`, `grindXp`. `server/stationMenus.ts`
wraps them in menus that take the price when the result is taken. The table's
seed belongs to the player and moves only when something is enchanted.

**Potions** (`inventory/potions.ts`) and **brewing** (`inventory/brewing.ts`):
`brew(bottle, ingredient)` is a lookup, built from vanilla's lists.
`server/brewingStand.ts` is the block entity; it must not import the menus, which
import the block entities.

**Status effects** (`mobs/effects.ts`) are shared by players and mobs: merging
(a stronger one hides a longer weaker one, which comes back), ticking, speeds,
colours. The client counts them down itself (`game/activeEffects.ts`) and
hears only of changes. Lingering clouds are `server/clouds.ts` and
`engine/PotionClouds.ts`.

**The shimmer** is `FOIL_GLSL` in `engine/materials.ts`, added in the item and mob
shaders where `uShine` is set. Items share a material, so `lightPerObject` sets it
before each draw; dropped items are instances, whose sky light is raised by two to
say so. Players send which of their things shine in `PlayerLook.glint`, mobs in
`MobExtra.glint`.

### 8r. Stage 7.5: multiplayer

[MULTIPLAYER.md](MULTIPLAYER.md) has the whole picture. In short: `server/` is a Node process
(`gateway` for sockets, `hub` for requests, `room` for one open server, `db` for SQLite or PostgreSQL)
that runs the same `GameServer` as single-player. In the browser, `net/Online.ts` holds the session and
`net/RemoteLink.ts` stands where the local server would: it keeps a copy of the world, moves the
player at once, and plays others back a little late. `moveGuard.ts` holds each move against what the
game's own physics allow. Neither rules nor mobs exist twice.

### 8s. Stage 8: dimensions and the Nether

- **One `GameServer` for each dimension** (`server/Dimensions.ts`), each with a world, chunks, mobs and players of its
  own. They share the clock, the difficulty and the players' records. A player is in one of them or on the way, never
  in two: `travel` takes them out of one, holds the chunks at the goal, and `arrive` puts them into the other. Single
  player and the rooms of the Node server run the same class. The client keeps one world and is told `{t:'dimension'}`.
- **Seeds.** A Nether's `seed` is for its own dice; `terrain` is the world's seed, which its land was made from.
  Whatever asks where a structure is has to use `terrain`.
- **Portals** (`world/portalShape.ts`, `server/portals.ts`): frames are looked for in the world, never remembered;
  a list of portals for each dimension serves to find the other end quickly and is checked against the world.
- **Land** (`world/gen/NetherGenerator.ts`): density noise, then features, then structures, then whatever cannot stand
  any longer goes. A result may carry `left`: chests, spawners and mobs that `settle()` puts into the new chunk once.
  They are saved with it, so they are never made again.
- **Structures** (`world/gen/nether/structures/`): the grid cell a structure begins in decides all of it, so any chunk
  can be drawn alone and in any order. Drawn in two passes, supports first, so that the legs of one bridge never stand
  in the way of another.
- **Loot** (`server/loot.ts`) is rolled when a chest is first loaded; **spawners** (`server/mobSpawner.ts`) are block
  entities that tick on the server.

### 8t. Stage 8.6: wildlife, boats, the deep and controllers

- **Wildlife** (`server/mobs/wild.ts`, `mobs/defs.ts` from `lion` on). Nineteen kinds with goals of their own (the rhino, jaguar, anaconda, orca, eagle and blue whale came in Stage 12: `server/mobs/wilder.ts` has what only they do). A speed of
  `SPRINT` means "as fast as it can"; `Mob.gather` turns that into acceleration by weight, spends breath (`stamina`
  ticks) and drops to a trot when it is gone. Hostility depends on `env.difficulty()`; on Peaceful no goal, and in the
  end not `MobManager.attack` either, lets one harm a player. Targets need sight; they are lost after 100 ticks without.
- **Blows** (`wild.ts`). `MobDef.attackEvery` is the time from one blow to the next; `Mob.blowAt` keeps it, so that a goal
  that starts over does not start the wait over. After five or six blows that landed (`Mob.landed`, `untilSpecial`) the next
  is the special attack: the event `special`, six ticks of winding up, then twice the damage if the victim is still in reach
  (`comeDown`), with `SPECIAL_HOLD` (slowness) or `SPECIAL_THROW`. How each looks is in `engine/mobs/wild/pose.ts` (`SPECIAL`).
- **Crocodile and shark** (`engine/mobs/wild/swimmers.ts`). `MobDef.swim` is how fast they swim; `outOfReach` ends a chase
  that leaves the water. A shark circles (`CircleGoal`) before it attacks, unless the swimmer is hurt (`BloodGoal`).
- **The six of Stage 12.** One jaguar in 50 is black (`WILD_VARIANTS`), and a black parent has black young half the time. The anaconda
  holds on to what it has bitten, the orca hunts in pods, the eagle dives from the air, and the blue whale (300 health) leaves
  everybody in peace until it is hurt. Leopards and cheetahs only run when badly hurt (`beaten` in `wild.ts`).
- **Families** (`server/mobs/family.ts`). Mob numbers change from session to session, so families go by marks saved with
  each animal: `tag`, `mother`, `father`. Groups that come up together are bound by `settle`, litters by
  `MobManager.breed`; orphans of social kinds are adopted. Fed and at peace, pairs also breed by themselves (`court`),
  up to a limit of their kind nearby and with two days' rest between litters. `cry` (called when a young one is hurt)
  brings its parents, and in herds all who see it; `guarding` keeps them at it longer than they would fight for
  themselves, and lets go once the foe is 18 blocks from the young. The young have half the health and damage.
- **Health plates** (`engine/mobs/healthPlates.ts`): sprites over every wild animal within 28 blocks, from the health in
  the mob's `extra`.
- **Boats** (`mobs/crafts.ts`, `server/mobs/craft.ts`, `engine/mobs/craft`): mobs with `def.craft`; the server moves them
  from the helm's `ride` messages, others see them like any mob. A row of boxes along the hull does the collisions.
- **The deep**: `MIN_Y` is −64. Chunks saved before generator 4 get their lower part made when they are loaded
  (`world/deepen.ts`); nothing above y 0 is touched. The Nether keeps its floor at 0.
- **Controllers** (`input/Gamepad.ts`): the Gamepad API's standard layout, read once a frame. In play it writes the same
  `InputState` as keys and touch; in menus it moves a pointer that sends ordinary pointer events.

### 8u. Update 8.7: online cost, clips, animal fights

- **A step on a small server** (`server/mobs/manager.ts`, `Mob.moveOn`, `World.changes`). A mob that stands still is not
  worked out again while the world has not changed. Plain land animals and monsters (`DOZERS`) farther than 48 blocks from
  every player have their turn every fourth tick; anything with habits that run by a clock is not on that list.
  Animals more than 64 blocks from everybody (`Mob.far`) do not set out on strolls (vanilla: from 32 blocks on).
  `server/room.ts` lets small messages wait for the tick's movement message and sends them in one write (`cork`).
- **Joining** (`server/roomChunks.ts` `keep`, `whole`). Land around the spawn and the places players left is stored, as
  reading costs an eighth of making. While everybody in a room is still arriving, only some of its ticks are run.
- **Steering from afar**: mounts and boats are moved by the page with the server's own rules and compared with the
  server's answer afterwards.
- **Rivals** (`wild.ts`: `RIVALS`, `duel`, `RivalGoal`, `RoarGoal`). `Mob.rivalWait` counts down to the next fight and is
  saved (short for those from an egg or a command: `placedPause`, and `Mob.eager`: their first meeting is always a fight); `fights` is the share of meetings that come to blows. Only the one that is worse off gives up (`beaten`); some fights are to the death (`Mob.mortal`, `mortal`), and the winner stays and roars. `MobManager.plenty` multiplies the number of animals (2 in single-player, 1 on a server). Gorillas: `family.ts` `leads`, `leaderOf`, `succeed`, and
  `Mob.outcast` for a silverback that lost his troop (`decided`). The end of a fight is in `tickWild`: whoever flees with less than half its health, or gets away, is let go.
- **Mending** (`Mob.healing`, `MobManager.mend`): `eats(share)` sets how much a meal may give back; one point a second,
  not while it has a target or was hurt in the last three seconds.
- **Meat** (`inventory/wildMeat.ts`, `engine/wildMeat.ts`): one table for names, food values and drops; items, recipes,
  loot and animals' diets are made from it.
- **Clips** (`src/clips/`): the canvas goes through WebCodecs into a ring of encoded pictures (`ring.ts`), the sound
  through an audio worklet; saving writes an MP4 from what is there (`mp4.ts`), nothing is encoded twice.

### 8v. The way to the server, hidden

- **Blows** (`net/blows.ts` `foresee`): the page works out by the server's rules what a blow will do and shows flash, sound and push at
  once; the server's news of that body are blended in when they come (`net/playback.ts`). A refused blow undoes only itself.
- **Others** are played back a little behind, by how unevenly news really arrive, also when the server's own ticks are slow.
- **Digging** is timed by the player's own clock and by real time on the server, never by its slowed-down ticks; a block behind one that is
  about to break waits for it. Moves held up by a silence all count (`moveGuard.ts`).
- **A missing file** in the seconds of an update of the website makes the page load itself again, once.

### 8w. Lifesteal and Hardcore servers, border, combat logging

- `ServerRules.mode` is `lifesteal` or `hardcore`; hearts are part of the player's data, kills are credited in `server/pvp.ts`; who is out of
  hearts is banned by the room. The border holds for every way of moving and building, the page draws its wall (`engine/WorldBorder.ts`).
- The decisions are in [LIFESTEAL_BRIEF.md](LIFESTEAL_BRIEF.md).

### 8x. Stage 9: redstone, commands, command blocks

- **What a block gives** (`world/signals.ts`) is worked out once per block state into flat tables (`KIND`, `WEAK`, `STRONG`,
  `CONDUCTS`, `POWER_IN`): the engine and the mesher only look up. Every state is a block of its own (`world/redstoneBlocks.ts`,
  `RS_STATE`, `rsBlock`), so that saves, the network and the renderer needed nothing new.
- **The engine** (`server/redstone/engine.ts`) hears of every change through `World.setBlock`, tells the neighbours in vanilla's
  order from a queue (never by recursion), and keeps scheduled ticks by time, priority and order. A field of dust is settled
  in one pass (`dust.ts`): the new strengths are found from the strongest down and written once. `stats.told` counts the work.
  Ticks waiting in a chunk are stored with it; what stands at the edge of the loaded world looks again when its neighbour is there (`LOOK_AGAIN`).
- **Pistons** (`pistons.ts`, `world/moving.ts`): what moves is one object with its cells, not a block entity for each; while it is on its way its
  cells hold `moving_piston`. Players are pushed by their own page with the same rules (`player/shove.ts`), and `MoveGuard` knows of it.
  When a push and its end arrive together, what is left of it is done at once (`CutPushes`: each half has its own limit), and the guard takes one such move of
  a whole block for each time a piston near the player goes.
- **Containers** (`server/containers.ts`): one way to look into and hand over things for hoppers, droppers, carts and comparators; every
  transfer takes and gives in the same call.
- **Rails and carts** (`world/rails.ts`, `mobs/carts.ts`, `server/mobs/cart.ts`): carts are vehicles of the mob manager. `rails.ts` is pure and shared.
- **Commands** (`src/commands/`, `server/commands/`): a parser over a tree (`tree.ts`), arguments that read, propose and explain
  themselves, selectors, and a `source` that says who asks, where, looking where and with what level. The page sends text and gets back
  lines, suggestions and colours; nothing is run there. Levels: 0 everyone, 2 command blocks and those the owner lets, 3 administrators, 4 the owner.
- **Game rules** (`game/gamerules.ts`) are read where they act; `GameRules.heard` tells the page of the few it has to know.
- **Command blocks** (`server/commands/blocks.ts`) are one more part of the engine. A chain is followed at once in one tick, up to
  `max_command_sequence_length` and never through the same block twice; each runs at most once a tick.

### 8y. Bots that play along (`src/buddies/`)
Up to three `ServerPlayer`s (`buddy-0..2`, `helper = true`) in the single-player `GameServer`, moved by a `Crew` after
each server tick. A `Body` sends the same messages a client does (move, dig, place, use, menus), so reach, breaking times, hunger and
damage are the server's. Thinking (ways, plans) shares one `Clock` of 2.5 ms per tick; jobs are generators
advanced one step per tick.

| File | What |
| --- | --- |
| `talk.ts` | A line of chat to orders: words, spelling, numbers, places, several orders in one line. Rules, no language model. |
| `Buddy.ts` | One companion: orders in turn, what cannot wait (air, fire, escape, eating), what it says of itself. |
| `jobs.ts` | Getting things (carried, chest, crafted, smelted, mined, hunted), farming, storing, giving, building. |
| `route.ts`, `Body.ts` | Ways with digging, bridging, pillars, water, ladders, doors; following them; staying clear of beasts, lava and edges. |
| `battle.ts` | Threats, weapon, shield, bow, footwork; `outmatched` weighs both sides, `escape` goes up a pillar or runs. |
| `plans.ts` | Buildings as lists of blocks for a size and materials. |
| `Crew.ts`, `names.ts` | Who hears what, shared building sites, death, travel between worlds, saving in `WorldMeta.crew`. |

## 9. Inventory (`inventory/`)

- 36 slots: 0–8 are the hotbar, 9–35 are the main inventory; slot 40 is the
  offhand. There is also a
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
  dimension, created and last-played times, play time, spawn, save version,
  generator version (missing means 1) and weather.
- **`PlayerData`** holds position, rotation, flying state, the inventory
  snapshot (with the crafting grid folded back in) and, since save version 2,
  the survival stats.
- **Chunk codec v3** (`chunkCodec.ts`) stores:
  - a palette of string block ids
  - (palette index, run length) pairs over the sections up to the highest
    non-empty one
  - a biome palette with one biome per column (names go through an alias
    table, so renamed Stage 1 biomes still load)
  - pending scheduled ticks as (packed position, delay) pairs (new in v2)
  - the chunk's item entities and block entities (furnaces) as JSON-safe
    records (new in v3)
  - Light is not stored; it is recomputed on load. Version 1 and 2 chunks
    still decode. Typical modified chunks are a few kilobytes.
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
    `WheelSteps` (`input/wheel.ts`) turns scrolling into hotbar steps: one a
    click for a wheel; for an Apple mouse or trackpad, one for each 80 pixels
    of finger movement, ignoring the coasting after it. `scrollSensitivity`
    scales both, 0 is off.
  - `TouchControls`: classic pocket-style controls. A fixed D-pad (bottom
    left) is hit-tested as one 3x3 grid, so the thumb can slide between
    buttons; diagonals appear while forward is held, double-tapping forward
    and holding it sprints (350 ms window), and the middle toggles sneak (or
    flies down while flying). Jump is bottom right. Any other touch looks and
    taps or holds at the crosshair (split controls). Buttons scale with the
    `touchButtonSize` setting through the `--touch-scale` CSS variable. A tap is under 250 ms and a hold starts at 300 ms. Taps are
    timed with the touch events' own timestamps, so a slow frame between
    finger down and finger up can't turn a quick tap into a long one.
- **Keys** (`input/bindings.ts`): 27 actions; the settings keep only those that were changed. `ui/KeyBinds.ts` is their
  screen. Everything asks `keyMap`, no code asks for a key by name. The keys for the hotbar, the offhand and dropping
  also work over a slot of an open bag.
- **Sneak and Sprint, held or switched on** (`toggleSneak`, `toggleSprint`): switched on, they are kept in
  `InputState.sneakOn` and `sprintOn`, last through menus and end with a life. The middle of the D-pad follows the same setting.
- **Remeshing** (`ChunkRenderer.update`): an edit within 9 blocks of the eye is meshed on the main thread, each section once a picture and 8 ms at most;
  everything else, flowing water above all, goes to the workers. `aim(camera)` tests the sections against the view itself; their matrices never change.
- **Dynamic Resolution** (`Pace`): when pictures come more than 20 ms apart and the game's own work is not the reason, the picture is drawn at 80, 64, then
  50 % and stretched. If that does not help (a browser held at 30 to save power) it goes back and leaves it for a minute.
- **One click, one block** (`InteractionController`): the first repeat comes after 7 ticks (Java: 4) and only once the button was seen down in 3 pictures; from then on every 4 ticks, as in Java.
- **Cobwebs** (`STUCK`, `stuckIn`): hold players who do not fly, mobs except spiders, items, falling blocks, orbs and fishing floats.
- **Music files** (`Deck` in `MusicPlayer.ts`) are fetched whole and played from memory: Cloudflare's static files never come in parts, which Safari's player asks for, and starting in the middle of a record needs.
- **Coordinates** (`Hud.setCoords`): the block the player is in, top left, unless F3 is open or it is a match in an arena.
- Short presses (jump, inventory, pause, pick) are latched until the next tick
  reads them, so a tap shorter than one tick is never lost.
- The UI is DOM-based and scales in whole steps, like vanilla's GUI scale.
  - `Menus`: title, world list, create world, loading, pause, options,
    controls.
  - `Hud`: crosshair, hotbar (with durability bars), item name, survival
    bars, debug overlay and toasts.
    - Hearts blink when hit, show lost health in white, and jiggle at low
      health.
    - Hunger icons shake when saturation runs out.
    - Air bubbles appear underwater.
    - There is a fire overlay and a red hurt flash.
  - `RecipeBook` (vanilla RecipeBookComponent): beside the 2×2 grid and the
    crafting table. `inventory/recipeBook.ts` groups the recipes, counts what is
    carried and works out which can be made; a click sends `placeRecipe`, and the
    server (`menus.ts`) lays it out from the player's own things or answers with
    what is missing, which shows as faint pictures.
  - `InventoryScreen`: the survival inventory with its 2×2 crafting grid,
    the 3×3 crafting table, the furnace (live flame and arrow gauges), or the
    creative palette with search. On touch, a long press acts as a right
    click. A new world starts with an empty inventory in every mode, as in
    vanilla: creative players take blocks from the palette (or middle-click
    a block in the world).
  - `DeathScreen`: "You died!", the death message, and Respawn and Title
    Screen buttons that unlock after a second.
- Full screen (`ui/fullscreen.ts`): the option and F11 set `settings.fullscreen`.
  Browsers want a click for it, so it is entered on opening a world and on
  Resume. Where it is not allowed (iPhones, some embedding pages) the button
  says so and F11 is left to the browser.
- Settings are stored in `localStorage` (`blockbound.settings`) and clamped
  when loaded.

## 12. Testing

| Suite | Covers |
| --- | --- |
| `tests/unit/worldgen.test.ts` | Seed parsing, determinism, order-independence, terrain invariants (bedrock, water, surface, trees, biomes) |
| `tests/unit/worldgen-stage2.test.ts` | Every required biome present and none dominating, smooth height across biome borders, per-biome trees and plants, ore depths and abundance, emeralds only in mountains and extra gold in badlands, cave volume and depth, no water or lava left hanging next to air, deep oceans and rivers, no chunk-border seams, pinned fingerprints |
| `tests/unit/legacy-generator.test.ts` | Version 1 worlds still generate exactly as in Stage 1 |
| `tests/unit/light.test.ts` | Sky and block light, overhangs, stitching across chunks, incremental relight equal to a full relight after 400 random edits |
| `tests/unit/fluids.test.ts` | Water spread distance and levels, drying up, infinite sources, waterfalls, flowing towards drops, washing plants, lava range and speed, obsidian/cobblestone/stone, ticks surviving unload, save and reload |
| `tests/unit/worldsim.test.ts` | Survival rules, grass spread and decay, ice melting, snow and ice in cold biomes, weather timers and broadcast, lily pad and tall-plant placement |
| `tests/unit/culling.test.ts` | Visibility graph and hiding a sealed cave |
| `tests/unit/physics.test.ts` | Gravity, landing, jump height, collisions, wall sliding, step-up, unloaded chunks as solid, partial collision boxes, ice slipperiness, fluid surfaces, lava |
| `tests/unit/raycast.test.ts` | Hit block and face, reach, selection boxes |
| `tests/unit/chunk-mesher.test.ts` | Culling, AO, cross-section borders, liquid heights and back faces, plants |
| `tests/unit/inventory.test.ts` | Vanilla click semantics, stacking, sanitising |
| `tests/unit/server.test.ts` | Reach, break-time, placement and support validation; refusing placement inside the player |
| `tests/unit/storage.test.ts` | IndexedDB round trips (fake-indexeddb) |
| `tests/unit/survival.test.ts` | Tool tiers and loot, tool wear, recipes, 2×2 and 3×3 crafting menus, clicking outside to throw, furnace timing, lighting and spilling, item physics, merging, pickup, despawn and tracking, entities and furnaces saved in chunks, FoodData, immunity, fall, drowning, lava, fire, death and respawn, eating, stats round trip, block-break effects, two players at once |
| `tests/unit/mobs.test.ts` | Zombie reinforcements on Hard; skeletons keeping paths out of the sun by day; mob physics, goals, pathfinding, damage and immunity, knockback, loot, shearing, save and load, sync; monster targeting, melee, spider light rules, skeleton shooting, arrow flight, sticking and pickup, difficulty scaling; natural spawning caps, light and distance rules and despawning; the player bow (power, ammo, durability, creative) and archery recipes |
| `tests/unit/animals.test.ts` | Breeding food and temptation; love mode, hearts and its end; breeding, parent cooldown and creative feeding; babies growing up, feeding babies, following an adult, no loot or eggs from babies; spawn eggs on animals; age and love saved; sheep dyeing, dyed wool from shearing and death, colour sync, lamb colour mixing; thrown eggs (hatch odds, consumption, knockback without damage, saving) |
| `tests/unit/monsters.test.ts` | Spawn equipment rates by local difficulty (armor tiers and stop chances, weapons, pickup, door breakers, leaders, spider effects, spider jockeys); chicken jockeys; canReplaceCurrentItem; zombies and skeletons picking up items (skeletons switch to melee); helmets in the sun; zombies breaking doors on Hard only, with cracks and no drop |
| `tests/unit/variants.test.ts` | Variant stats and families; drowned and cave spider spawn equipment; biome tables; husks and strays needing open sky; drowned water placement; husk hunger, cave spider poison and stray slowness arrows (and the player's walking speed); zombie-to-drowned and husk-to-zombie conversion with equipment and saving; variant loot; drowned target rules, going to water by day and swimming after a target |
| `tests/unit/berries-food.test.ts` | Sweet berry bush ages, shapes and textures; planting soils; loot and picking by age; bone meal; growth by light; slowing the player; thorn damage for moving players (not standing still, not age 0) and mobs; flammability; taiga patches; rabbit and fish food values, smelting, leather from hides, rabbit stew and its bowl |
| `tests/unit/wolf.test.ts` | Taming odds and bone use; angry wolves refusing; sitting, collar dye, healing and owner-only orders; following and teleporting; joining the owner's fights and defending them, never against the owner or housemates; breeding and inheritance; saving; hunting sheep; pack revenge and calming down; skeletons fleeing; shaking dry; coats, floors and pack sizes by biome; every skin on one texture layout |
| `tests/unit/bamboo.test.ts` | Bamboo: growth and leaves, light and ground, planting, bone meal and falling canes, sticks and fuel, the off-centre stalk, bamboo jungles |
| `tests/unit/panda.test.ts` | Pandas: genes and inheritance, fetching, eating and being fed, breeding near bamboo, each personality, saving and drops |
| `tests/unit/frog.test.ts` | Frogs, tadpoles and bats: kinds by climate, swimming, finding land, leaping onto lily pads, croaking, laying spawn, hatching, water-only paths, drying out, growing up, buckets that keep the age, bats flying, roosting, waking and spawning, saving |
| `tests/unit/water.test.ts` | Fish, squid and dolphins: schooling, fleeing, flopping, kinds, buckets, swelling, ink, breathing, leaping, grace, spawning, saving |
| `tests/unit/bee.test.ts` | Bees: flight, pollen and honey, home at night, crops, stings, breeding, saving; hives robbed, broken, burnt, saved; nests in the world |
| `tests/unit/turtle.test.ts` | Turtles and axolotls: laying at home, hatching, hunters and egg stamping, scutes, saving; hunting, playing dead, drying out, breeding, buckets; seagrass |
| `tests/unit/horse.test.ts` | Horses, donkeys, mules and skeleton horses: taming, gear, riding, foals, saving |
| `tests/unit/packAnimals.test.ts` | Llamas and camels: carpets, chests, spitting, sitting, dashing, two riders; carpets as blocks; skeleton horse traps |
| `tests/unit/leads.test.ts` | Fence shapes, recipe and penning animals in; leads going on and off without loss, following, dragging, snapping, knots, shears, saving, absent holders, llama caravans; name tags |
| `tests/unit/armadillo.test.ts` | Armadillos: curling up, scutes, brushing. Wolf armor: wearing, absorbing, cracking, mending, shearing |
| `tests/unit/goat.test.ts` | Goats: charging, horns, leaping, kids, milk, saving. Polar bears: anger, rearing up, cubs, foxes, drops, ice |
| `tests/unit/parrot.test.ts` | Parrots: paths through the air, landing on treetops, perching, company; taming, sitting, following; shoulders (two at most, shaken off, saved); plumages, spawning, feathers |
| `tests/unit/cat.test.ts` | Cats and ocelots: shyness, fish and sudden moves; taming, trust, saving; beds, warm furnaces, sleeping beside the owner and gifts; hunting; landing unhurt; coats, moon, jungle spawning; solid beds |
| `tests/unit/fox.test.ts` | Stalking, pouncing and face-planting; sleep, shelter and what wakes it; carrying, swapping, eating and dropping items without loss or copies; berries; trust, defence, breeding and saving; wolves; coats, cubs and spawn blocks |
| `tests/unit/rabbit.test.ts` | Hopping (no ground gained between leaps, climbing a block, fleeing speed); fleeing players, wolves and monsters; carrots, dandelions and breeding; raiding carrots only; loot; coats by biome, saved, on one texture layout |
| `tests/unit/sound.test.ts` | Every sound has a file, a category and variants; every mob, block and screen names sounds that exist; every mob has a voice of its own; distance, limits and priorities; what the server says is heard, and from where |
| `tests/net/sound.test.ts` | Two players on one server: what one does the other hears, from the right place, within the right distance, once, also after a cut line |
| `tests/e2e/audio.spec.ts` | Real Chromium, desktop and phone, listening to the actual output: left and right, near and far, a crowd within the limit, the Nether and back, records, sliders, muting, saved settings, nothing failed |
| `tests/e2e/keybinds.spec.ts` | Real Chromium: choosing, clashing, clearing and resetting keys, and playing with them |
| `tests/unit/stage85-asked.test.ts`, `tests/e2e/asked.spec.ts` | Superflat worlds, coordinates, the crafting arrow's size, what is made going to the front of the hotbar, sneaking and sprinting held or switched on |
| `tests/unit/mob-visuals.test.ts` | How each item is held; the held item at the fist of a hanging arm and a sword pointing forward; the skeleton's carved bow marked as a held item on the right arm; armor built on the humanoid bones in the same order; tipped arrows sending their swirl colour |
| `tests/unit/hardcore.test.ts` | Hardcore locked at Hard; a death drops everything and respawns as a spectator; outside Hardcore a respawn stays survival; spectators cannot break, place, attack, drop, open menus or pick up; no damage, hunger or fire; ignored by mobs and arrows; not needed for sleep; dropped as a zombie target; no-clip flight through blocks |
| `tests/unit/armor.test.ts` | Armor points, toughness and durability; equipping by use and by slot (only the right slot, swap, creative copy, the creative screen's armor slots); reduction, damage that bypasses armor, wear and breaking; death drops; armor saved; tool and armor repair in the grid; container remainders |
| `tests/unit/conservation.test.ts` | 5 seeds × 3000 random clicks, shift-clicks, drags, drops and furnace use by two players: every item accounted for, stacks valid, non-integer slots rejected; crafting-grid overflow saved and given back; two players' inventories kept apart |
| `tests/unit/bonemeal-milk.test.ts` | Bone meal on crops, saplings, grass and short plants (and nothing on grown crops); the recipe; milking adult cows only; drinking clears effects and leaves the bucket; log axis from the clicked face, drops and leaf-decay membership |
| `tests/e2e/armor.spec.ts` | Real Chromium: crafting a chestplate at a table, equipping it by right-click and the rest through the armor slots, the 3D player preview, the armor bar, reduced damage, save and reload; in creative, wearing and removing pieces from the item list through the armor row |
| `tests/e2e/playthrough.spec.ts` | Real Chromium: one survival run in a fresh world (punch a log, craft planks, a table, sticks and a pickaxe, mine stone, craft and fill a furnace, place logs on their side, smelt iron, craft and wear boots, bone meal a crop, eat, take a hit, repair a pickaxe, die and respawn), saved and reloaded three times with everything checked after each reload, including an item census across death |
| `tests/unit/atlas.test.ts` | Packing two or four tiles per layer puts every pixel in the right slot and layer; the tile count needs packing to fit in 256 layers and fits once packed; `atlasPack` picks the smallest packing that fits |
| `tests/e2e/atlas.spec.ts` | Real Chromium: a wall of every static opaque cube block rendered with the normal atlas, with `?atlas=packed` (2 tiles a layer) and with `?atlas=packed4` (4 a layer), close up and from 30 blocks back (mip levels), compared pixel for pixel |
| `tests/e2e/animals.spec.ts` | Real Chromium, mouse and keyboard: planting sweet berries, growing the bush with bone meal, picking it, and walking through a row of ripe bushes at about half speed while losing health; taming a wolf with bones, dyeing its collar, healing it, telling it to stand and being followed; a rabbit leaping and bolting from the player; a fox pouncing on a chicken, carrying off its loot and sleeping by day; taming a cat with fish and finding it asleep on a bed; taming a parrot with seeds, having it fly after the player onto a shoulder, and shaking it off; a goat's charge throwing the player; a polar bear rearing up and striking; an armadillo curling up, brushing it, wolf armor drawn on a wolf; planting bamboo, growing it and cutting it with a sword, and a panda sitting down to eat it; laying frogspawn on water, carrying a tadpole in a bucket and pouring it out, feeding a frog, and a bat hanging from the roof |
| `tests/unit/swamp-monsters.test.ts` | Slimes: size, hopping, touch damage, splitting, slime chunks, saving, frogs; silverfish: infested blocks, alarm, hiding; bogged: arrows and shearing; witches: what they throw, drink, resist and drop; potions drunk, splashed, saved, and strength and weakness; models and tiles |
| `tests/unit/villagers.test.ts` | Trade lists (real items, no profit loop), jobs, beds, doors, schedule, trading and restocking, levels, grudges, farming, children, sharing, saving; turning into zombies and the cure; the wandering trader; composter, cauldron, stonecutter, grindstone, smoker, barrel |
| `tests/unit/crowd.test.ts` | Every kind of mob, grown and young, living together by day and by night without errors; each saved and reloaded three times, once and unchanged; 150 mobs within a server tick |
| `tests/e2e/farm.spec.ts` | Real Chromium, mouse: a wooden door placed, opened, saved and shut, holding a zombie on Normal and broken down on Hard; carrots and potatoes from planting to harvest; pigs bred; a sheep dyed and shorn; all of it after a reload |
| `tests/e2e/crowd.spec.ts` | Real Chromium, desktop and Pixel 7: frame time, tick time, draw calls and memory with 0, 50 and 150 mobs in view |
| `tests/e2e/villagers.spec.ts` | Real Chromium, mouse: a villager taking up a trade, buying and selling at its counter, curing a zombie villager, cutting stone |
| `tests/e2e/monsters.spec.ts` | Real Chromium, mouse: shearing a bogged, splitting a slime with a splash potion, mining out a silverfish, a witch throwing and drinking |
| `tests/e2e/bees.spec.ts` | Real Chromium: honey bottled and drunk, combs cut, the bees' revenge, a bee pollinating |
| `tests/e2e/water.spec.ts` | Real Chromium, mouse and keyboard: fish and axolotls in and out of buckets, a pufferfish's sting, a dolphin's grace, feeding an axolotl, laying down and hatching turtle eggs |
| `tests/e2e/mounts.spec.ts` | Real Chromium, mouse and keyboard: saddling, riding, leaping and getting off a horse; a donkey's chest and saving while riding; leading a cow, tying it to a fence and naming it; a llama's carpet and a camel's dash |
| `tests/e2e/layout.spec.ts` | Real Chromium at 800×600, 1024×768, 1280×720, 1366×768, 1920×1080 and 2560×1440: the HUD (hotbar, hearts, food, armor), inventory, crafting table, furnace and pause menu all inside the window, with no overlapping slots, HUD pieces or buttons |
| `tests/e2e/desktop.spec.ts` | Real Chromium: menus, world creation, movement, break and place, inventory, save and reload, settings, the Sound Test screen, performance |
| `tests/e2e/stage2.spec.ts` | Real Chromium: a 2.3 km flight across biomes (no holes, bounded chunks and memory, frame times), fluids flowing in the live game, lily pads on water, rain/thunder rendering, cave culling underground |
| `tests/e2e/stage3.spec.ts` | Real Chromium, mouse and keyboard: punching a log and collecting the drop, crafting planks, sticks, a crafting table and a pickaxe through the UI, mining stone with it; a furnace smelting through the UI; fall damage, eating and starving; death, the death screen and respawning; Q drops and saving/reloading items, furnaces, inventory and stats |
| `tests/e2e/mobile.spec.ts` | Pixel 7 landscape: D-pad (slide, diagonals), double-tap sprint, sneak toggle, button size, look, tap and hold, hotbar, flying, multi-touch |
| `tests/e2e/stage3.mobile.spec.ts` | Pixel 7 landscape: tapping a crafting table and crafting with taps and long presses, eating by holding, long-press throwing from the hotbar, respawning with a tap |
| `tests/e2e/mobs.spec.ts` | Real Chromium: animals spawned with the world, rendered and roaming; a sword hit with knockback, a kill with loot and smoke; shearing; spider-eye poison and green hearts |
| `tests/e2e/hostile-mobs.spec.ts` | Real Chromium: a zombie at night targets you, raises its arms and hits; a skeleton draws and its arrows render, fly and hurt; zombies burn by day and spiders ignore you in daylight; drawing a bow zooms the view and the released arrow hurts a zombie, using an arrow and bow durability; armor and held items reach the mob replicas, a skeleton's carved bow hides when it holds a sword, and effect swirls appear |
| `tests/e2e/mobs.mobile.spec.ts` | Pixel 7 landscape: tapping a pig hits it; tapping a sheep with shears shears it |
| `tests/e2e/hardcore.spec.ts` | Real Chromium: creating a Hardcore world (difficulty fixed), hardcore hearts, the disabled Options difficulty, "Game over!" and Spectate World, a spectator HUD, flying down through the ground, nothing breakable, no inventory, "Hardcore Mode!" in the world list and reopening as a spectator |
| `tests/e2e/hardcore.mobile.spec.ts` | Pixel 7 landscape: a hardcore death spectated with a tap, no inventory button, the descend button flying through the ground |
| `tests/unit/pvp-combat.test.ts` | Player hits, sprint resets, knockback, shields and axes, the offhand, cobwebs |
| `tests/unit/pvp-match.test.ts` | Arenas sealed and fair, kits, countdown, rounds, resets, protected blocks |
| `tests/unit/pvp-bot.test.ts` | Senses, fairness, tactics, equipment, ways round obstacles, the levels against each other (whole fights) |
| `tests/unit/crossbow.test.ts` | Recipe, loading, ammunition, shooting, damage range, wear, staying loaded through saves, drops and death, the button on mouse and touch |
| `tests/unit/shield-projectiles.test.ts` | Shield angle, delay, wear, axes; bolts glancing off; snowballs and eggs on players and mobs |
| `tests/unit/equipment.test.ts` | Every weapon and suit's numbers, switching between all of it, death drops, saving, creative |
| `tests/unit/pvp-gear.test.ts` | Crossbows and snowballs in kits and in the bot's hands, sidestepping, footwork, keeping low, fairness |
| `tests/unit/wheel.test.ts` | Hotbar steps from clicking wheels and gliding mice, and the setting |
| `tests/e2e/crossbow.spec.ts`, `crossbow.mobile.spec.ts` | Real Chromium: crafting, loading, tooltip, reload, shooting, a shield, snowballs, the scroll wheel setting; hold and tap on a phone |
| `tests/unit/pvp-teams.test.ts`, `tests/e2e/pvpTeams.spec.ts` | Two sides: no harm among partners, rounds that go on until a side is out, watching, bots sharing the work, the screens |
| `tests/e2e/pvp.spec.ts`, `pvp.mobile.spec.ts` | Setup, kit editor, rounds, results, rematch, pause, shield and a real fight, with mouse and touch |

`tools/*.tool.ts` are analysis scripts, not tests (`npx vitest run -c
tools/vitest.config.ts <name>`): `worldstats` (biome shares, heights, ore
counts and generation speed), `lightperf`, `findbiomes` (coordinates of each
biome for a seed), `floating` (detached terrain), `leaks` (fluids next to air), `mobperf` (what mobs cost
the server: ticks by population, path finding, saving).

### 12b. Structures of the Overworld (Stage 10)

- **Where** (`world/gen/structures/index.ts`, `kinds.ts`): each kind has a grid of its own (vanilla's spacing and separation) with at most one
  in each field, decided by the seed alone. Whatever overlaps is settled by rank, so any chunk can be made first and in any worker.
- **What** (`village.ts`, `temples.ts`, `raiders.ts`, `seas.ts`, `monument.ts`, `depths.ts`, `stronghold.ts`, `city.ts`, `trials.ts`): a plan is a list of parts
  with boxes; a chunk draws those that reach into it, through `Page`, which clips to the chunk. What is not a block (chests, spawners, mobs) is left as
  `Remains` for the server.
- **Loot** (`server/structureLoot.ts`): a chest keeps the name and seed of its table until it is first opened or broken; then its contents are made once and saved as contents.
- **Old worlds:** generator 5 has structures. A world of an older generator remembers in `WorldMeta.explored` which chunks existed when it was opened, and gets structures only
  outside of them, never cut in two at the edge.
- **Who lives there** (`haunts.ts` in `gen/structures` and `server/mobs`): which structure a place belongs to, for spawning (guardians, witches, pillagers) and for the air of a place, which
  the server names to each player (`place`) and `audio/Soundscape.ts` turns into sound.
- **Ancient cities** (`server/sculk.ts`, `mobs/wardenMind.ts`): vibrations, sensors, shriekers and the warden. **Trial chambers** (`server/trials.ts`): spawners by number of players, vaults once per player, ominous trials.
- **Maps** (`server/maps.ts`): kept with the world by number; explorer maps are drawn by the same search as `/locate`, which works bit by bit.

### 12c. The End (Stage 11)

- **Land** (`world/gen/EndGenerator.ts`, `world/gen/end/`): a pure function of seed and place, like every generator, with one version for all worlds; nothing of the End was in
  worlds before, so there is nothing to keep apart. `shape.ts` has the islands, `places.ts` the pillars, the fountain, the gateways and the slab of arrival.
- **Portals and gateways** (`server/endGates.ts`): whoever touches one goes, players, mobs, items and things thrown. The chunks on the other side are loaded first; a player is safe
  until their page has the new land (at most a minute). Exits of gateways are in `SavedEnd` (`server/end.ts`).
- **The fight** (`server/dragonFight.ts`) belongs to the End's `GameServer` and owns the dragon and the crystals on the pillars. They are saved with the fight and never with a chunk, so there
  is one dragon however often chunks come and go or the server restarts. It stands still while nobody is within reach. Who joins gets the state of the bar, the dragon and the crystals.
- **The dragon** (`server/mobs/dragon.ts`, body and phases in `mobs/dragon.ts`): eight boxes that can be struck, the head at full strength; phases as in Java (circling, strafing, landing, sitting, breath,
  charging, dying).
- **Shulkers** (`server/mobs/shulker.ts`) sit on the grid; `shell.ts` tells everything that collides about them. **Shulker boxes** are block entities whose contents go into the item
  (`contents`) when broken: the box is emptied in the same step, so contents exist once.
- **Wings** (`player/glide.ts`): one set of sums for the page and for `server/moveGuard.ts`, which checks each step of somebody gliding by the same rules, with the rockets the server knows of.
  Wear, crashes and rockets are the server's (`server/fireworks.ts`). What a rocket shows is `engine/fireworks.ts`.

## 13. Known limitations (planned for later stages)

- Mobs are those of `mobs/defs.ts`. Drowned carry no tridents or nautilus shells; skeletons do not turn into strays (no
  powder snow). Mobs hold items in the right hand only.
- The creative inventory's armor slots sit in a row under the
  hotbar, beside the destroy slot (vanilla shows them on the
  survival-inventory tab), and there are no saved hotbars.
- Arrows do not stick visibly in mobs or players. Players have no
  tipped arrows. Shields have no banners.
- There is no third-person view of oneself.
- Hardcore follows vanilla's current behaviour: after a death you can only
  spectate. There is no "delete world" button on the death screen, and the
  world list delete button is the way to remove the world. Spectators
  cannot use the spectator hotbar menu, cannot fly through other players'
  eyes, and have no on-screen speed indicator (vanilla has none either).
- Sounds are recordings of our own choosing, not Minecraft's: alike in kind and timing, not the same. There is no echo in
  caves (Java has none either), and rain is one loop shaped by the sky above, not a sound for each drop.
- Bone meal does not work on sugar cane or cactus (as in vanilla). Big spruce trees (2x2
  spruce saplings) do not grow; 2x2 jungle and dark oak saplings do.
- Sugar cane and cactus grow with a 1-in-16 chance per random tick instead of
  vanilla's 16-step age counter: the same average time, without 16 block
  states each.
- Leaf decay is event-driven (see 8a3) rather than vanilla's stored distance
  states; the result is the same for leaves that change after a log goes.
- There is no powder snow.
- Beds come only in white, and there is no
  third-person view, so you never see yourself lying in one.
- Redstone: no crafters or lightning rods (their blocks are not in the game).
  Commands for things the game does not have, or that need data packs (`function`, `schedule`, `data`, `bossbar`, `team`, `worldborder`,
  `forceload`, `tick`), are not there, and `/fill` has no `strict`.
- Of the cave biomes only the Deep Dark is there; no lush or dripstone caves. The world ends at y 255, not 319.
- The layouts of all structures are our own, so they are like Java's in kind and contents, not block for block. Beetroot is not in the game, so End cities
  have no beetroot seeds. No creepers, no ravagers, so no raids.
- Translucent quads are sorted per section, not per face, so overlapping
  water and ice seen from below can blend in the wrong order.
- iPhone Safari has no element fullscreen and no orientation lock, so
  there the game stays in the browser frame and relies on the
  rotate-device hint.
- The packed texture atlas (for GPUs with fewer array layers than tiles,
  see section 5) is tested only on SwiftShader with `?atlas=packed` and
  `?atlas=packed4` forced. No real device with a 256-layer limit has been tried.
- Items in a chunk that unloads stop where they are (their despawn timer
  pauses), as in vanilla.
