import { describe, expect, it } from 'vitest';
import { rig, type Rig } from './circuits';
import * as B from '../../src/world/blocks';
import { rsBlock, type Horizontal } from '../../src/world/blocks';
import type { ItemStack } from '../../src/inventory/Inventory';
import { BlockEntityManager, Hopper } from '../../src/server/blockEntities';

const item = (name: string, count = 1, more: Partial<ItemStack> = {}): ItemStack => ({ item: `blockbound:${name}`, count, ...more });
const tools = (r: Rig) => {
  const { server: s, set, world: w } = r;
  const hopper = (x: number, y: number, z: number, facing: Horizontal | 'down' = 'down') => { set(x, y, z, rsBlock({ kind: 'hopper', facing, enabled: true })); return s.blockEntities.chestAt(x, y, z) as Hopper; };
  const chest = (x: number, y: number, z: number, ...items: ItemStack[]) => { set(x, y, z, 'chest'); const c = s.blockEntities.chestAt(x, y, z)!; items.forEach((it, i) => { c.items[i] = it; }); return c; };
  const count = (c: { items: (ItemStack | null)[] }, name?: string) => c.items.reduce((n, it) => n + (it && (!name || it.item === `blockbound:${name}`) ? it.count : 0), 0);
  const lying = () => [...s.entities.items.values()].reduce((n, e) => n + e.stack.count, 0);
  return { s, w, hopper, chest, count, lying };
};

