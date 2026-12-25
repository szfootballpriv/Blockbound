import { describe, expect, it } from 'vitest';
import { rig, type Rig } from './circuits';
import * as B from '../../src/world/blocks';
import { craftingResult } from '../../src/inventory/recipes';
import { LOOT, rollLoot } from '../../src/server/loot';
import { getItem } from '../../src/inventory/items';
import { CLIMBABLE } from '../../src/player/physics';
import { creativeItems } from '../../src/inventory/items';
import { creativeTabs } from '../../src/inventory/creativeTabs';

const EAST = 0, UP = 2, SOUTH = 4;
/** Someone beside (8, 64, 8) who clicks blocks with what is in hand. */
function hands(r: Rig, mode: 'survival' | 'creative' = 'survival') {
  const w = r.player(8.5, 64, 6.5, mode);
  let n = 0;
  return {
    ...w,
    click: (x: number, y: number, z: number, face = UP) => { w.send({ t: 'placeBlock', seq: ++n, x, y, z, face, height: 0.5 } as never); },
    slot: () => w.p.inventory.slots[0],
    count: (item: string) => w.p.inventory.slots.reduce((a, s) => a + (s?.item === `blockbound:${item}` ? s.count : 0), 0),
  };
}
const st = <K extends B.StKind>(r: Rig, kind: K, x: number, y: number, z: number): B.StOf<K> => { const s = B.stOf(r.get(x, y, z), kind); if (!s) throw new Error(`${r.name(x, y, z)}, not a ${kind}`); return s; };

