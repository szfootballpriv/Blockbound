import { describe, expect, it } from 'vitest';
import { rig, type Rig } from './circuits';
import * as B from '../../src/world/blocks';
import { rsBlock, type Horizontal, type Way } from '../../src/world/blocks';
import type { ItemStack } from '../../src/inventory/Inventory';
import type { Hopper } from '../../src/server/blockEntities';

/**
 * Machines as players build them, out of nothing but the blocks: no part of
 * the game knows any of these. The ground is at 63.
 */
const Y = 64;
const item = (name: string, count = 1, more: Partial<ItemStack> = {}): ItemStack => ({ item: `blockbound:${name}`, count, ...more });
const parts = (g: Rig) => {
  const { set } = g, be = g.server.blockEntities;
  return {
    sticky: (x: number, y: number, z: number, facing: Way, sticky = true) => set(x, y, z, rsBlock({ kind: 'piston', sticky, facing, extended: false })),
    torch: (x: number, y: number, z: number, attach: Horizontal | null = null) => set(x, y, z, rsBlock({ kind: 'torch', attach, lit: true })),
    wallLever: (x: number, y: number, z: number, facing: Horizontal) => set(x, y, z, rsBlock({ kind: 'lever', face: 'wall', facing, powered: false })),
    observer: (x: number, y: number, z: number, facing: Way) => set(x, y, z, rsBlock({ kind: 'observer', facing, powered: false })),
    hopper: (x: number, y: number, z: number, facing: Horizontal | 'down' = 'down') => { set(x, y, z, rsBlock({ kind: 'hopper', facing, enabled: true })); return be.chestAt(x, y, z) as Hopper; },
    dispenser: (x: number, y: number, z: number, facing: Way, ...items: ItemStack[]) => { set(x, y, z, rsBlock({ kind: 'dispenser', facing, triggered: false } as never)); const c = be.chestAt(x, y, z)!; items.forEach((s, i) => { c.items[i] = s; }); return c; },
    chest: (x: number, y: number, z: number, ...items: ItemStack[]) => { set(x, y, z, 'chest'); const c = be.chestAt(x, y, z)!; items.forEach((s, i) => { c.items[i] = s; }); return c; },
    door: (x: number, z: number, kind = 'iron', facing: Horizontal = 'south') => {
      const low = B.BLOCKS.find((b) => { const d = B.DOOR_STATE[b.id]; return d && d.kind === kind && d.half === 'lower' && d.facing === facing && !d.open && d.hinge === 'left' && !d.powered; })!.id;
      set(x, Y, z, low); set(x, Y + 1, z, B.doorBlock({ ...B.DOOR_STATE[low]!, half: 'upper' }));
    },
    open: (x: number, z: number) => B.DOOR_STATE[g.get(x, Y, z)]!.open,
  };
};
const count = (c: { items: (ItemStack | null)[] }, name?: string) => c.items.reduce((n, it) => n + (it && (!name || it.item === `blockbound:${name}`) ? it.count : 0), 0);
const lying = (g: Rig, name: string) => [...g.server.entities.items.values()].reduce((n, e) => n + (e.stack.item === `blockbound:${name}` ? e.stack.count : 0), 0);
/** How often something changes in so many ticks. */
const flips = (g: Rig, ticks: number, what: () => unknown) => { let was = what(), n = 0; for (let i = 0; i < ticks; i++) { g.run(1); const is = what(); if (is !== was) n++; was = is; } return n; };

