import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { FACE_UP } from '../../src/engine/tiles';
import { findCraftingRecipe } from '../../src/inventory/recipes';
import type { ClientMessage, GameMode, ServerMessage } from '../../src/game/protocol';
import { flatWorld } from './helpers';

function setup(mode: GameMode = 'survival') {
  const world = flatWorld(2, 64);
  const server = new GameServer(world, { seed: 5, spawn: { x: 10.5, y: 64, z: 10.5 } });
  server.mobs.spawning = false;
  const messages: ServerMessage[] = [];
  const p = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode: mode, send: (m) => { messages.push(structuredClone(m)); } });
  p.onGround = true;
  server.addPlayer(p);
  const send = (m: ClientMessage) => server.handle('p', structuredClone(m));
  const hold = (item: string, count = 1) => { p.inventory.setSlot(0, { item: `blockbound:${item}`, count }); p.inventory.select(0); };
  return { world, server, p, send, hold, messages };
}
const ticks = (s: GameServer, n: number) => { for (let i = 0; i < n; i++) s.tick(); };

describe('bone meal', () => {
  it('a bone crafts into three', () => {
    expect(findCraftingRecipe([{ item: 'blockbound:bone', count: 1 }, null, null, null], 2)?.result).toEqual({ item: 'blockbound:bone_meal', count: 3 });
  });

  it('grows wheat 2-5 stages per use until ripe, using one each time, with sparkles', () => {
    const { world, p, send, hold, messages } = setup();
    world.setBlock(1, 63, -1, B.FARMLAND[7]);
    world.setBlock(1, 64, -1, B.WHEAT[0]);
    hold('bone_meal', 10);
    send({ t: 'placeBlock', x: 1, y: 64, z: -1, face: FACE_UP });
    const age = B.WHEAT_AGE[world.getBlock(1, 64, -1)];
    expect(age).toBeGreaterThanOrEqual(2);
    expect(age).toBeLessThanOrEqual(5);
    expect(p.inventory.slots[0]?.count).toBe(9);
    expect(messages.some((m) => m.t === 'fx' && m.kind === 'bonemeal' && m.count === 15)).toBe(true);
    let used = 1;
    while (B.WHEAT_AGE[world.getBlock(1, 64, -1)] < 7) { send({ t: 'placeBlock', x: 1, y: 64, z: -1, face: FACE_UP }); used++; }
    expect(used).toBeLessThanOrEqual(4);
    // Ripe wheat takes no more bone meal.
    const left = p.inventory.slots[0]!.count;
    send({ t: 'placeBlock', x: 1, y: 64, z: -1, face: FACE_UP });
    expect(p.inventory.slots[0]!.count).toBe(left);
  });

  it('saplings grow a stage about 45% of the time and eventually become a tree', () => {
    const { world, send, hold } = setup();
    const [s0] = B.SAPLINGS.oak;
    world.setBlock(2, 64, -2, s0);
    hold('bone_meal', 64);
    let uses = 0;
    while (world.getBlock(2, 64, -2) !== B.OAK_LOG && uses < 60) { send({ t: 'placeBlock', x: 2, y: 64, z: -2, face: FACE_UP }); uses++; }
    expect(world.getBlock(2, 64, -2)).toBe(B.OAK_LOG);
    expect(uses).toBeGreaterThanOrEqual(2);
  });

  it('on a grass block sprouts grass and flowers around; short grass grows tall', () => {
    const { world, send, hold } = setup();
    hold('bone_meal', 5);
    send({ t: 'placeBlock', x: 2, y: 63, z: -2, face: FACE_UP });
    let plants = 0;
    for (let x = -6; x <= 10; x++) for (let z = -10; z <= 6; z++) {
      const id = world.getBlock(x, 64, z);
      if (id !== B.AIR) { plants++; expect(B.getBlock(id).renderType).not.toBe('cube'); }
    }
    expect(plants).toBeGreaterThan(10);
    world.setBlock(0, 64, -3, B.SHORT_GRASS);
    send({ t: 'placeBlock', x: 0, y: 64, z: -3, face: FACE_UP });
    expect([world.getBlock(0, 64, -3), world.getBlock(0, 65, -3)]).toEqual([B.TALL_GRASS, B.TALL_GRASS_UPPER]);
  });

  it('does nothing (and is kept) on stone; creative does not use it up', () => {
    const s = setup();
    s.hold('bone_meal', 3);
    s.send({ t: 'placeBlock', x: 0, y: 63, z: -2, face: FACE_UP });
    s.world.setBlock(0, 63, -2, B.STONE);
    s.send({ t: 'placeBlock', x: 0, y: 63, z: -2, face: FACE_UP });
    expect(s.p.inventory.slots[0]?.count).toBe(2); // the first was on grass
    const c = setup('creative');
    c.world.setBlock(1, 64, -1, B.SHORT_GRASS);
    c.hold('bone_meal', 1);
    c.send({ t: 'placeBlock', x: 1, y: 64, z: -1, face: FACE_UP });
    expect(c.world.getBlock(1, 64, -1)).toBe(B.TALL_GRASS);
    expect(c.p.inventory.slots[0]?.count).toBe(1);
  });
});

