import { describe, expect, it } from 'vitest';
import { rig, type Rig } from './circuits';
import { rsBlock } from '../../src/world/blocks';
import type { RailShape } from '../../src/world/redstoneBlocks';
import type { CartType } from '../../src/mobs/carts';
import { CHUNK_SIZE } from '../../src/world/constants';

/** The floor is at 63: rails lie at 64. */
const Y = 64;
const shape = (c: Rig, x: number, z: number, y = Y) => c.st('rail', x, y, z).shape;
const lay = (c: Rig, x: number, z: number, y = Y, kind = 'rail', s: RailShape = 'north_south') => c.set(x, y, z, rsBlock({ kind: 'rail', rail: kind as 'rail', shape: s, powered: false }));
const cart = (c: Rig, x: number, z: number, type: CartType = 'minecart', y = Y) => c.server.addCart(type, x + 0.5, y + 0.0625, z + 0.5);
/** A straight line along x, powered with blocks of redstone under every rail that is `gold`. */
function line(c: Rig, x0: number, x1: number, z: number, gold: (x: number) => boolean = () => false): void {
  for (let x = x0; x <= x1; x++) { if (gold(x)) { c.set(x, Y - 1, z, 'redstone_block'); lay(c, x, z, Y, 'powered_rail', 'east_west'); } else lay(c, x, z, Y, 'rail', 'east_west'); }
}

describe('how rails lie', () => {
  it('join up straight, round corners and up a step, whatever way they were laid', () => {
    const c = rig();
    lay(c, 5, 5); lay(c, 6, 5);
    expect([shape(c, 5, 5), shape(c, 6, 5)]).toEqual(['east_west', 'east_west']);
    lay(c, 7, 5); lay(c, 7, 6);
    expect(shape(c, 7, 5)).toBe('south_west');
    expect(shape(c, 7, 6)).toBe('north_south');
    // Up onto a block: the one below rises to it.
    c.set(7, Y, 7, 'stone'); lay(c, 7, 7, Y + 1);
    expect(shape(c, 7, 6)).toBe('ascending_south');
    expect(shape(c, 7, 7, Y + 1)).toBe('north_south');
    // All four corners of a ring.
    for (const [x, z] of [[2, 2], [3, 2], [4, 2], [4, 3], [4, 4], [3, 4], [2, 4], [2, 3]]) lay(c, x + 8, z + 8);
    expect([shape(c, 10, 10), shape(c, 12, 10), shape(c, 12, 12), shape(c, 10, 12)]).toEqual(['south_east', 'south_west', 'north_west', 'north_east']);
  });

  it('a junction of three ways changes its mind with a signal', () => {
    const c = rig();
    lay(c, 5, 5); lay(c, 7, 5); lay(c, 6, 6); lay(c, 6, 5);
    const off = shape(c, 6, 5);
    expect(off).toBe('south_east');
    c.lever(6, Y, 4); c.use(6, Y, 4);
    expect(shape(c, 6, 5)).toBe('south_west');
    c.use(6, Y, 4);
    expect(shape(c, 6, 5)).toBe('south_east');
  });

  it('break when what they lie on is gone, and special rails have no corners', () => {
    const c = rig();
    lay(c, 5, 5, Y, 'powered_rail'); lay(c, 6, 5); lay(c, 5, 6);
    expect(['north_south', 'east_west']).toContain(shape(c, 5, 5));
    c.set(5, Y - 1, 5, 0); c.run(2);
    expect(c.name(5, Y, 5)).toBe('air');
    expect([...c.server.entities.items.values()].map((e) => e.stack.item)).toEqual(['blockbound:powered_rail']);
  });

  it('a powered rail hands its signal on for eight more, also uphill, and an activator rail does not take it from a powered one', () => {
    const c = rig();
    for (let x = 2; x <= 14; x++) lay(c, x, 5, Y, 'powered_rail', 'east_west');
    c.lever(2, Y, 4); c.use(2, Y, 4);
    const on = () => Array.from({ length: 13 }, (_, i) => (c.st('rail', 2 + i, Y, 5).powered ? 1 : 0)).join('');
    expect(on()).toBe('1111111110000');
    c.use(2, Y, 4);
    expect(on()).toBe('0000000000000');
    lay(c, 3, 5, Y, 'activator_rail', 'east_west');
    c.use(2, Y, 4);
    expect(c.st('rail', 2, Y, 5).powered).toBe(true);
    expect(c.st('rail', 3, Y, 5).powered).toBe(false);
  });
});