describe('doors and bridges', () => {
  it('an iron door opens for whoever steps on the plate before it or behind it, and closes after them', () => {
    const g = rig(), t = parts(g);
    t.door(5, 5);
    g.set(5, Y, 4, 'stone_pressure_plate'); g.set(5, Y, 6, 'stone_pressure_plate');
    const w = g.player(5.5, Y, 1.5);
    g.run(3); expect(t.open(5, 5)).toBe(false);
    for (const z of [4.5, 6.5]) {
      w.p.z = z; g.run(3); expect(t.open(5, 5)).toBe(true);
      w.p.z = 9.5; g.run(25); expect(t.open(5, 5)).toBe(false);
    }
  });

  it('a door of four blocks in the wall: pistons draw it aside and shut it again', () => {
    const g = rig(), t = parts(g), door = () => [4, 5].flatMap((x) => [0, 1].map((d) => g.name(x, Y + d, 8)));
    for (const d of [0, 1]) { t.sticky(2, Y + d, 8, 'east'); g.set(3, Y + d, 8, 'stone_bricks'); t.sticky(7, Y + d, 8, 'west'); g.set(6, Y + d, 8, 'stone_bricks'); }
    // Shut as long as the torches burn: one under each upper piston's block, put out by dust in the ground.
    for (let x = 1; x <= 8; x++) g.set(x, Y - 1, 6, B.AIR);
    for (const x of [1, 8]) { g.set(x, Y - 1, 7, B.AIR); g.wire(x, Y - 1, 7); g.set(x, Y + 1, 8, 'stone'); t.torch(x, Y, 8); }
    for (let x = 1; x <= 8; x++) g.wire(x, Y - 1, 6);
    g.set(4, Y, 7, 'stone_pressure_plate');
    g.run(20);
    expect(door()).toEqual(Array(4).fill('stone_bricks'));
    const w = g.player(4.5, Y, 2.5);
    for (let i = 0; i < 3; i++) {
      w.p.z = 7.5; g.run(12);
      expect(door()).toEqual(Array(4).fill('air'));
      w.p.z = 2.5; g.run(40);
      expect(door()).toEqual(Array(4).fill('stone_bricks'));
    }
    let bricks = 0;
    for (let x = 0; x < 12; x++) for (let y = Y - 1; y < Y + 4; y++) for (let z = 5; z < 12; z++) if (g.name(x, y, z) === 'stone_bricks') bricks++;
    expect(bricks).toBe(4);
  });

  it('a drawbridge comes up out of the moat, and goes down again', () => {
    const g = rig(), t = parts(g), way = () => [10, 11, 12, 13].map((x) => g.name(x, Y - 1, 20));
    for (let x = 10; x <= 13; x++) { g.set(x, Y - 1, 20, B.AIR); g.set(x, Y - 2, 20, 'oak_planks'); t.sticky(x, Y - 3, 20, 'up'); }
    // Dust in the ground over the blocks beside the pistons, with a lever at the end of it.
    for (let x = 9; x <= 13; x++) g.wire(x, Y - 2, 21);
    g.lever(8, Y - 2, 21);
    g.run(5); expect(way()).toEqual(Array(4).fill('air'));
    for (let i = 0; i < 2; i++) {
      g.use(8, Y - 2, 21); g.run(5); expect(way()).toEqual(Array(4).fill('oak_planks'));
      g.use(8, Y - 2, 21); g.run(5); expect(way()).toEqual(Array(4).fill('air'));
    }
  });

  it('a lock opens for one combination of its four levers and for no other', () => {
    const g = rig(), t = parts(g), code = [true, false, true, true];
    // Every lever that is wrong gives a signal to the line; a torch at its end is lit when there is none.
    for (let x = 2; x <= 10; x++) g.wire(x, Y, 4);
    code.forEach((on, i) => {
      const x = 2 + i * 2;
      if (on) { g.set(x, Y, 6, 'stone'); t.torch(x, Y, 5, 'south'); t.wallLever(x, Y, 7, 'south'); } else g.lever(x, Y, 5);
    });
    g.set(11, Y, 4, 'stone'); t.torch(12, Y, 4, 'west');
    t.door(13, 4);
    let now = [false, false, false, false];
    for (let n = 0; n < 16; n++) {
      const want = [0, 1, 2, 3].map((i) => (n >> i & 1) === 1);
      want.forEach((on, i) => { if (on !== now[i]) g.use(2 + i * 2, Y, code[i] ? 7 : 5); });
      now = want;
      g.run(12);
      expect([want, t.open(13, 4)]).toEqual([want, want.every((on, i) => on === code[i])]);
    }
  });
});

