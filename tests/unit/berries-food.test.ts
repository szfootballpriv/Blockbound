import { SECTION_ZERO } from '../../src/world/constants';
import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { FACE_UP, TILE_NAMES } from '../../src/engine/tiles';
import { lootFor } from '../../src/interaction/breaking';
import { findCraftingRecipe, findSmeltingRecipe } from '../../src/inventory/recipes';
import { getItem } from '../../src/inventory/items';
import { createPhysicsState, tickPhysics, type MoveInput } from '../../src/player/physics';
import { canSurvive } from '../../src/world/rules';
import { Random } from '../../src/world/gen/random';
import type { ClientMessage } from '../../src/game/protocol';
import { flatWorld } from './helpers';

const bush = B.SWEET_BERRY_BUSH;
function setup() {
  const world = flatWorld(2, 64);
  const server = new GameServer(world, { seed: 7, spawn: { x: 10.5, y: 64, z: 10.5 } });
  server.mobs.spawning = false;
  const p = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 4.5, gameMode: 'survival', send: () => {} });
  p.onGround = true;
  server.addPlayer(p);
  const send = (m: ClientMessage) => server.handle('p', structuredClone(m));
  const hold = (item: string | null, count = 1) => { p.inventory.setSlot(0, item ? { item: `blockbound:${item}`, count } : null); p.inventory.select(0); };
  const sim = server.sim as unknown as { randomTick(x: number, y: number, z: number, id: number): void };
  const randomTicks = (x: number, y: number, z: number, n: number) => { for (let i = 0; i < n; i++) sim.randomTick(x, y, z, world.getBlock(x, y, z)); };
  return { world, server, p, send, hold, randomTicks };
}
const ticks = (s: GameServer, n: number) => { for (let i = 0; i < n; i++) s.tick(); };
const dropped = (s: GameServer, item: string) => [...s.entities.items.values()].filter((e) => e.stack.item === `blockbound:${item}`).reduce((n, e) => n + e.stack.count, 0);
const grid3 = (cells: (string | null)[]) => cells.map((c) => (c ? { item: `blockbound:${c}`, count: 1 } : null));