describe('hoppers', () => {
  it('move one thing every eight ticks: out of what is above, into what they point at', () => {
    const r = rig(), { hopper, chest, count } = tools(r);
    const from = chest(5, 67, 5, item('cobblestone', 64)), h = hopper(5, 66, 5, 'east'), to = chest(6, 66, 5);
    r.run(1);
    expect([count(from), count(h), count(to)]).toEqual([63, 1, 0]);
    r.run(7);
    expect(count(h)).toBe(1);
    r.run(1);
    // Out goes one, and in comes the next, in the same turn.
    expect([count(from), count(h), count(to)]).toEqual([62, 1, 1]);
    r.run(8 * 10);
    expect([count(from), count(h), count(to)]).toEqual([52, 1, 11]);
    r.run(8 * 60);
    expect([count(from), count(h), count(to)]).toEqual([0, 0, 64]);
    expect(to.items[0]).toEqual(item('cobblestone', 64));
  });

  it('pass things down a line at the same speed, and keep names, wear and enchantments', () => {
    const r = rig(), { hopper, chest, count } = tools(r);
    const odd = item('diamond_sword', 1, { damage: 7, name: 'Old Tom', ench: { sharpness: 3 } });
    chest(2, 67, 5, item('cobblestone', 20), odd);
    const line = [2, 3, 4, 5, 6].map((x) => hopper(x, 66, 5, 'east')), to = chest(7, 66, 5);
    r.run(8 * 21 + 8 * 6);
    expect(count(to)).toBe(21);
    expect(line.map((h) => count(h))).toEqual([0, 0, 0, 0, 0]);
    expect(to.items.find((it) => it?.item === 'blockbound:diamond_sword')).toEqual(odd);
  });

  it('stand still while a signal reaches them', () => {
    const r = rig(), { hopper, chest, count } = tools(r);
    const from = chest(5, 67, 5, item('cobblestone', 64)), h = hopper(5, 66, 5, 'east'), to = chest(6, 66, 5);
    r.run(20);
    r.set(5, 66, 6, 'redstone_block');
    expect(r.st('hopper', 5, 66, 5).enabled).toBe(false);
    const was = [count(from), count(h), count(to)];
    r.run(100);
    expect([count(from), count(h), count(to)]).toEqual(was);
    r.set(5, 66, 6, 0);
    expect(r.st('hopper', 5, 66, 5).enabled).toBe(true);
    r.run(20);
    expect(count(to)).toBeGreaterThan(was[2]);
    // One that is set down where there is a signal already is shut from the start.
    r.set(9, 65, 9, 'redstone_block');
    hopper(9, 66, 9);
    expect(r.st('hopper', 9, 66, 9).enabled).toBe(false);
  });

  it('swallow what falls on them, all of a stack at once, but not through a block', () => {
    const r = rig(), { s, hopper, count, lying } = tools(r);
    const h = hopper(5, 66, 5);
    s.entities.spawnItem(5.5, 68, 5.5, item('dirt', 37), [0, 0, 0]);
    r.run(30);
    expect([count(h), lying()]).toEqual([37, 0]);
    r.set(8, 67, 8, 'stone');
    const shut = hopper(8, 66, 8);
    s.entities.spawnItem(8.5, 68.1, 8.5, item('dirt', 5), [0, 0, 0]);
    r.run(30);
    expect([count(shut), lying()]).toEqual([0, 5]);
    // (A slab, or a fence, lets it through.)
    r.set(8, 67, 8, 'stone_slab');
    r.run(30);
    expect([count(shut), lying()]).toEqual([5, 0]);
    // What there is no room for stays lying there.
    for (let i = 0; i < 5; i++) h.items[i] = item('cobblestone', 64);
    h.items[4] = item('dirt', 60);
    s.entities.spawnItem(5.5, 67.2, 5.5, item('dirt', 10), [0, 0, 0]);
    r.run(20);
    expect([count(h, 'dirt'), lying()]).toEqual([64, 6]);
  });

  it('feed a furnace from above and from the side, and empty it from below', () => {
    const r = rig(), { s, hopper, chest, count } = tools(r);
    r.set(5, 66, 5, 'furnace');
    chest(5, 68, 5, item('beef', 3));
    hopper(5, 67, 5);
    chest(4, 67, 5, item('coal', 2), item('cobblestone', 4));
    hopper(4, 66, 5, 'east');
    const out = hopper(5, 65, 5, 'east'), to = chest(6, 65, 5), f = s.blockEntities.furnaceAt(5, 66, 5)!;
    r.run(8 * 6);
    // Only what burns goes in from the side; the rest waits in the hopper.
    expect(f.items[1]?.item).toBe('blockbound:coal');
    expect(f.items[0]?.item).toBe('blockbound:beef');
    r.run(700);
    expect(count(to, 'cooked_beef')).toBe(3);
    expect(f.items[2]).toBeNull();
    // What still burns is not drawn out from under it.
    expect(count(to, 'coal') + count(out, 'coal')).toBe(0);
    expect(count(f, 'coal') + (f.litTime > 0 || f.litDuration > 0 ? 1 : 0)).toBe(2);
    // The experience of what was smelted waits for whoever takes it down.
    expect(f.smelted.size).toBe(1);
    // An empty bucket does come out.
    f.items[1] = item('bucket');
    r.run(40);
    expect(count(to, 'bucket')).toBe(1);
  });

  it('serve a brewing stand', () => {
    const r = rig(), { s, hopper, chest, count } = tools(r);
    r.set(5, 66, 5, 'brewing_stand');
    const b = s.blockEntities.standAt(5, 66, 5)!;
    chest(5, 68, 5, item('nether_wart', 1), item('dirt', 1));
    hopper(5, 67, 5);
    chest(4, 67, 5, item('blaze_powder', 1), item('water_potion', 1), item('water_potion', 1), item('water_potion', 1));
    hopper(4, 66, 5, 'east');
    r.run(80);
    expect(b.items.slice(0, 3).map((it) => it?.item)).toEqual(Array(3).fill('blockbound:water_potion'));
    expect(b.items[3]?.item).toBe('blockbound:nether_wart');
    r.run(420);
    const under = hopper(5, 65, 5);
    r.run(40);
    expect(count(under, 'awkward_potion')).toBe(3);
  });

  it('fill a composter, and take the bone meal out below', () => {
    const r = rig(), { hopper, chest, count } = tools(r);
    r.set(5, 66, 5, 'composter');
    chest(5, 68, 5, item('pumpkin_pie', 14), item('stick', 3));
    const top = hopper(5, 67, 5), under = hopper(5, 65, 5);
    r.run(8 * 40);
    expect(count(under, 'bone_meal')).toBe(2);
    expect(count(top, 'stick')).toBe(3);
    expect(B.COMPOST_LEVEL[r.get(5, 66, 5)]).toBe(0);
  });

  it('put discs into a jukebox, and take one out when it has played', () => {
    const r = rig(), { s, hopper, count } = tools(r);
    r.set(5, 66, 5, 'jukebox');
    const h = hopper(4, 66, 5, 'east'), disc = 'music_disc_pigstep';
    h.items[0] = item(disc);
    r.run(3);
    const k = s.blockEntities.keptAt(5, 66, 5)!;
    expect(k.data.kind === 'jukebox' && k.data.disc?.item).toBe(`blockbound:${disc}`);
    // While it plays it gives a signal, and that stops the hopper under it.
    const under = hopper(5, 65, 5);
    r.run(40);
    expect(count(under)).toBe(0);
    k.since = -1;
    s.redstone.gaveOther(5, 66, 5);
    r.run(20);
    expect(count(under)).toBe(1);
  });

  it('reach both halves of a double chest', () => {
    const r = rig(), { s, hopper, count } = tools(r);
    r.set(5, 66, 5, B.chestBlock('south', 'right')); r.set(6, 66, 5, B.chestBlock('south', 'left'));
    const parts = s.chestParts(5, 66, 5)!;
    expect(parts.length).toBe(2);
    parts[1].items[26] = item('dirt', 3);
    const a = hopper(5, 65, 5), b = hopper(6, 65, 5);
    r.run(40);
    expect(count(a) + count(b)).toBe(3);
    // And fill it to the last place, also with something on its lid.
    r.set(5, 67, 5, 'stone');
    a.items.fill(null); b.items.fill(null);
    for (const p of parts) p.items.fill(item('cobblestone', 64));
    parts[1].items[26] = item('dirt', 63);
    r.set(5, 65, 5, 0); r.set(6, 65, 5, 0);
    const in1 = hopper(4, 66, 5, 'east');
    in1.items[0] = item('dirt', 2);
    r.run(30);
    expect([parts[1].items[26]?.count, count(in1)]).toEqual([64, 1]);
  });

  it('a sorter picks one kind out of a stream (hoppers, a comparator, dust and a torch)', () => {
    const r = rig(), { hopper, chest, count } = tools(r), x = 8, y = 69, z = 4;
    const things = [item('cobblestone', 20), item('iron_ingot', 64), item('dirt', 9), item('iron_ingot', 12), item('oak_planks', 5)];
    chest(x - 1, y + 1, z, ...things);
    hopper(x - 1, y, z, 'east');
    hopper(x, y, z, 'east');
    const rest = chest(x + 1, y, z), filter = hopper(x, y - 1, z, 'south'), low = hopper(x, y - 2, z, 'down'), got = chest(x, y - 3, z);
    filter.items[0] = item('iron_ingot', 41);
    for (let i = 1; i < 5; i++) filter.items[i] = item('stick', 1, { name: 'x' });
    // It reads the filter, over three pieces of dust: only the 46th ingot gets a signal to the end. The repeater swallows short gaps.
    for (const dz of [1, 2, 3, 4, 5, 6]) r.set(x, y - 2, z + dz, 'stone');
    r.comparator(x, y - 1, z + 1, 'south');
    for (const dz of [2, 3, 4]) r.wire(x, y - 1, z + dz);
    r.repeater(x, y - 1, z + 5, 'south');
    r.set(x, y - 1, z + 6, 'stone');
    // A torch on the side of that block holds the hopper below shut until then.
    r.set(x + 1, y - 1, z + 6, rsBlock({ kind: 'torch', attach: 'west', lit: true }));
    const back: [number, number][] = [[1, 6], [2, 6], [3, 6], [3, 5], [3, 4], [3, 3], [3, 2], [3, 1], [3, 0], [2, 0]];
    for (const [dx, dz] of back) { r.set(x + dx, y - 3, z + dz, 'stone'); r.wire(x + dx, y - 2, z + dz); }
    r.set(x + 1, y - 2, z, 'stone');
    r.run(20);
    expect(r.st('hopper', x, y - 2, z).enabled).toBe(false);
    r.run(8 * 140);
    // All the iron, but for what stays behind in the filter; and nothing else.
    expect(count(got)).toBe(count(got, 'iron_ingot'));
    expect(count(got) + count(low) + count(filter, 'iron_ingot')).toBe(41 + 76);
    expect(count(got)).toBeGreaterThanOrEqual(71);
    expect(count(rest, 'iron_ingot')).toBe(0);
    expect(count(rest)).toBe(20 + 9 + 5);
  });

  it('lose nothing and make nothing: any tangle of hoppers, chests, droppers and furnaces', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const r = rig(2), { s, hopper, chest } = tools(r);
      let a = seed * 7919;
      const rand = (n: number) => { a = (Math.imul(a, 1103515245) + 12345) & 0x7fffffff; return (a >> 8) % n; };
      const dirs: (Horizontal | 'down')[] = ['down', 'north', 'south', 'east', 'west'], boxes: { items: (ItemStack | null)[] }[] = [];
      for (let i = 0; i < 90; i++) {
        const x = -4 + rand(6), y = 65 + rand(4), z = -4 + rand(6), k = rand(10);
        if (k < 6) hopper(x, y, z, dirs[rand(5)]);
        else if (k < 7) chest(x, y, z);
        else if (k < 8) r.set(x, y, z, rsBlock({ kind: rand(2) ? 'dropper' : 'dispenser', facing: (['up', 'down', 'north', 'south', 'east', 'west'] as const)[rand(6)], triggered: false }));
        else if (k < 9) r.set(x, y, z, 'barrel');
        else r.set(x, y, z, rand(2) ? 'redstone_block' : 'observer');
      }
      for (const e of [...s.entities.items.values()]) s.entities.remove(e);
      for (const c of s.blockEntities.chests.values()) { boxes.push(c); for (let i = 0; i < c.items.length; i += 2) if (rand(3)) c.items[i] = item(['dirt', 'cobblestone', 'stick', 'iron_ingot'][rand(4)], 1 + rand(64)); }
      const sum = () => {
        const n: Record<string, number> = {};
        for (const c of s.blockEntities.chests.values()) for (const it of c.items) if (it) { expect(it.count).toBeGreaterThan(0); expect(it.count).toBeLessThanOrEqual(64); n[it.item] = (n[it.item] ?? 0) + it.count; }
        for (const e of s.entities.items.values()) n[e.stack.item] = (n[e.stack.item] ?? 0) + e.stack.count;
        return n;
      };
      const before = sum();
      for (let t = 0; t < 40; t++) {
        r.run(20);
        if (rand(3) === 0) { const x = -4 + rand(6), y = 65 + rand(4), z = -4 + rand(6); if (s.blockEntities.chestAt(x, y, z)) r.set(x, y, z, 0); } // break one: all it held falls out
        expect(sum()).toEqual(before);
      }
      expect(boxes.length).toBeGreaterThan(20);
    }
  });

  it('are kept with their chunk, and wait at the edge of what is loaded', () => {
    const r = rig(2), { s, w, hopper, chest, count } = tools(r);
    const from = chest(15, 67, 5, item('cobblestone', 30)), h = hopper(15, 66, 5, 'east'), to = chest(16, 66, 5);
    r.run(20);
    const was = { from: count(from), h: count(h), to: count(to) };
    expect(was.from + was.h + was.to).toBe(30);
    // The chunk to the east goes, and comes back.
    const chunk = w.getChunk(1, 0)!;
    w.removeChunk(1, 0);
    r.run(60);
    expect([count(from), count(h)]).toEqual([was.from, was.h]);
    w.addChunk(chunk);
    r.run(200);
    const again = s.blockEntities.chestAt(16, 66, 5)!;
    expect(count(from) + count(h) + count(again)).toBe(30);
    expect(count(again)).toBeGreaterThan(was.to);
    // And with everything it holds, and how long it still rests.
    h.items[2] = item('diamond_sword', 1, { damage: 3 }); h.wait = 5;
    const home = w.getChunk(0, 0)!, be = new BlockEntityManager(w);
    s.blockEntities.storeInChunk(home, false);
    be.chunkLoaded(home);
    const back = be.chestAt(15, 66, 5) as Hopper;
    expect(back).toBeInstanceOf(Hopper);
    expect(back.items).toEqual(h.items);
    expect(back.wait).toBe(5);
    expect(be.hoppers.has(back)).toBe(true);
  });

  it('have a screen of five places, a dispenser one of nine; comparators read them', () => {
    const r = rig(), { hopper } = tools(r), p = r.player(5.5, 64, 7.5), h = hopper(5, 64, 5);
    h.items[0] = item('dirt', 5);
    p.send({ t: 'placeBlock', x: 5, y: 64, z: 5, face: 4, hand: 'main' } as never);
    expect(p.p.menu?.kind).toBe('chest');
    expect(p.p.menu!.snapshot()).toMatchObject({ title: 'Item Hopper', slots: [item('dirt', 5), null, null, null, null] });
    r.server.closeMenu(p.p, true);
    r.set(7, 64, 5, rsBlock({ kind: 'dispenser', facing: 'south', triggered: false }));
    p.send({ t: 'placeBlock', x: 7, y: 64, z: 5, face: 4, hand: 'main' } as never);
    expect(p.p.menu!.snapshot().slots.length).toBe(9);
    r.comparator(7, 64, 4, 'north');
    r.wire(7, 64, 3);
    r.server.blockEntities.chestAt(7, 64, 5)!.items.fill(item('dirt', 64));
    r.server.blockEntities.filled({ x: 7, y: 64, z: 5 } as never);
    r.run(6);
    expect(r.power(7, 64, 3)).toBe(15);
  });
});
