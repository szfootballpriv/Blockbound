import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { FACE_UP } from '../../src/engine/tiles';
import { lootFor } from '../../src/interaction/breaking';
import { growColumn, growSapling, leavesConnected } from '../../src/server/plants';
import { Random } from '../../src/world/gen/random';
import type { ClientMessage } from '../../src/game/protocol';
import { flatWorld } from './helpers';

function setup() {
  const world = flatWorld(2, 64);
  const server = new GameServer(world, { seed: 5, spawn: { x: 10.5, y: 64, z: 10.5 } });
  const p = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode: 'survival', send: () => {} });
  p.onGround = true;
  server.addPlayer(p);
  const send = (m: ClientMessage) => server.handle('p', structuredClone(m));
  return { world, server, p, send };
}
const ticks = (s: GameServer, n: number) => { for (let i = 0; i < n; i++) s.tick(); };
const count = (s: GameServer, item: string) => [...s.entities.items.values()].filter((e) => e.stack.item === item).reduce((n, e) => n + e.stack.count, 0);

/** A small tree by hand: a 4-tall oak trunk with a 3x3 cap of leaves at the top. */
function tree(world: ReturnType<typeof flatWorld>, x: number, z: number, leaves = B.OAK_LEAVES) {
  for (let y = 64; y < 68; y++) world.setBlock(x, y, z, B.OAK_LOG);
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
    world.setBlock(x + dx, 68, z + dz, leaves);
    if (dx || dz) world.setBlock(x + dx, 67, z + dz, leaves);
  }
}

describe('leaves', () => {
  it('decay once their logs are cut, dropping saplings now and then, but placed leaves stay', () => {
    const { world, server } = setup();
    tree(world, 3, 3);
    tree(world, -4, -4, B.PERSISTENT_LEAVES.oak);
    expect(leavesConnected(world, 4, 68, 4)).toBe(true);
    for (let y = 64; y < 68; y++) { world.setBlock(3, y, 3, B.AIR); world.setBlock(-4, y, -4, B.AIR); }
    expect(leavesConnected(world, 4, 68, 4)).toBe(false);
    ticks(server, 4001);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      expect(world.getBlock(3 + dx, 68, 3 + dz)).toBe(B.AIR);
      expect(world.getBlock(-4 + dx, 68, -4 + dz)).toBe(B.PERSISTENT_LEAVES.oak);
    }
    expect(server.sim.stats.leavesDecayed).toBe(17);
  });

  it('a leaf still within 6 steps of another log keeps hanging on', () => {
    const { world, server } = setup();
    tree(world, 3, 3);
    world.setBlock(5, 68, 3, B.OAK_LOG); // a second log touching the canopy edge
    for (let y = 64; y < 68; y++) world.setBlock(3, y, 3, B.AIR);
    ticks(server, 4001);
    expect(world.getBlock(4, 68, 3)).toBe(B.OAK_LEAVES);
    expect(world.getBlock(2, 68, 2)).toBe(B.OAK_LEAVES);
  });

  it('placed from the inventory become persistent leaves that drop as the normal item with shears', () => {
    const { world, p, send } = setup();
    p.inventory.setSlot(0, { item: 'blockbound:birch_leaves', count: 1 });
    send({ t: 'placeBlock', x: 2, y: 63, z: 0, face: FACE_UP });
    expect(world.getBlock(2, 64, 0)).toBe(B.PERSISTENT_LEAVES.birch);
    expect(lootFor(B.PERSISTENT_LEAVES.birch, 'blockbound:shears', () => 0.5)).toEqual([{ item: 'blockbound:birch_leaves', count: 1 }]);
  });

  it('drop saplings 1 in 20 (jungle 1 in 40), sticks 1 in 50 and oak apples 1 in 200', () => {
    const r = new Random(9);
    const n = 40000;
    const tally = (id: number) => {
      const t: Record<string, number> = {};
      for (let i = 0; i < n; i++) for (const s of lootFor(id, null, () => r.next())) t[s.item] = (t[s.item] ?? 0) + 1;
      return t;
    };
    const oak = tally(B.OAK_LEAVES), jungle = tally(B.JUNGLE_LEAVES);
    expect(oak['blockbound:oak_sapling'] / n).toBeCloseTo(0.05, 2);
    expect(jungle['blockbound:jungle_sapling'] / n).toBeCloseTo(0.025, 2);
    expect(oak['blockbound:stick'] / n).toBeCloseTo(0.02, 2);
    expect(oak['blockbound:apple'] / n).toBeCloseTo(0.005, 2);
    expect(jungle['blockbound:apple']).toBeUndefined();
  });
});