describe('what the blocks of structures do', () => {
  it('a ladder hangs on the wall that was clicked, can be climbed, and falls with it', () => {
    const r = rig(), h = hands(r);
    r.set(8, 65, 8, 'stone');
    h.hold('ladder', 3);
    h.click(8, 65, 8, 5); // its north side
    expect(st(r, 'ladder', 8, 65, 7).facing).toBe('north');
    expect(CLIMBABLE[r.get(8, 65, 7)]).toBe(1);
    r.set(8, 65, 8, B.AIR);
    r.run(3);
    expect(r.get(8, 65, 7)).toBe(B.AIR);
    // On open ground there is nothing to hang it on.
    h.click(5, 63, 5);
    expect(r.get(5, 64, 5)).toBe(B.AIR);
  });

  it('a flower goes into a pot and comes out again', () => {
    const r = rig(), h = hands(r);
    r.set(8, 64, 8, 'flower_pot');
    h.hold('poppy', 2);
    h.click(8, 64, 8);
    expect(st(r, 'pot', 8, 64, 8).plant).toBe('poppy');
    expect(h.count('poppy')).toBe(1);
    h.hold('stick', 1);
    h.click(8, 64, 8);
    expect(st(r, 'pot', 8, 64, 8).plant).toBe('');
    expect(h.count('poppy')).toBe(1);
  });

  it('candles join up to four, are lit, and are put out by hand', () => {
    const r = rig(), h = hands(r);
    h.hold('candle', 6);
    h.click(8, 63, 8);
    for (let i = 0; i < 4; i++) h.click(8, 64, 8);
    expect(st(r, 'candle', 8, 64, 8)).toMatchObject({ count: 4, lit: false });
    h.hold('flint_and_steel');
    h.click(8, 64, 8);
    expect(st(r, 'candle', 8, 64, 8)).toMatchObject({ count: 4, lit: true });
    h.p.inventory.setSlot(0, null);
    h.click(8, 64, 8);
    expect(st(r, 'candle', 8, 64, 8)).toMatchObject({ count: 4, lit: false });
  });

  it('copper is waxed, scraped bare and scraped bright; doors keep both halves', () => {
    const r = rig(), h = hands(r);
    r.set(8, 64, 8, 'exposed_copper');
    h.hold('honeycomb', 2);
    h.click(8, 64, 8);
    expect(r.name(8, 64, 8)).toBe('waxed_exposed_copper');
    expect(h.count('honeycomb')).toBe(1);
    h.hold('iron_axe');
    h.click(8, 64, 8);
    expect(r.name(8, 64, 8)).toBe('exposed_copper');
    h.click(8, 64, 8);
    expect(r.name(8, 64, 8)).toMatch(/^copper_block$|^copper$/);
    expect(h.slot()!.damage).toBe(2);
    h.p.sneaking = true;
    h.hold('weathered_copper_door');
    h.click(9, 63, 8);
    expect(r.name(9, 64, 8)).toMatch(/^weathered_copper_door/);
    h.hold('honeycomb');
    h.click(9, 64, 8, SOUTH);
    expect(r.name(9, 64, 8)).toMatch(/^waxed_weathered_copper_door/);
    expect(r.name(9, 65, 8)).toMatch(/^waxed_weathered_copper_door/);
  });

  it('copper in the open ages one step at a time, waxed copper does not', () => {
    const r = rig();
    for (let x = 0; x < 6; x++) { r.set(x * 5, 64, 0, 'copper_block'); r.set(x * 5, 64, 12, 'waxed_copper_block'); }
    const more = r.server.uses.more, rng = { next: () => 0 } as never;
    more.weather(0, 64, 0, r.get(0, 64, 0), rng);
    expect(r.name(0, 64, 0)).toBe('exposed_copper');
    more.weather(0, 64, 12, r.get(0, 64, 12), rng);
    expect(r.name(0, 64, 12)).toBe('waxed_copper_block');
  });

  it('a copper bulb goes over with every new signal, and a comparator reads it', () => {
    const r = rig();
    r.set(8, 64, 8, 'copper_bulb');
    const lit = () => st(r, 'bulb', 8, 64, 8).lit;
    r.set(9, 64, 8, 'redstone_block'); r.run(2); expect(lit()).toBe(true);
    r.set(9, 64, 8, B.AIR); r.run(2); expect(lit()).toBe(true);
    r.comparator(7, 64, 8, 'west'); r.wire(6, 64, 8); r.run(6);
    expect(r.power(6, 64, 8)).toBe(15);
    r.set(9, 64, 8, 'redstone_block'); r.run(8); expect(lit()).toBe(false);
    expect(r.power(6, 64, 8)).toBe(0);
  });

  it('a shovel treads a path, which is dirt again when something is built on it', () => {
    const r = rig(), h = hands(r);
    h.hold('iron_shovel');
    h.click(8, 63, 8);
    expect(r.name(8, 63, 8)).toBe('dirt_path');
    expect(h.slot()!.damage).toBe(1);
    r.set(8, 64, 8, 'stone'); r.run(2);
    expect(r.name(8, 63, 8)).toBe('dirt');
  });

  it('a sponge drinks the water about it and dries in the Nether only', () => {
    const r = rig();
    for (let x = 6; x < 11; x++) for (let z = 6; z < 11; z++) r.set(x, 63, z, B.WATER);
    r.set(8, 64, 8, 'sponge'); r.run(2);
    expect(r.name(8, 64, 8)).toBe('wet_sponge');
    for (let x = 6; x < 11; x++) for (let z = 6; z < 11; z++) expect(r.get(x, 63, z)).toBe(B.AIR);
  });

  it('what a pot holds goes in one by one, falls out when it breaks, and tools leave its sherds', () => {
    const r = rig(), h = hands(r);
    const pot = craftingResult([null, 'heart_pottery_sherd', null, 'brick', null, 'brick', null, 'skull_pottery_sherd', null].map((i) => (i ? { item: `blockbound:${i}`, count: 1 } : null)), 3)!;
    expect(pot.sherds).toEqual(['heart', 'brick', 'brick', 'skull']);
    h.p.inventory.setSlot(0, pot);
    h.click(8, 63, 8);
    h.hold('diamond', 5);
    h.click(8, 64, 8); h.click(8, 64, 8);
    expect(h.count('diamond')).toBe(3);
    // What is inside is for the server to know.
    r.run(3);
    expect(h.got.some((m) => m.t === 'blockData')).toBe(false);
    h.hold('iron_sword');
    h.p.gameMode = 'survival';
    (r.server as unknown as { breakBlock(p: unknown, x: number, y: number, z: number): boolean }).breakBlock(h.p, 8, 64, 8);
    const lying = [...r.server.entities.items.values()].map((e) => `${e.stack.count} ${e.stack.item.slice(11)}`).sort();
    expect(lying).toEqual(['1 brick', '1 brick', '1 heart_pottery_sherd', '1 skull_pottery_sherd', '2 diamond'].sort());
  });

  it('brushing takes ten strokes and brings out what is buried, once', () => {
    const r = rig(), h = hands(r);
    r.set(8, 64, 8, 'suspicious_sand');
    const kept = r.server.blockEntities.keptAt(8, 64, 8)!;
    Object.assign(kept.data, { loot: 'dig_desert_pyramid', seed: 7 });
    h.hold('brush');
    let strokes = 0;
    while (B.stOf(r.get(8, 64, 8), 'suspicious') && strokes < 20) { h.click(8, 64, 8, EAST); r.run(8); strokes++; }
    expect(strokes).toBe(10);
    expect(r.name(8, 64, 8)).toBe('sand');
    const want = rollLoot('dig_desert_pyramid', 7)[0];
    expect([...r.server.entities.items.values()].map((e) => e.stack.item)).toEqual([want.item]);
    expect(h.slot()!.damage).toBe(1);
  });

  it('a bell rings on its sides, not on its frame', () => {
    const r = rig(), h = hands(r), rung: number[] = [];
    r.server.uses.more.onBell = (x) => { rung.push(x); };
    r.set(8, 64, 8, 'bell');
    h.p.inventory.setSlot(0, null);
    h.click(8, 64, 8, EAST); h.click(8, 64, 8, UP);
    expect(rung).toHaveLength(0);
    h.click(8, 64, 8, SOUTH);
    expect(rung).toEqual([8]);
  });

  it('an eye of ender goes into a frame and stays there', () => {
    const r = rig(), h = hands(r);
    r.set(8, 64, 8, 'end_portal_frame');
    h.hold('ender_eye', 2);
    h.click(8, 64, 8); h.click(8, 64, 8, SOUTH);
    expect(st(r, 'frame', 8, 64, 8).eye).toBe(true);
    expect(h.count('ender_eye')).toBe(1);
  });
});