describe('milk', () => {
  it('a bucket on a cow fills with milk; drinking it clears effects and gives the bucket back', () => {
    const { server, p, send, hold, messages } = setup();
    const cow = server.spawnMob('cow', 1.5, 64, -1)!;
    hold('bucket', 2);
    send({ t: 'interact', id: cow.id });
    expect(p.inventory.slots[0]).toEqual({ item: 'blockbound:bucket', count: 1 });
    expect(p.inventory.slots.some((s) => s?.item === 'blockbound:milk_bucket')).toBe(true);
    expect(messages.some((m) => m.t === 'fx' && m.kind === 'milk')).toBe(true);
    // Drink: poisoned and hungry before, clean after 32 ticks; drinkable at full food too.
    p.inventory.select(p.inventory.slots.findIndex((s) => s?.item === 'blockbound:milk_bucket'));
    p.stats.addEffect('poison', 200);
    p.stats.addEffect('hunger', 200);
    p.stats.food = 20;
    send({ t: 'startUse' });
    ticks(server, 31);
    expect(p.stats.effects.size).toBe(2);
    ticks(server, 2);
    expect(p.stats.effects.size).toBe(0);
    expect(p.inventory.selectedStack()).toEqual({ item: 'blockbound:bucket', count: 1 });
  });

  it('a baby cow cannot be milked; a sheep neither', () => {
    const { server, p, send, hold } = setup();
    const calf = server.spawnMob('cow', 1.5, 64, -1)!;
    calf.baby = true;
    const sheep = server.spawnMob('sheep', -1.5, 64, -1)!;
    hold('bucket', 1);
    send({ t: 'interact', id: calf.id });
    send({ t: 'interact', id: sheep.id });
    expect(p.inventory.slots[0]).toEqual({ item: 'blockbound:bucket', count: 1 });
  });
});

describe('log orientation', () => {
  it('a log lies along the axis of the clicked face and still drops and picks as the log', async () => {
    const { lootFor } = await import('../../src/interaction/breaking');
    const { world, p, send, hold } = setup();
    hold('oak_log', 10);
    // Clicking the top of a block: upright. Clicking an east/west face: along X. North/south: along Z.
    send({ t: 'placeBlock', x: 1, y: 63, z: -1, face: FACE_UP });
    expect(B.getBlock(world.getBlock(1, 64, -1)).name).toBe('blockbound:oak_log');
    send({ t: 'placeBlock', x: 1, y: 64, z: -1, face: 0 });
    expect(B.getBlock(world.getBlock(2, 64, -1)).name).toBe('blockbound:oak_log_x');
    send({ t: 'placeBlock', x: 1, y: 64, z: -1, face: 5 });
    expect(B.getBlock(world.getBlock(1, 64, -2)).name).toBe('blockbound:oak_log_z');
    const x = world.getBlock(2, 64, -1);
    expect(B.IS_LOG[x]).toBe(1);
    expect(lootFor(x, null, () => 0.5).map((s) => s.item)).toEqual(['blockbound:oak_log']);
    expect(B.getBlock(x).item).toBe('blockbound:oak_log');
    expect(B.getBlock(x).burnOdds).toBeGreaterThan(0);
    void p;
  });
});
