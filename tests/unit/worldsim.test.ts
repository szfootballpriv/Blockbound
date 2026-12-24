import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { PLAINS, SNOWY_PLAINS } from '../../src/world/biomes';
import { WorldSim } from '../../src/server/WorldSim';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import { FACE_UP } from '../../src/engine/tiles';
import type { ServerMessage } from '../../src/game/protocol';
import type { World } from '../../src/world/World';
import { flatWorld } from './helpers';

/** Flat grass world at y=63 with one biome everywhere and a player at the origin (random ticks on). */
function setup(biome = PLAINS, players = true): { w: World; sim: WorldSim } {
  const w = flatWorld(2, 64);
  for (const c of w.allChunks()) c.biomes.fill(biome);
  const sim = new WorldSim(w, () => (players ? [{ x: 0, z: 0 }] : []), undefined, 3);
  return { w, sim };
}

describe('world simulation: support', () => {
  it('removes both halves of a two-tall plant when its ground goes', () => {
    const { w } = setup(PLAINS, false);
    w.setBlock(1, 64, 1, B.TALL_GRASS);
    w.setBlock(1, 65, 1, B.TALL_GRASS_UPPER);
    w.setBlock(1, 63, 1, B.AIR);
    expect(w.getBlock(1, 64, 1)).toBe(B.AIR);
    expect(w.getBlock(1, 65, 1)).toBe(B.AIR);
  });

  it('removes the lower half when the upper half is broken', () => {
    const { w } = setup(PLAINS, false);
    w.setBlock(1, 64, 1, B.TALL_GRASS);
    w.setBlock(1, 65, 1, B.TALL_GRASS_UPPER);
    w.setBlock(1, 65, 1, B.AIR);
    expect(w.getBlock(1, 64, 1)).toBe(B.AIR);
  });

  it('breaks a cactus with a solid block beside it, and the cactus above it too', () => {
    const { w } = setup(PLAINS, false);
    w.setBlock(2, 63, 2, B.SAND);
    w.setBlock(2, 64, 2, B.CACTUS);
    w.setBlock(2, 65, 2, B.CACTUS);
    w.setBlock(3, 64, 2, B.STONE);
    expect(w.getBlock(2, 64, 2)).toBe(B.AIR);
    expect(w.getBlock(2, 65, 2)).toBe(B.AIR);
  });

  it('sugar cane needs water next to its ground and breaks in a chain', () => {
    const { w } = setup(PLAINS, false);
    w.setBlock(3, 63, 2, B.WATER);
    w.setBlock(2, 64, 2, B.SUGAR_CANE);
    w.setBlock(2, 65, 2, B.SUGAR_CANE);
    w.setBlock(2, 66, 2, B.SUGAR_CANE);
    expect(w.getBlock(2, 66, 2)).toBe(B.SUGAR_CANE);
    // Like Java Edition, the cane is not a direct neighbour of the water, so it
    // only notices on its next block update (here: a block placed beside it).
    w.setBlock(3, 63, 2, B.DIRT);
    expect(w.getBlock(2, 64, 2)).toBe(B.SUGAR_CANE);
    w.setBlock(1, 64, 2, B.STONE);
    for (let y = 64; y <= 66; y++) expect(w.getBlock(2, y, 2)).toBe(B.AIR);
  });

  it('a lily pad needs a water source below', () => {
    const { w } = setup(PLAINS, false);
    w.setBlock(0, 63, 0, B.WATER);
    w.setBlock(0, 64, 0, B.LILY_PAD);
    w.setBlock(0, 63, 0, B.DIRT);
    expect(w.getBlock(0, 64, 0)).toBe(B.AIR);
  });

  it('vines stay while attached or hanging from a vine, and fall when the wall goes', () => {
    const { w } = setup(PLAINS, false);
    for (let y = 64; y < 70; y++) w.setBlock(0, y, 0, B.STONE);
    // A vine on the east face of the stone column hangs from x = 1.
    w.setBlock(1, 69, 0, B.VINE_WEST);
    w.setBlock(1, 68, 0, B.VINE_WEST);
    expect(w.getBlock(1, 68, 0)).toBe(B.VINE_WEST);
    w.setBlock(0, 69, 0, B.AIR);
    w.setBlock(0, 68, 0, B.AIR);
    expect(w.getBlock(1, 69, 0)).toBe(B.AIR);
    expect(w.getBlock(1, 68, 0)).toBe(B.AIR);
  });

  it('dark-loving mushrooms break in bright light unless on podzol', () => {
    const { w } = setup(PLAINS, false);
    w.setBlock(4, 64, 4, B.RED_MUSHROOM); // full daylight: cannot be placed/kept
    w.setBlock(4, 65, 4, B.STONE);
    expect(w.getBlock(4, 64, 4)).toBe(B.AIR);
    w.setBlock(5, 63, 5, B.PODZOL);
    w.setBlock(5, 64, 5, B.RED_MUSHROOM);
    w.setBlock(5, 65, 5, B.STONE);
    expect(w.getBlock(5, 64, 5)).toBe(B.RED_MUSHROOM);
  });
});