describe('minecarts', () => {
  it('run at eight blocks a second at the most, and powered rails without a signal stop them', () => {
    const c = rig(3);
    line(c, -30, 30, 5, (x) => x % 3 === 0);
    const m = cart(c, -29, 5);
    m.vx = 0.2;
    c.run(30);
    const x = m.x;
    c.run(20);
    expect(m.x - x).toBeCloseTo(8, 1);
    expect(m.z).toBeCloseTo(5.5, 6);
    expect(m.y).toBeCloseTo(Y + 0.0625, 6);
    // Now a rail with no signal: it brakes within a couple of blocks.
    for (let bx = Math.floor(m.x) + 2; bx < Math.floor(m.x) + 5; bx++) { c.set(bx, Y - 1, 5, 'stone'); lay(c, bx, 5, Y, 'powered_rail', 'east_west'); }
    for (let bx = Math.floor(m.x) + 5; bx < 28; bx++) { c.set(bx, Y - 1, 5, 'stone'); lay(c, bx, 5, Y, 'rail', 'east_west'); }
    c.run(60);
    const stop = m.x;
    c.run(20);
    expect(m.x).toBe(stop);
    expect(m.vx).toBe(0);
  });

  it('a powered rail at a wall sends off one that stands on it', () => {
    const c = rig();
    c.set(1, Y, 5, 'stone');
    line(c, 2, 14, 5, (x) => x === 2);
    c.set(2, Y - 1, 5, 'stone');
    const m = cart(c, 2, 5);
    c.run(20);
    expect(m.x).toBe(2.5);
    c.lever(2, Y, 4); c.use(2, Y, 4);
    c.run(40);
    expect(m.x).toBeGreaterThan(6);
  });

  it('goes round corners, up and down slopes, and keeps to the track', () => {
    const c = rig();
    // A ring with a hill in it, and powered rails to keep it going.
    const ring: [number, number][] = [];
    for (let x = 2; x <= 12; x++) ring.push([x, 2]);
    for (let z = 3; z <= 12; z++) ring.push([12, z]);
    for (let x = 11; x >= 2; x--) ring.push([x, 12]);
    for (let z = 11; z >= 3; z--) ring.push([2, z]);
    const high = (x: number, z: number) => (z === 12 && x >= 5 && x <= 8 ? 1 : 0);
    for (const [x, z] of ring) if (high(x, z)) c.set(x, Y, z, 'redstone_block');
    for (const [x, z] of ring) { const gold = (z === 2 && x > 3 && x < 11) || (x === 12 && z > 5 && z < 9) || (x === 2 && z > 4 && z < 9), up = high(x, z) > 0; if (gold) c.set(x, Y - 1, z, 'redstone_block'); lay(c, x, z, Y + high(x, z), gold || up ? 'powered_rail' : 'rail', x === 2 || x === 12 ? 'north_south' : 'east_west'); }
    expect(shape(c, 4, 12)).toBe('ascending_east');
    expect(shape(c, 9, 12)).toBe('ascending_west');
    const m = cart(c, 6, 2);
    m.vx = 0.3;
    const seen = new Set<string>();
    let laps = 0, was = m.x, top = 0;
    for (let i = 0; i < 700; i++) {
      c.run(1);
      const bx = Math.floor(m.x), bz = Math.floor(m.z);
      seen.add(`${bx},${bz}`);
      top = Math.max(top, m.y);
      expect(ring.some(([x, z]) => x === bx && z === bz), `off the track at ${m.x} ${m.y} ${m.z}`).toBe(true);
      if (bz === 2 && was < 6.5 && m.x >= 6.5) laps++;
      was = m.x;
    }
    expect(seen.size).toBe(ring.length);
    expect(laps).toBeGreaterThan(3);
    expect(top).toBeCloseTo(Y + 1.0625, 3);
  });

  it('off the rails it stops soon, falls, and hurts whoever sits in it', () => {
    const c = rig();
    for (let x = 4; x <= 8; x++) for (let y = Y; y < Y + 8; y++) c.set(x, y, 5, 'stone');
    for (let x = 4; x <= 8; x++) lay(c, x, 5, Y + 8, 'rail', 'east_west');
    const m = cart(c, 5, 5, 'minecart', Y + 8), { p } = c.player(5.5, Y + 8, 6.5);
    expect(c.server.getOn(p, m)).toBe(true);
    m.vx = 0.39;
    for (let i = 0; i < 60 && m.y > Y + 0.001; i++) c.run(1);
    expect(m.x).toBeGreaterThan(9);
    expect(p.stats.health).toBe(20 - 5);
    c.run(20);
    expect(m.onGround).toBe(true);
    expect(m.y).toBeCloseTo(Y, 3);
    const x = m.x;
    c.run(20);
    expect(Math.abs(m.x - x)).toBeLessThan(0.02);
  });

  it('one can sit in it, push it on with the keys, and get out beside the track', () => {
    const c = rig();
    line(c, 1, 14, 5);
    const m = cart(c, 6, 5), { p, send } = c.player(6.5, Y, 7);
    send({ t: 'interact', id: m.id });
    c.run(1);
    expect(p.riding).toBe(m.id);
    expect(p.y).toBeCloseTo(m.y + 0.1875 - 0.6, 5);
    for (let i = 0; i < 60; i++) { send({ t: 'ride', forward: 1, strafe: 0, yaw: -Math.PI / 2, pitch: 0, sneak: false }); c.run(1); }
    expect(m.vx).toBeGreaterThan(0.03);
    expect(m.x).toBeGreaterThan(6.9);
    send({ t: 'ride', forward: 0, strafe: 0, yaw: 0, pitch: 0, sneak: true });
    expect(p.riding).toBeNull();
    expect(Math.abs(p.z - 5.5)).toBeGreaterThan(0.9);
    expect(p.y).toBe(Y);
  });

  it('picks up an animal in its way, an activator rail puts it out again', () => {
    const c = rig();
    line(c, 1, 14, 5, (x) => x < 6);
    c.set(12, Y - 1, 5, 'redstone_block'); lay(c, 12, 5, Y, 'activator_rail', 'east_west');
    const m = cart(c, 2, 5), pig = c.server.mobs.spawn('pig', 8.5, Y, 5.5);
    pig.noAi = false;
    m.vx = 0.3;
    let rode = false;
    for (let i = 0; i < 80; i++) { c.run(1); if (pig.vehicle === m) { rode = true; expect(pig.y).toBeCloseTo(m.y + 0.1875, 5); } }
    expect(rode).toBe(true);
    expect(pig.vehicle).toBeNull();
  });

  it('four and a half hearts of blows break it, in creative one, and it drops itself with what is in it', () => {
    const c = rig();
    line(c, 1, 14, 5);
    const m = cart(c, 6, 5, 'chest_minecart'), k = cart(c, 10, 5, 'hopper_minecart');
    m.hold!.items[4] = { item: 'blockbound:diamond', count: 3, ench: undefined };
    const { p } = c.player(6.5, Y, 7);
    c.server.mobs.hurt(m, 4, { cause: 'player', player: p });
    expect(m.removed).toBe(false);
    c.server.mobs.hurt(m, 4, { cause: 'player', player: p });
    expect(m.removed).toBe(true);
    const lying = () => [...c.server.entities.items.values()].map((e) => `${e.stack.item.slice(11)}*${e.stack.count}`).sort();
    expect(lying()).toEqual(['chest_minecart*1', 'diamond*3']);
    p.gameMode = 'creative';
    c.server.mobs.hurt(k, 1, { cause: 'player', player: p });
    expect(k.removed).toBe(true);
    expect(lying()).toHaveLength(2);
  });

  it('carts push each other, one with a furnace pulls the rest along for three minutes a coal', () => {
    const c = rig(3);
    line(c, -20, 40, 5);
    const a = cart(c, 0, 5, 'furnace_minecart'), b = cart(c, 2, 5), { p, hold, send } = c.player(-1.5, Y, 5.5);
    hold('coal', 2);
    send({ t: 'interact', id: a.id });
    expect(p.inventory.slots[0]!.count).toBe(1);
    expect(a.cart!.fuel).toBe(3600);
    p.x = -18;
    const far: number[] = [];
    for (let i = 0; i < 10; i++) { c.run(10); far.push(a.x); }
    expect(far[9] - far[8]).toBeCloseTo(2, 1); // four blocks a second
    expect(b.x).toBeGreaterThan(a.x + 0.9);
    expect(b.x - a.x).toBeLessThan(12); // (it rolls ahead until it is caught up with)
  });
});

