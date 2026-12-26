import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { FACE_UP } from '../../src/engine/tiles';
import { lootFor } from '../../src/interaction/breaking';
import { STEW_FLOWERS } from '../../src/inventory/stew';
import { canSurvive } from '../../src/world/rules';
import { craftingResult, findCraftingRecipe } from '../../src/inventory/recipes';
import { getItem } from '../../src/inventory/items';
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
  const hold = (item: string, count = 1) => { p.inventory.setSlot(0, { item: `blockbound:${item}`, count }); p.inventory.select(0); };
  const sim = server.sim as unknown as { randomTick(x: number, y: number, z: number, id: number): void };
  const randomTicks = (x: number, y: number, z: number, n: number) => { for (let i = 0; i < n; i++) sim.randomTick(x, y, z, world.getBlock(x, y, z)); };
  return { world, server, p, send, hold, randomTicks };
}
const ticks = (s: GameServer, n: number) => { for (let i = 0; i < n; i++) s.tick(); };
const items = (s: GameServer, item: string) => [...s.entities.items.values()].filter((e) => e.stack.item === item).reduce((n, e) => n + e.stack.count, 0);

describe('farming', () => {
  it('a hoe tills grass and dirt into farmland (not under a block), and coarse dirt into dirt', () => {
    const { world, p, send, hold } = setup();
    hold('wooden_hoe');
    send({ t: 'placeBlock', x: 2, y: 63, z: 0, face: FACE_UP });
    expect(world.getBlock(2, 63, 0)).toBe(B.FARMLAND[0]);
    expect(p.inventory.slots[0]?.damage).toBe(1);
    world.setBlock(1, 63, 2, B.DIRT);
    send({ t: 'placeBlock', x: 1, y: 63, z: 2, face: 4 });
    expect(world.getBlock(1, 63, 2)).toBe(B.FARMLAND[0]);
    world.setBlock(-2, 64, 0, B.STONE);
    send({ t: 'placeBlock', x: -2, y: 63, z: 0, face: 0 });
    expect(world.getBlock(-2, 63, 0)).toBe(B.GRASS_BLOCK);
    world.setBlock(0, 63, -2, B.COARSE_DIRT);
    send({ t: 'placeBlock', x: 0, y: 63, z: -2, face: FACE_UP });
    expect(world.getBlock(0, 63, -2)).toBe(B.DIRT);
  });

  it('seeds plant only on farmland; wheat grows through 8 stages in the light and not in the dark', () => {
    const { world, send, hold, randomTicks } = setup();
    world.setBlock(2, 63, 0, B.FARMLAND[7]);
    hold('wheat_seeds', 2);
    send({ t: 'placeBlock', x: 1, y: 63, z: 1, face: FACE_UP });
    expect(world.getBlock(1, 64, 1)).toBe(B.AIR);
    send({ t: 'placeBlock', x: 2, y: 63, z: 0, face: FACE_UP });
    expect(world.getBlock(2, 64, 0)).toBe(B.WHEAT[0]);
    const seen = new Set<number>([B.WHEAT[0]]);
    for (let i = 0; i < 2000 && world.getBlock(2, 64, 0) !== B.WHEAT[7]; i++) { randomTicks(2, 64, 0, 1); seen.add(world.getBlock(2, 64, 0)); }
    expect(world.getBlock(2, 64, 0)).toBe(B.WHEAT[7]);
    expect([...seen].sort((a, b) => a - b)).toEqual([...B.WHEAT]); // every stage, one at a time
    // A crop in a sealed box never grows.
    world.setBlock(-5, 63, -5, B.FARMLAND[7]);
    world.setBlock(-5, 64, -5, B.WHEAT[0]);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (let dy = 0; dy <= 1; dy++) if (dx || dz || dy) world.setBlock(-5 + dx, 64 + dy, -5 + dz, B.STONE);
    randomTicks(-5, 64, -5, 500);
    expect(world.getBlock(-5, 64, -5)).toBe(B.WHEAT[0]);
  });

  it('grows fastest on watered farmland, slower in crossed rows (vanilla growth speed)', () => {
    const { world, server } = setup();
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) world.setBlock(dx, 63, 5 + dz, B.FARMLAND[7]);
    expect(server.sim.growthSpeed(0, 64, 5, B.WHEAT[0])).toBe(1 + 3 + 8 * 0.75);
    world.setBlock(0, 63, 5, B.FARMLAND[0]);
    expect(server.sim.growthSpeed(0, 64, 5, B.WHEAT[0])).toBe(1 + 1 + 8 * 0.75);
    world.setBlock(1, 64, 5, B.WHEAT[0]);
    expect(server.sim.growthSpeed(0, 64, 5, B.WHEAT[0])).toBe(8);
    world.setBlock(0, 64, 6, B.WHEAT[0]);
    expect(server.sim.growthSpeed(0, 64, 5, B.WHEAT[0])).toBe(4);
  });

  it('farmland is wet near water, dries out without it, and turns to dirt when dry and bare', () => {
    const { world, randomTicks } = setup();
    world.setBlock(0, 63, 3, B.FARMLAND[0]);
    world.setBlock(4, 63, 3, B.WATER);
    randomTicks(0, 63, 3, 1);
    expect(world.getBlock(0, 63, 3)).toBe(B.FARMLAND[7]);
    world.setBlock(4, 63, 3, B.DIRT);
    randomTicks(0, 63, 3, 7);
    expect(world.getBlock(0, 63, 3)).toBe(B.FARMLAND[0]);
    // With a crop on it, dry farmland stays.
    world.setBlock(0, 64, 3, B.WHEAT[2]);
    randomTicks(0, 63, 3, 3);
    expect(world.getBlock(0, 63, 3)).toBe(B.FARMLAND[0]);
    world.setBlock(0, 64, 3, B.AIR);
    randomTicks(0, 63, 3, 1);
    expect(world.getBlock(0, 63, 3)).toBe(B.DIRT);
  });

  it('a solid block on farmland turns it to dirt and pops the crop off', () => {
    const { world, server } = setup();
    world.setBlock(3, 63, 3, B.FARMLAND[7]);
    world.setBlock(3, 64, 3, B.WHEAT[3]);
    world.setBlock(3, 64, 3, B.STONE);
    expect(world.getBlock(3, 63, 3)).toBe(B.DIRT);
    world.setBlock(-3, 63, 3, B.FARMLAND[7]);
    world.setBlock(-3, 64, 3, B.WHEAT[3]);
    world.setBlock(-3, 63, 3, B.DIRT); // trampled under it
    ticks(server, 1);
    expect(world.getBlock(-3, 64, 3)).toBe(B.AIR);
    expect(items(server, 'blockbound:wheat_seeds')).toBe(1);
  });

  it('jumping onto farmland from a height tramples it', () => {
    const { world, p, send } = setup();
    world.setBlock(0, 63, 0, B.FARMLAND[7]);
    p.y = 63.9375; p.onGround = true;
    for (let k = 1; k <= 6; k++) send({ t: 'move', x: 0.5, y: 63.9375 + 3 - k * 0.5 + 0.5, z: 0.5, yaw: 0, pitch: 0, onGround: false, flying: false });
    send({ t: 'move', x: 0.5, y: 63.9375, z: 0.5, yaw: 0, pitch: 0, onGround: true, flying: false });
    expect(world.getBlock(0, 63, 0)).toBe(B.DIRT);
  });

  it('ripe wheat gives wheat and seeds; grass hides seeds 1 time in 8; three wheat bake bread', () => {
    const r = new Random(4);
    const rand = () => r.next();
    expect(lootFor(B.WHEAT[3], null, rand)).toEqual([{ item: 'blockbound:wheat_seeds', count: 1 }]);
    let seeds = 0, n = 0;
    for (let i = 0; i < 4000; i++) {
      const out = lootFor(B.WHEAT[7], null, rand);
      expect(out[0]).toEqual({ item: 'blockbound:wheat', count: 1 });
      seeds += out[1].count; n++;
    }
    expect(seeds / n).toBeCloseTo(1 + 3 * 4 / 7, 1);
    let found = 0;
    for (let i = 0; i < 40000; i++) found += lootFor(B.SHORT_GRASS, null, rand).length;
    expect(found / 40000).toBeCloseTo(0.125, 2);
    const W = { item: 'blockbound:wheat', count: 1 };
    expect(findCraftingRecipe([W, W, W, null, null, null, null, null, null], 3)?.result).toEqual({ item: 'blockbound:bread', count: 1 });
    expect(getItem('blockbound:bread')?.food).toEqual({ nutrition: 5, saturationModifier: 0.6 });
  });

  it('farmland carries flowers, saplings, grass and tall plants, but no sugar cane, cactus or bamboo', () => {
    const w = flatWorld(1, 64), id = (n: string) => B.blockByName(`blockbound:${n}`)!.id;
    w.setBlock(1, 63, 1, B.FARMLAND[7]);
    for (const n of ['poppy', 'torchflower', 'oak_sapling', 'cherry_sapling', 'short_grass', 'bush', 'dead_bush', 'pink_petals', 'azalea', 'wheat_0']) if (B.blockByName(`blockbound:${n}`)) expect(canSurvive(w, 1, 64, 1, id(n)), n).toBe(true);
    for (const n of ['sugar_cane', 'cactus', 'bamboo']) if (B.blockByName(`blockbound:${n}`)) expect(canSurvive(w, 1, 64, 1, id(n)), n).toBe(false);
  });

  it('a small flower turns mushroom stew into a suspicious one with the effect of that flower', () => {
    const S = (n: string) => ({ item: `blockbound:${n}`, count: 1 });
    Object.keys(STEW_FLOWERS).forEach((f, i) => {
      const grid = [S('red_mushroom'), { item: f, count: 1 }, S('bowl'), S('brown_mushroom')];
      expect(craftingResult(grid, 2), f).toEqual({ ...S('suspicious_stew'), data: i + 1 });
    });
    expect(craftingResult([S('red_mushroom'), S('bowl'), S('brown_mushroom'), null], 2)).toEqual(S('mushroom_stew'));
  });
});