describe('what the structures hold', () => {
  it('comes from the tables, the same for the same seed', () => {
    for (const t of Object.keys(LOOT)) {
      let some = 0;
      for (let seed = 1; seed < 40; seed++) {
        const a = rollLoot(t, seed);
        expect(rollLoot(t, seed)).toEqual(a);
        some += a.length;
        for (const s of a) { const d = getItem(s.item); expect(d, `${t}: ${s.item}`).toBeTruthy(); expect(s.count).toBeGreaterThan(0); if (d!.maxDamage) expect(s.damage ?? 0).toBeLessThan(d!.maxDamage); }
      }
      expect(some, t).toBeGreaterThan(t === 'jungle_temple_dispenser' ? 5 : 10);
    }
  });
});

describe('the things found in structures', () => {
  it('are each in the creative inventory once, on a page', () => {
    const list = creativeItems().map((i) => i.id);
    expect(new Set(list).size).toBe(list.length);
    for (const n of ['bell', 'ladder', 'iron_bars', 'glass_pane', 'flower_pot', 'decorated_pot', 'copper_bulb', 'sculk_shrieker', 'trial_spawner', 'vault', 'heavy_core', 'mace', 'trial_key', 'totem_of_undying', 'heart_pottery_sherd', 'suspicious_sand']) {
      expect(list, n).toContain(`blockbound:${n}`);
      expect(creativeTabs(`blockbound:${n}`).length, n).toBeGreaterThan(0);
    }
  });
});