describe('world simulation: random ticks', () => {
  it('grass spreads onto lit dirt', () => {
    const { w, sim } = setup();
    for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) w.setBlock(x, 63, z, B.DIRT);
    let grass = 0;
    for (let t = 0; t < 6000 && grass === 0; t++) {
      sim.tick();
      if (t % 50 === 0) for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) if (w.getBlock(x, 63, z) === B.GRASS_BLOCK) grass++;
    }
    expect(grass).toBeGreaterThan(0);
    expect(sim.stats.randomTicks).toBeGreaterThan(0);
  });

  it('only sections that hold something that changes by itself are asked, also when it comes later', () => {
    const w = flatWorld(1), c = w.getChunk(0, 0)!, at = (80 >> 4) + 4;
    w.setBlock(3, 80, 3, B.STONE);
    expect(c.restless[at]).toBe(0);
    w.setBlock(4, 80, 4, B.ICE);
    expect(c.restless[at]).toBe(1);
  });

  it('grass under an opaque block turns to dirt', () => {
    const { w, sim } = setup();
    for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) w.setBlock(x, 64, z, B.STONE);
    for (let t = 0; t < 400; t++) sim.tick();
    let dirt = 0;
    for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) if (w.getBlock(x, 63, z) === B.DIRT) dirt++;
    expect(dirt).toBeGreaterThan(10);
  });

  it('ice melts next to a light source', () => {
    const { w, sim } = setup();
    for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) w.setBlock(x, 63, z, B.ICE);
    // An enclosed lava source as the light (block light 15) directly above one ice block.
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) w.setBlock(8 + dx, 64, 8 + dz, B.STONE);
    w.setBlock(8, 64, 8, B.LAVA);
    expect(w.getBlockLight(8, 63, 8)).toBe(14);
    let t = 0;
    for (; t < 20000 && w.getBlock(8, 63, 8) === B.ICE; t++) sim.tick();
    expect(w.getBlock(8, 63, 8)).not.toBe(B.ICE); // melted (then lava on water hardens to stone)
    expect(w.getBlock(1, 63, 1)).toBe(B.ICE); // far from the light (block light <= 11 - 1)
  });
});