describe('clocks and pulses', () => {
  it('a comparator that takes from itself never comes to rest, two observers that watch each other neither, and two hoppers pass a thing to and fro', () => {
    const g = rig(3), t = parts(g);
    g.set(1, Y, 2, 'redstone_block'); g.comparator(2, Y, 2, 'east', true); g.wire(3, Y, 2); g.wire(3, Y, 3); g.wire(2, Y, 3);
    // (Its dust: 15 down to 13 at the side; what is left is 2, then 15 again.)
    expect(flips(g, 100, () => g.power(3, Y, 2))).toBeGreaterThanOrEqual(40);
    t.observer(10, Y, 2, 'east'); t.observer(11, Y, 2, 'west');
    expect(flips(g, 100, () => g.st('observer', 10, Y, 2).powered)).toBeGreaterThanOrEqual(20);
    const a = t.hopper(20, Y, 2, 'east'); t.hopper(21, Y, 2, 'west'); a.items[0] = item('stick');
    g.comparator(20, Y, 3, 'south'); g.wire(20, Y, 4);
    // One waits 7 ticks after it was given something (vanilla: 8, the one it came in counted).
    const at: number[] = []; let was = g.power(20, Y, 4);
    for (let i = 0; i < 160; i++) { g.run(1); const is = g.power(20, Y, 4); if (is !== was) at.push(i); was = is; }
    expect(at.length).toBeGreaterThanOrEqual(20);
    expect(new Set(at.slice(2).map((x, i) => x - at[i + 1]))).toEqual(new Set([7]));
  });

  it('a long signal becomes one short pulse, and the same every time', () => {
    const g = rig();
    // The signal, less itself a moment later.
    g.lever(1, Y, 10); g.wire(2, Y, 10); g.wire(2, Y, 11); g.wire(2, Y, 12); g.wire(3, Y, 12);
    g.comparator(3, Y, 10, 'east', true); g.repeater(3, Y, 11, 'north', 2);
    g.lamp(4, Y, 10);
    for (let i = 0; i < 3; i++) {
      g.use(1, Y, 10);
      let on = 0, ups = 0, was = false;
      for (let k = 0; k < 60; k++) { g.run(1); const l = g.lit(4, Y, 10); if (l && !was) ups++; if (l) on++; was = l; }
      expect(ups).toBe(1); expect(on).toBeGreaterThanOrEqual(4); expect(on).toBeLessThanOrEqual(12);
      g.use(1, Y, 10); g.run(20);
      expect(g.lit(4, Y, 10)).toBe(false);
    }
  });
});

describe('farms and furnaces', () => {
  it('a furnace that feeds itself: raw iron and coal in, iron out, and not one lost', () => {
    const g = rig(), t = parts(g);
    t.chest(5, Y + 3, 5, item('raw_iron', 12)); t.hopper(5, Y + 2, 5);
    g.set(5, Y + 1, 5, 'furnace');
    t.chest(7, Y + 2, 5, item('coal', 3)); t.hopper(7, Y + 1, 5, 'west'); t.hopper(6, Y + 1, 5, 'west');
    t.hopper(5, Y, 5, 'east'); const out = t.chest(6, Y, 5);
    g.run(12 * 200 + 200);
    expect(count(out, 'iron_ingot')).toBe(12);
    expect(count(out)).toBe(12);
  });

  it('a button lets the water out over a field, which carries the harvest into a chest', () => {
    const g = rig(), t = parts(g), z = 20;
    const store = t.chest(9, Y - 2, z), low = t.hopper(9, Y - 1, z);
    for (let x = 2; x <= 9; x++) for (const dz of [-1, 1]) for (const y of [Y, Y + 1]) g.set(x, y, z + dz, 'glass'); // (two high: what breaks off hops)
    g.set(10, Y, z, 'glass'); g.set(10, Y + 1, z, 'glass');
    for (let x = 3; x <= 8; x++) { g.set(x, Y - 1, z, B.FARMLAND[7]); g.set(x, Y, z, B.WHEAT[7]); }
    const tank = t.dispenser(2, Y, z, 'east', item('water_bucket'));
    g.set(1, Y, z, 'stone'); g.set(1, Y + 1, z, 'stone_button');
    g.use(1, Y + 1, z); g.run(200);
    expect(count(tank, 'bucket')).toBe(1);
    for (let x = 3; x <= 8; x++) expect(g.name(x, Y, z)).toMatch(/water/);
    g.use(1, Y + 1, z); g.run(200);
    expect(count(tank, 'water_bucket')).toBe(1);
    for (let x = 3; x <= 8; x++) expect(g.name(x, Y, z)).toBe('air');
    // Six ears of wheat, with their seeds.
    expect(count(store, 'wheat') + count(low, 'wheat') + lying(g, 'wheat')).toBe(6);
    expect(count(store, 'wheat') + count(low, 'wheat')).toBeGreaterThanOrEqual(5);
    expect(count(store, 'wheat_seeds') + count(low, 'wheat_seeds')).toBeGreaterThan(0);
  });

  it('sugar cane that has grown is cut by itself, and grows again', () => {
    const g = rig(), t = parts(g);
    g.set(4, Y - 1, 24, 'water'); g.set(5, Y, 24, 'sugar_cane'); g.set(5, Y + 1, 24, 'sugar_cane');
    t.sticky(5, Y + 1, 23, 'south', false); t.observer(5, Y + 2, 23, 'south');
    g.set(5, Y + 1, 22, 'stone'); g.wire(5, Y + 2, 22);
    g.run(30);
    for (let i = 1; i <= 3; i++) {
      g.set(5, Y + 1, 24, 'sugar_cane'); g.set(5, Y + 2, 24, 'sugar_cane');
      g.run(30);
      expect([0, 1, 2].map((d) => g.name(5, Y + d, 24))).toEqual(['sugar_cane', 'air', 'air']);
      expect(lying(g, 'sugar_cane')).toBe(i * 2);
      expect(g.st('piston', 5, Y + 1, 23).extended).toBe(false);
    }
  });
});

