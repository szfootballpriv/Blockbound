import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { findCraftingRecipe, fuelTicks } from '../../src/inventory/recipes';
import { Furnace, FURNACE_FUEL, FURNACE_INPUT } from '../../src/server/blockEntities';
import type { ClientMessage } from '../../src/game/protocol';
import { flatWorld } from './helpers';

function setup(gameMode: 'survival' | 'creative' = 'survival') {
  const world = flatWorld(2, 64);
  const server = new GameServer(world, { seed: 5, spawn: { x: 10.5, y: 64, z: 10.5 } });
  const p = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode, send: () => {} });
  p.onGround = true;
  server.addPlayer(p);
  const send = (m: ClientMessage) => server.handle('p', structuredClone(m));
  /** Use the held item looking at the point (x, y, z). */
  const useAt = (x: number, y: number, z: number) => {
    const dx = x - p.x, dy = y - (p.y + 1.62), dz = z - p.z;
    const len = Math.hypot(dx, dy, dz);
    send({ t: 'useItem', yaw: Math.atan2(-dx, -dz), pitch: Math.asin(dy / len) });
  };
  const hold = (item: string, count = 1) => { p.inventory.setSlot(0, { item: `blockbound:${item}`, count }); p.inventory.select(0); };
  return { world, server, p, send, useAt, hold };
}
const ticks = (s: GameServer, n: number) => { for (let i = 0; i < n; i++) s.tick(); };

describe('buckets', () => {
  it('are crafted from three iron ingots in a V', () => {
    const I = { item: 'blockbound:iron_ingot', count: 1 };
    expect(findCraftingRecipe([I, null, I, null, I, null, null, null, null], 3)?.result).toEqual({ item: 'blockbound:bucket', count: 1 });
  });

  it('scoop up a water source and pour it out again', () => {
    const { world, server, p, useAt, hold } = setup();
    world.setBlock(0, 63, -2, B.WATER);
    hold('bucket', 3);
    useAt(0.5, 63.85, -1.5);
    expect(world.getBlock(0, 63, -2)).toBe(B.AIR);
    expect(p.inventory.slots[0]).toEqual({ item: 'blockbound:bucket', count: 2 });
    expect(p.inventory.findSlot('blockbound:water_bucket')).toBeGreaterThan(0);
    // Pour it on the grass two blocks east: it lands on top of the clicked block.
    hold('water_bucket');
    useAt(2.5, 64, 0.5);
    expect(world.getBlock(2, 64, 0)).toBe(B.WATER);
    expect(p.inventory.slots[0]).toEqual({ item: 'blockbound:bucket', count: 1 });
    // The new source spreads (once the emptied hole is filled: water seeks nearby drops first).
    world.setBlock(0, 63, -2, B.DIRT);
    ticks(server, 10);
    expect(B.FLUID_KIND[world.getBlock(3, 64, 0)]).toBe(B.FLUID_WATER);
  });

  it('only take sources, look through flowing fluid, and do nothing at the sky', () => {
    const { world, p, useAt, hold } = setup();
    world.setBlock(0, 63, -2, B.WATER_LEVELS[3]);
    hold('bucket');
    useAt(0.5, 63.5, -1.5);
    expect(world.getBlock(0, 63, -2)).toBe(B.WATER_LEVELS[3]);
    useAt(0.5, 90, -1.5);
    expect(p.inventory.slots[0]).toEqual({ item: 'blockbound:bucket', count: 1 });
  });

  it('carry lava, wash plants away when poured, and fuel a furnace for 1000 seconds leaving the bucket', () => {
    const { world, p, useAt, hold } = setup();
    world.setBlock(0, 63, -2, B.LAVA);
    hold('bucket');
    useAt(0.5, 63.85, -1.5);
    expect(p.inventory.slots[0]?.item).toBe('blockbound:lava_bucket');
    world.setBlock(2, 64, 0, B.SHORT_GRASS);
    world.setBlock(0, 64, 2, B.DANDELION);
    // Clicking a replaceable plant pours into its cell.
    useAt(2.5, 64.2, 0.5);
    expect(world.getBlock(2, 64, 0)).toBe(B.LAVA);
    expect(fuelTicks('blockbound:lava_bucket')).toBe(20000);
    const f = new Furnace(0, 0, 0);
    f.items[FURNACE_FUEL] = { item: 'blockbound:lava_bucket', count: 1 };
    f.items[FURNACE_INPUT] = { item: 'blockbound:raw_iron', count: 1 };
    f.tick();
    expect(f.litTime).toBeGreaterThan(19990);
    expect(f.items[FURNACE_FUEL]).toEqual({ item: 'blockbound:bucket', count: 1 });
  });

  it('in creative keep the empty bucket and do not run out', () => {
    const { world, p, useAt, hold } = setup('creative');
    world.setBlock(0, 63, -2, B.WATER);
    hold('bucket');
    useAt(0.5, 63.85, -1.5);
    expect(world.getBlock(0, 63, -2)).toBe(B.AIR);
    expect(p.inventory.slots[0]).toEqual({ item: 'blockbound:bucket', count: 1 });
    expect(p.inventory.findSlot('blockbound:water_bucket')).toBeGreaterThanOrEqual(0);
    hold('water_bucket');
    useAt(2.5, 64, 0.5);
    expect(world.getBlock(2, 64, 0)).toBe(B.WATER);
    expect(p.inventory.slots[0]?.item).toBe('blockbound:water_bucket');
  });

  it('cannot pour into a solid block or out of reach', () => {
    const { world, p, useAt, hold } = setup();
    hold('water_bucket');
    useAt(0.5, 64, -12.5);
    expect(p.inventory.slots[0]?.item).toBe('blockbound:water_bucket');
    expect(world.getBlock(0, 64, -12)).toBe(B.AIR);
  });
});