describe('world simulation: weather', () => {
  it('snow settles in cold biomes while it rains, and not in warm ones', () => {
    const cold = setup(SNOWY_PLAINS);
    cold.sim.setWeather('rain');
    for (let t = 0; t < 400; t++) cold.sim.tick();
    expect(cold.sim.stats.snowPlaced).toBeGreaterThan(0);
    let snow = 0;
    for (let x = -32; x < 48; x++) for (let z = -32; z < 48; z++) if (cold.w.getBlock(x, 64, z) === B.SNOW) snow++;
    expect(snow).toBe(cold.sim.stats.snowPlaced);

    const warm = setup(PLAINS);
    warm.sim.setWeather('rain');
    for (let t = 0; t < 400; t++) warm.sim.tick();
    expect(warm.sim.stats.snowPlaced).toBe(0);
    expect(warm.sim.precipitationAt(0, 64, 0)).toBe('rain');
    expect(cold.sim.precipitationAt(0, 64, 0)).toBe('snow');
  });

  it('no snow without rain; water freezes from the shore inward in cold biomes', () => {
    const { w, sim } = setup(SNOWY_PLAINS);
    sim.setWeather('clear', 100000);
    for (let x = 0; x < 8; x++) for (let z = 0; z < 8; z++) w.setBlock(x, 63, z, B.WATER);
    for (let t = 0; t < 6000; t++) sim.tick();
    expect(sim.stats.snowPlaced).toBe(0);
    expect(sim.stats.icePlaced).toBeGreaterThan(0);
    // Ice only formed where it touched the shore or earlier ice.
    let ice = 0;
    for (let x = 0; x < 8; x++) for (let z = 0; z < 8; z++) if (w.getBlock(x, 63, z) === B.ICE) ice++;
    expect(ice).toBe(sim.stats.icePlaced);
  });

  it('the weather cycle toggles rain when its timer runs out and reports the change', () => {
    const { sim } = setup(PLAINS, false);
    const seen: boolean[] = [];
    sim.onWeatherChanged = (w) => seen.push(w.raining);
    sim.setWeather('rain', 3);
    expect(seen).toEqual([true]);
    for (let t = 0; t < 3; t++) sim.tick();
    expect(sim.weather.raining).toBe(false);
    expect(seen).toEqual([true, false]);
    // A new clear spell lasts 12000..180000 ticks (vanilla).
    sim.tick();
    expect(sim.weather.rainTime).toBeGreaterThanOrEqual(12000 - 1);
    expect(sim.weather.rainTime).toBeLessThanOrEqual(180000);
  });
});

describe('game server: plant placement', () => {
  function server() {
    const world = flatWorld(2, 64);
    const s = new GameServer(world);
    const messages: ServerMessage[] = [];
    const p: ServerPlayer = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode: 'creative', send: (m) => { messages.push(m); } });
    p.onGround = true;
    s.addPlayer(p);
    return { world, s, p, messages };
  }

  it('places a lily pad on top of a water source it was clicked on', () => {
    const { world, s, p } = server();
    world.setBlock(3, 63, 0, B.WATER);
    p.inventory.setSlot(0, { item: 'blockbound:lily_pad', count: 1 });
    s.handle('p', { t: 'placeBlock', x: 3, y: 63, z: 0, face: FACE_UP });
    expect(world.getBlock(3, 64, 0)).toBe(B.LILY_PAD);
    // Not on solid ground.
    s.handle('p', { t: 'placeBlock', x: 4, y: 63, z: 0, face: FACE_UP });
    expect(world.getBlock(4, 64, 0)).toBe(B.AIR);
  });

  it('places both halves of a two-tall plant only with room above', () => {
    const { world, s, p } = server();
    p.inventory.setSlot(0, { item: 'blockbound:tall_grass', count: 1 });
    s.handle('p', { t: 'placeBlock', x: 3, y: 63, z: 0, face: FACE_UP });
    expect(world.getBlock(3, 64, 0)).toBe(B.TALL_GRASS);
    expect(world.getBlock(3, 65, 0)).toBe(B.TALL_GRASS_UPPER);
    world.setBlock(4, 65, 0, B.STONE);
    s.handle('p', { t: 'placeBlock', x: 4, y: 63, z: 0, face: FACE_UP });
    expect(world.getBlock(4, 64, 0)).toBe(B.AIR);
  });

  it('broadcasts weather changes to players', () => {
    const { s, messages } = server();
    expect(messages.some((m) => m.t === 'weather' && !m.raining)).toBe(true);
    s.sim.setWeather('thunder');
    expect(messages.some((m) => m.t === 'weather' && m.raining && m.thundering)).toBe(true);
  });
});