describe('carts at work', () => {
  it('a cart fills up at one end of the line, is sent off with a button, and is emptied at the other', () => {
    const g = rig(), t = parts(g), z = 28;
    const rail = (x: number, kind = 'rail') => g.set(x, Y, z, rsBlock({ kind: 'rail', rail: kind as 'rail', shape: 'east_west', powered: false }));
    // Stops: a powered rail without a signal, with a wall behind it. In between, one that always pushes.
    for (let x = 2; x <= 16; x++) rail(x, x === 2 || x === 16 || x === 8 || x === 9 ? 'powered_rail' : 'rail');
    for (const x of [8, 9]) g.set(x, Y - 1, z, 'redstone_block');
    g.set(1, Y, z, 'stone'); g.set(17, Y, z, 'stone');
    const from = t.chest(2, Y + 2, z, item('cobblestone', 40)); t.hopper(2, Y + 1, z);
    t.hopper(16, Y - 1, z); const to = t.chest(16, Y - 2, z);
    g.set(2, Y, z + 1, 'stone_button'); g.set(16, Y, z + 1, 'stone_button');
    const cart = g.server.addCart('chest_minecart', 2.5, Y + 0.0625, z + 0.5);
    for (let trip = 1; trip <= 2; trip++) {
      g.run(8 * 15);
      const load = count(cart.hold!);
      expect(load).toBeGreaterThanOrEqual(12);
      expect(Math.floor(cart.x)).toBe(2);
      g.use(2, Y, z + 1); g.run(100);
      expect(Math.floor(cart.x)).toBe(16);
      g.run(8 * 45);
      expect(count(cart.hold!)).toBe(0);
      expect(count(to)).toBeGreaterThanOrEqual(load);
      g.use(16, Y, z + 1); g.run(100);
      expect(Math.floor(cart.x)).toBe(2);
    }
    const all = count(from) + count(to) + count(cart.hold!) + count(g.server.blockEntities.chestAt(2, Y + 1, z)!) + count(g.server.blockEntities.chestAt(16, Y - 1, z)!);
    expect(all).toBe(40);
  });
});

describe('machines and the edge of what is loaded', () => {
  it('stop with their chunks and go on when these are back: nothing doubled, nothing lost', () => {
    const g = rig(2), t = parts(g);
    // A clock in one chunk drives a dropper in the next, which hands sticks into a hopper line in a third.
    g.repeater(12, Y, 4, 'east', 4); g.wire(13, Y, 4); g.wire(13, Y, 5); g.repeater(12, Y, 5, 'west', 4); g.wire(11, Y, 5); g.wire(11, Y, 4);
    g.wire(14, Y, 4); g.wire(15, Y, 4);
    g.set(16, Y, 4, 'dropper');
    const s = g.st('dropper' as 'dispenser', 16, Y, 4); g.set(16, Y, 4, rsBlock({ ...s, facing: 'east' } as never));
    const src = g.server.blockEntities.chestAt(16, Y, 4)!;
    src.items[0] = item('stick', 30);
    for (let x = 17; x <= 33; x++) t.hopper(x, Y, 4, 'east');
    t.chest(34, Y, 4);
    g.lever(10, Y, 4); g.use(10, Y, 4); g.run(3); g.use(10, Y, 4);
    const total = () => { let n = lying(g, 'stick'); for (let x = 16; x <= 34; x++) { const c = g.server.blockEntities.chestAt(x, Y, 4); if (c) n += count(c); } return n; };
    g.run(100);
    expect(total()).toBe(30);
    expect(count(src)).toBeLessThan(30);
    for (const cx of [1, 2, 0, 1]) {
      const chunk = g.world.getChunk(cx, 0)!;
      g.world.removeChunk(cx, 0);
      g.run(37);
      g.world.addChunk(chunk);
      g.run(23);
      expect(total()).toBe(30);
    }
    g.run(1500);
    expect(total()).toBe(30);
    expect(count(g.server.blockEntities.chestAt(34, Y, 4)!)).toBe(30);
  });
});