describe('what carts do with redstone', () => {
  it('a detector rail knows one is there, and a comparator how full it is', () => {
    const c = rig();
    for (let x = 3; x <= 9; x++) lay(c, x, 5, Y, x === 6 ? 'detector_rail' : 'rail', 'east_west');
    c.lamp(6, Y, 4); c.comparator(6, Y, 6, 'south'); c.wire(6, Y, 7);
    const m = cart(c, 4, 5, 'chest_minecart');
    c.run(5);
    expect(c.lit(6, Y, 4)).toBe(false);
    for (let i = 0; i < 27; i++) m.hold!.items[i] = { item: 'blockbound:stone', count: 64 };
    m.x = 6.5;
    c.run(30);
    expect(c.lit(6, Y, 4)).toBe(true);
    expect(c.power(6, Y, 7)).toBe(15);
    m.x = 8.5;
    c.run(30);
    expect(c.lit(6, Y, 4)).toBe(false);
    expect(c.power(6, Y, 7)).toBe(0);
  });

  it('a hopper empties a cart that waits over it, and fills one from above; a cart with a hopper picks things up unless a rail stops it', () => {
    const c = rig();
    // Under the rail a hopper that draws from the cart, with a chest beside it.
    c.set(5, Y - 1, 5, rsBlock({ kind: 'hopper', facing: 'east', enabled: true })); c.set(6, Y - 1, 5, 'chest');
    lay(c, 5, 5, Y, 'rail', 'north_south');
    const m = cart(c, 5, 5, 'chest_minecart');
    m.hold!.items[0] = { item: 'blockbound:diamond', count: 5 };
    c.run(60);
    expect(m.hold!.items[0]).toBeNull();
    expect(c.server.blockEntities.chestAt(6, Y - 1, 5)!.items[0]).toMatchObject({ item: 'blockbound:diamond', count: 5 });
    // One with a hopper takes a stack that lies on the track, and out of a chest above it.
    lay(c, 9, 5, Y, 'activator_rail', 'north_south');
    const h = cart(c, 9, 5, 'hopper_minecart');
    c.server.entities.spawnItem(9.5, Y + 0.3, 5.5, { item: 'blockbound:stick', count: 20 }, [0, 0, 0]);
    c.set(9, Y + 1, 5, 'chest');
    c.server.blockEntities.chestAt(9, Y + 1, 5)!.items[3] = { item: 'blockbound:apple', count: 4 };
    c.run(12);
    expect(h.hold!.items.filter(Boolean).map((s) => `${s!.item.slice(11)}*${s!.count}`).sort()).toEqual(['apple*4', 'stick*20']);
    c.lever(10, Y, 5); c.use(10, Y, 5);
    c.run(2);
    expect(h.cart!.open).toBe(false);
    c.server.blockEntities.chestAt(9, Y + 1, 5)!.items[3] = { item: 'blockbound:bread', count: 1 };
    c.run(10);
    expect(h.hold!.items.filter(Boolean)).toHaveLength(2);
    c.use(10, Y, 5); c.run(10);
    expect(h.hold!.items.filter(Boolean)).toHaveLength(3);
  });

  it('TNT goes off four seconds after an activator rail lights it, and the rails stay', () => {
    const c = rig();
    for (let x = 2; x <= 12; x++) lay(c, x, 5, Y, x === 7 ? 'activator_rail' : 'rail', 'east_west');
    c.set(7, Y, 8, 'dirt');
    const m = cart(c, 7, 5, 'tnt_minecart');
    c.run(5);
    expect(m.cart!.fuse).toBe(-1);
    c.lever(7, Y, 4); c.use(7, Y, 4);
    c.run(78);
    expect(m.removed).toBe(false);
    c.run(5);
    expect(m.removed).toBe(true);
    for (let x = 2; x <= 12; x++) expect(c.name(x, Y, 5)).toMatch(/rail/);
    expect(c.name(7, Y, 7)).toBe('air');
    expect(c.name(7, Y, 8)).toBe('air');
  });

  it('a dispenser sets one on the rails', () => {
    const c = rig();
    c.set(4, Y, 5, rsBlock({ kind: 'dispenser', facing: 'east', triggered: false }));
    line(c, 5, 12, 5);
    c.server.blockEntities.chestAt(4, Y, 5)!.items[0] = { item: 'blockbound:minecart', count: 1 };
    c.lever(4, Y, 4); c.use(4, Y, 4);
    c.run(6);
    const all = [...c.server.mobs.mobs.values()];
    expect(all.map((m) => m.type)).toEqual(['minecart']);
    expect(Math.floor(all[0].x)).toBe(5);
    expect(c.server.blockEntities.chestAt(4, Y, 5)!.items[0]).toBeNull();
  });
});