describe('saplings', () => {
  it('are planted on soil and grow into a tree of their kind in the light', () => {
    const { world, server, p, send } = setup();
    p.inventory.setSlot(0, { item: 'blockbound:spruce_sapling', count: 1 });
    send({ t: 'placeBlock', x: 2, y: 63, z: 2, face: FACE_UP });
    expect(world.getBlock(2, 64, 2)).toBe(B.SAPLINGS.spruce[0]);
    // Random ticks: light 9+ and 1 in 7 advance to stage 1, then the tree.
    const sim = server.sim as unknown as { randomTick(x: number, y: number, z: number, id: number): void };
    for (let i = 0; i < 400 && !B.IS_LOG[world.getBlock(2, 64, 2)]; i++) sim.randomTick(2, 64, 2, world.getBlock(2, 64, 2));
    expect(world.getBlock(2, 64, 2)).toBe(B.SPRUCE_LOG);
    expect(world.getBlock(2, 63, 2)).toBe(B.DIRT);
    let leaves = 0;
    for (let y = 64; y < 80; y++) for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) if (world.getBlock(2 + dx, y, 2 + dz) === B.SPRUCE_LEAVES) leaves++;
    expect(leaves).toBeGreaterThan(10);
    expect(server.sim.stats.treesGrown).toBe(1);
  });

  it('do not grow in the dark or without room, and dark oak needs four in a square', () => {
    const { world, server } = setup();
    const r = new Random(3);
    world.setBlock(0, 64, 5, B.SAPLINGS.oak[1]);
    world.setBlock(0, 67, 5, B.STONE);
    expect(growSapling(world, 0, 64, 5, r)).toBe(false);
    expect(world.getBlock(0, 64, 5)).toBe(B.SAPLINGS.oak[1]);
    // Underground: no light, no growth however many ticks.
    world.setBlock(-6, 64, -6, B.SAPLINGS.birch[0]);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (let dy = 0; dy <= 1; dy++) if (dx || dz || dy) world.setBlock(-6 + dx, 64 + dy, -6 + dz, B.STONE);
    const sim = server.sim as unknown as { randomTick(x: number, y: number, z: number, id: number): void };
    for (let i = 0; i < 200; i++) sim.randomTick(-6, 64, -6, world.getBlock(-6, 64, -6));
    expect(world.getBlock(-6, 64, -6)).toBe(B.SAPLINGS.birch[0]);
    // One dark oak sapling: nothing. Four in a square: a dark oak with a 2x2 trunk.
    world.setBlock(8, 64, 8, B.SAPLINGS.dark_oak[1]);
    expect(growSapling(world, 8, 64, 8, r)).toBe(false);
    world.setBlock(9, 64, 8, B.SAPLINGS.dark_oak[0]);
    world.setBlock(8, 64, 9, B.SAPLINGS.dark_oak[0]);
    world.setBlock(9, 64, 9, B.SAPLINGS.dark_oak[1]);
    expect(growSapling(world, 9, 64, 9, r)).toBe(true);
    for (const [x, z] of [[8, 8], [9, 8], [8, 9], [9, 9]]) expect(world.getBlock(x, 64, z)).toBe(B.DARK_OAK_LOG);
  });
});

describe('sugar cane and cactus', () => {
  it('grow up to three blocks tall', () => {
    const { world } = setup();
    const r = new Random(1);
    world.setBlock(0, 63, 0, B.SAND);
    world.setBlock(1, 63, 0, B.WATER);
    world.setBlock(0, 64, 0, B.SUGAR_CANE);
    world.setBlock(5, 63, 5, B.SAND);
    world.setBlock(5, 64, 5, B.CACTUS);
    for (let i = 0; i < 500; i++) {
      for (let y = 64; y < 68; y++) {
        if (world.getBlock(0, y, 0) === B.SUGAR_CANE) growColumn(world, 0, y, 0, B.SUGAR_CANE, r);
        if (world.getBlock(5, y, 5) === B.CACTUS) growColumn(world, 5, y, 5, B.CACTUS, r);
      }
    }
    expect([64, 65, 66, 67].map((y) => world.getBlock(0, y, 0))).toEqual([B.SUGAR_CANE, B.SUGAR_CANE, B.SUGAR_CANE, B.AIR]);
    expect([64, 65, 66, 67].map((y) => world.getBlock(5, y, 5))).toEqual([B.CACTUS, B.CACTUS, B.CACTUS, B.AIR]);
  });

  it('a cactus that grows next to a block breaks off', () => {
    const { world, server } = setup();
    world.setBlock(5, 63, 5, B.SAND);
    world.setBlock(5, 64, 5, B.CACTUS);
    world.setBlock(6, 65, 5, B.STONE);
    const r = { nextInt: () => 0, next: () => 0 };
    expect(growColumn(world, 5, 64, 5, B.CACTUS, r)).toBe(true);
    ticks(server, 2);
    expect(world.getBlock(5, 65, 5)).toBe(B.AIR);
    expect(count(server, 'blockbound:cactus')).toBe(1);
  });
});