describe('sweet berry bush', () => {
  it('has four ages, all textured, a short age-0 box and no collision', () => {
    expect(bush.length).toBe(4);
    for (let age = 0; age < 4; age++) {
      expect(B.BERRY_AGE[bush[age]]).toBe(age);
      expect(TILE_NAMES).toContain(`sweet_berry_bush_stage${age}`);
      expect(B.BLOCKS[bush[age]].collisionBox).toBeNull();
    }
    expect(B.BLOCKS[bush[0]].selectionBox?.[4]).toBe(0.5);
    expect(B.BLOCKS[bush[3]].selectionBox?.[4]).toBe(1);
    expect(B.BERRY_AGE[B.STONE]).toBe(-1);
  });

  it('is planted from berries on dirt, grass or farmland and nowhere else', () => {
    const { world, send, hold, p } = setup();
    hold('sweet_berries', 3);
    send({ t: 'placeBlock', x: 0, y: 63, z: 0, face: FACE_UP });
    expect(world.getBlock(0, 64, 0)).toBe(bush[0]);
    expect(p.inventory.slots[0]?.count).toBe(2);
    world.setBlock(2, 63, 0, B.STONE);
    send({ t: 'placeBlock', x: 2, y: 63, z: 0, face: FACE_UP });
    expect(world.getBlock(2, 64, 0)).toBe(B.AIR);
    for (const soil of [B.DIRT, B.GRASS_BLOCK, B.blockIdByName('blockbound:farmland'), B.blockIdByName('blockbound:farmland_7')]) {
      world.setBlock(4, 63, 0, soil);
      expect(canSurvive(world, 4, 64, 0, bush[2])).toBe(true);
    }
    world.setBlock(4, 63, 0, B.SAND);
    expect(canSurvive(world, 4, 64, 0, bush[2])).toBe(false);
  });

  it('drops berries only when grown: none at ages 0-1, 1-2 at age 2, 2-3 at age 3', () => {
    const rng = new Random(1);
    const counts = (age: number) => {
      const seen = new Set<number>();
      for (let i = 0; i < 200; i++) {
        const loot = lootFor(bush[age], null, () => rng.next());
        seen.add(loot.reduce((n, s) => n + (s.item === 'blockbound:sweet_berries' ? s.count : 0), 0));
        expect(loot.every((s) => s.item === 'blockbound:sweet_berries')).toBe(true);
      }
      return [...seen].sort();
    };
    expect(counts(0)).toEqual([0]);
    expect(counts(1)).toEqual([0]);
    expect(counts(2)).toEqual([1, 2]);
    expect(counts(3)).toEqual([2, 3]);
  });

  it('is harvested with right-click: back to age 1, 1-2 berries at age 2 and 2-3 at age 3', () => {
    const { world, server, send, hold } = setup();
    hold(null);
    const totals = { 2: new Set<number>(), 3: new Set<number>() };
    for (let i = 0; i < 40; i++) {
      for (const age of [2, 3] as const) {
        for (const e of [...server.entities.items.keys()]) server.entities.items.delete(e);
        world.setBlock(1, 64, 0, bush[age]);
        send({ t: 'placeBlock', x: 1, y: 64, z: 0, face: FACE_UP });
        expect(world.getBlock(1, 64, 0)).toBe(bush[1]);
        totals[age].add(dropped(server, 'sweet_berries'));
      }
    }
    expect([...totals[2]].sort()).toEqual([1, 2]);
    expect([...totals[3]].sort()).toEqual([2, 3]);
    // An age-1 bush has nothing to pick; right-click with berries plants elsewhere instead.
    world.setBlock(1, 64, 0, bush[1]);
    for (const e of [...server.entities.items.keys()]) server.entities.items.delete(e);
    send({ t: 'placeBlock', x: 1, y: 64, z: 0, face: FACE_UP });
    expect(world.getBlock(1, 64, 0)).toBe(bush[1]);
    expect(dropped(server, 'sweet_berries')).toBe(0);
  });

  it('grows one age on bone meal up to 3; bone meal on a young bush does not pick it', () => {
    const { world, send, hold, p } = setup();
    world.setBlock(1, 64, 0, bush[0]);
    hold('bone_meal', 10);
    for (const want of [1, 2, 3]) {
      send({ t: 'placeBlock', x: 1, y: 64, z: 0, face: FACE_UP });
      expect(world.getBlock(1, 64, 0)).toBe(bush[want]);
    }
    expect(p.inventory.slots[0]?.count).toBe(7);
    // Fully grown: bone meal is not used, and the click picks the berries.
    send({ t: 'placeBlock', x: 1, y: 64, z: 0, face: FACE_UP });
    expect(p.inventory.slots[0]?.count).toBe(7);
    expect(world.getBlock(1, 64, 0)).toBe(bush[1]);
  });

  it('grows on random ticks in light 9 or more, about one tick in five, and stops at 3', () => {
    const { world, randomTicks } = setup();
    world.setBlock(1, 64, 0, bush[0]);
    randomTicks(1, 64, 0, 200);
    expect(world.getBlock(1, 64, 0)).toBe(bush[3]);
    // In the dark it stays put.
    const dark = setup();
    for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) dark.world.setBlock(x, 66, z, B.STONE);
    for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) for (let y = 64; y <= 65; y++) if (Math.abs(x) === 3 || Math.abs(z) === 3) dark.world.setBlock(x, y, z, B.STONE);
    dark.world.setBlock(1, 64, 0, bush[0]);
    dark.randomTicks(1, 64, 0, 200);
    expect(dark.world.getBlock(1, 64, 0)).toBe(bush[0]);
  });

  it('slows a player walking through it to a crawl', () => {
    const w = flatWorld();
    const walk: MoveInput = { forward: 1, strafe: 0, jump: false, descend: false, sprint: false, yaw: 0 };
    const free = createPhysicsState(0.5, 64, 0.5);
    for (let i = 0; i < 20; i++) tickPhysics(free, walk, w);
    for (let z = -12; z <= 0; z++) w.setBlock(0, 64, z, bush[1]);
    const slow = createPhysicsState(0.5, 64, 0.5);
    for (let i = 0; i < 20; i++) tickPhysics(slow, walk, w);
    const freeDist = 0.5 - free.z, slowDist = 0.5 - slow.z;
    expect(slow.stuck).toBe(bush[1]);
    expect(slowDist).toBeGreaterThan(0.1);
    expect(slowDist).toBeLessThan(freeDist * 0.4);
  });

  it('pokes a moving player for 1 damage at ages 1-3, but not one standing still or in an age-0 bush', () => {
    const { world, server, send, p } = setup();
    const move = (x: number, z: number) => send({ t: 'move', x, y: 64, z, yaw: 0, pitch: 0, onGround: true, flying: false });
    world.setBlock(0, 64, 4, bush[0]);
    for (let i = 0; i < 20; i++) { move(0.5 + (i % 2) * 0.05, 4.5); ticks(server, 1); }
    expect(p.stats.health).toBe(20);
    world.setBlock(0, 64, 4, bush[2]);
    for (let i = 0; i < 10; i++) ticks(server, 1); // standing still
    expect(p.stats.health).toBe(20);
    move(0.6, 4.5); ticks(server, 1);
    expect(p.stats.health).toBe(19);
    // Damage immunity: the next poke lands only once the hurt cooldown is over.
    for (let i = 0; i < 30; i++) { move(0.5 + (i % 2) * 0.05, 4.5); ticks(server, 1); }
    expect(p.stats.health).toBeLessThan(19);
    expect(p.stats.health).toBeGreaterThanOrEqual(15);
  });

  it('hurts a mob that moves through it', () => {
    const { world, server } = setup();
    world.setBlock(3, 64, 0, bush[3]);
    const cow = server.mobs.spawn('cow', 3.5, 64, 0.5)!;
    const before = cow.health;
    for (let i = 0; i < 4; i++) { cow.x = 3.5 + (i % 2) * 0.05; ticks(server, 1); }
    expect(cow.health).toBeLessThan(before);
  });

  it('burns, and fire spreads to it', () => {
    for (const id of bush) { expect(B.IGNITE_ODDS[id]).toBe(60); expect(B.BURN_ODDS[id]).toBe(100); }
  });
});