describe('carts are kept', () => {
  it('through a save, with what they hold and who sits in them', () => {
    const c = rig();
    line(c, 1, 14, 5);
    const a = cart(c, 3, 5, 'chest_minecart'), b = cart(c, 6, 5), f = cart(c, 9, 5, 'furnace_minecart'), pig = c.server.mobs.spawn('pig', 6.5, Y, 5.5);
    a.hold!.items[7] = { item: 'blockbound:diamond_sword', count: 1, damage: 9, name: 'Mine', ench: { sharpness: 3 } };
    pig.mount(b);
    f.cart!.fuel = 500; f.cart!.px = 1;
    const saved = [a, b, f].map((m) => JSON.parse(JSON.stringify(m.save())));
    for (const m of [a, b, f]) c.server.mobs.remove(m);
    expect(c.server.mobs.mobs.size).toBe(0);
    const [x, y, z] = saved.map((s) => c.server.mobs.load(s)!);
    expect(x.hold!.items[7]).toEqual({ item: 'blockbound:diamond_sword', count: 1, damage: 9, name: 'Mine', ench: { sharpness: 3 } });
    expect(y.passengers.map((p) => p.type)).toEqual(['pig']);
    expect(z.cart).toMatchObject({ fuel: 500, px: 1 });
  });

  it('and cross the borders of chunks without getting lost or doubled', () => {
    const c = rig(3);
    line(c, -40, 40, 5, (x) => x % 4 === 0);
    const m = cart(c, -38, 5, 'chest_minecart');
    m.hold!.items[0] = { item: 'blockbound:diamond', count: 9 };
    m.vx = 0.3;
    for (let i = 0; i < 160; i++) { c.run(1); expect([...c.server.mobs.mobs.values()].filter((o) => o.cart)).toHaveLength(1); }
    expect(m.x).toBeGreaterThan(CHUNK_SIZE);
    expect(m.hold!.items[0]).toMatchObject({ count: 9 });
  });
});