describe('rabbit and fish food', () => {
  it('have vanilla nutrition and saturation', () => {
    const food = (id: string) => getItem(`blockbound:${id}`)?.food;
    expect(food('sweet_berries')).toMatchObject({ nutrition: 2, saturationModifier: 0.1 });
    expect(food('rabbit')).toMatchObject({ nutrition: 3, saturationModifier: 0.3 });
    expect(food('cooked_rabbit')).toMatchObject({ nutrition: 5, saturationModifier: 0.6 });
    expect(food('rabbit_stew')).toMatchObject({ nutrition: 10, saturationModifier: 0.6 });
    expect(food('cod')).toMatchObject({ nutrition: 2, saturationModifier: 0.1 });
    expect(food('cooked_cod')).toMatchObject({ nutrition: 5, saturationModifier: 0.6 });
    expect(food('salmon')).toMatchObject({ nutrition: 2, saturationModifier: 0.1 });
    expect(food('cooked_salmon')).toMatchObject({ nutrition: 6, saturationModifier: 0.8 });
    expect(getItem('blockbound:rabbit_stew')?.maxStack).toBe(1);
    expect(getItem('blockbound:rabbit_hide')?.food).toBeFalsy();
    expect(getItem('blockbound:rabbit_foot')?.displayName).toBe("Rabbit's Foot");
    for (const id of ['sweet_berries', 'rabbit', 'cooked_rabbit', 'rabbit_stew', 'rabbit_hide', 'rabbit_foot', 'cod', 'cooked_cod', 'salmon', 'cooked_salmon']) expect(TILE_NAMES).toContain(id);
  });

  it('cook in the furnace', () => {
    for (const [raw, cooked] of [['rabbit', 'cooked_rabbit'], ['cod', 'cooked_cod'], ['salmon', 'cooked_salmon']]) {
      expect(findSmeltingRecipe(`blockbound:${raw}`)?.result).toBe(`blockbound:${cooked}`);
    }
  });

  it('craft: four hides make leather; rabbit stew from either mushroom', () => {
    expect(findCraftingRecipe(grid3(['rabbit_hide', 'rabbit_hide', null, 'rabbit_hide', 'rabbit_hide', null, null, null, null]), 3)?.result).toEqual({ item: 'blockbound:leather', count: 1 });
    for (const m of ['brown_mushroom', 'red_mushroom']) {
      const r = findCraftingRecipe(grid3([null, 'cooked_rabbit', null, 'carrot', 'baked_potato', m, null, 'bowl', null]), 3);
      expect(r?.result).toEqual({ item: 'blockbound:rabbit_stew', count: 1 });
    }
  });

  it('rabbit stew leaves its bowl behind', () => {
    const { p, send, server } = setup();
    p.stats.food = 4;
    p.inventory.setSlot(0, { item: 'blockbound:rabbit_stew', count: 1 });
    p.inventory.select(0);
    send({ t: 'startUse' });
    ticks(server, 40);
    expect(p.stats.food).toBe(14);
    expect(p.inventory.slots[0]).toEqual({ item: 'blockbound:bowl', count: 1 });
  });
});

describe('sweet berry patches', () => {
  it('generate in taigas as ripe bushes on grass blocks with air above', async () => {
    const { OverworldGenerator } = await import('../../src/world/gen/OverworldGenerator');
    const g = new OverworldGenerator(1);
    const r = g.generate(-8, -15);
    const get = (x: number, y: number, z: number) => r.sections[(y >> 4) + SECTION_ZERO]?.[((y & 15) << 8) | (z << 4) | x] ?? B.AIR;
    let n = 0;
    for (let y = 1; y < 255; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      const id = get(x, y, z);
      if (B.BERRY_AGE[id] < 0) continue;
      n++;
      expect(id).toBe(bush[3]);
      expect(get(x, y - 1, z)).toBe(B.GRASS_BLOCK);
    }
    expect(n).toBeGreaterThanOrEqual(8);
  });
});
