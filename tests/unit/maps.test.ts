import { beforeEach, describe, expect, it } from 'vitest';
import { field } from './fighters';
import { MAP_SIZE, mapCentre, packPixels, unpackPixels, type MapView } from '../../src/game/maps';
import { craftingResult } from '../../src/inventory/recipes';
import { sameItem, sanitize, type ItemStack } from '../../src/inventory/Inventory';
import { searchStructure } from '../../src/server/commands/locating';
import { Maps } from '../../src/server/maps';
import * as B from '../../src/world/blocks';
import { MAP, MAP_COLOUR, MAP_RGB } from '../../src/world/mapColors';

/** Maps: drawn by whoever holds them, shared by all who have the same one, made bigger, kept, and leading somewhere. */
let f: ReturnType<typeof field>;
const stack = (item: string, count = 1): ItemStack => ({ item: `blockbound:${item}`, count });
const block = (name: string): number => B.BLOCKS.find((b) => b.name === `blockbound:${name}`)!.id;
type Who = ReturnType<typeof field>['a'];
const views = (w: Who): MapView[] => (w.msgs as { t: string }[]).filter((m) => m.t === 'map') as unknown as MapView[];
/** What somebody has seen of a map, put together again. */
const picture = (w: Who, id: number): Uint8Array => {
  const out = new Uint8Array(MAP_SIZE * MAP_SIZE);
  for (const v of views(w)) if (v.id === id && v.patch) { const { x, z, w: n, h, px } = v.patch, p = unpackPixels(px, n * h)!; for (let j = 0; j < h; j++) out.set(p.subarray(j * n, (j + 1) * n), (z + j) * MAP_SIZE + x); }
  return out;
};
const hold = (w: Who, s: ItemStack | null) => { w.p.inventory.slots[w.p.inventory.selected] = s; };
const use = (w: Who) => f.server.handle(w.p.id, { t: 'useItem', yaw: 0, pitch: 0 });

beforeEach(() => { f = field(); });

describe('maps', () => {
  it('pack a picture and unpack the same one', () => {
    const px = Uint8Array.from({ length: 16384 }, (_, i) => (i < 9000 ? 49 : (i * 7919) % 248));
    expect(unpackPixels(packPixels(px), px.length)).toEqual(px);
    expect(packPixels(new Uint8Array(16384)).length).toBeLessThan(800);
    expect(unpackPixels('!', 4)).toBeNull();
    expect(unpackPixels(packPixels(new Uint8Array(3)), 4)).toBeNull();
  });

  it('give every block a colour there is, and the well-known ones their own', () => {
    for (const c of MAP_COLOUR) expect(c).toBeLessThan(MAP_RGB.length);
    const want: Record<string, number> = { grass_block: MAP.grass, sand: MAP.sand, stone: MAP.stone, water: MAP.water, lava: MAP.fire, snow_block: MAP.snow, oak_planks: MAP.wood, oak_leaves: MAP.plant, dirt: MAP.dirt, netherrack: MAP.nether, red_wool: MAP.red, white_wool: MAP.snow, gold_block: MAP.gold, glass: 0, torch: 0, deepslate: 59 };
    for (const [name, c] of Object.entries(want)) expect([name, MAP_COLOUR[block(name)]]).toEqual([name, c]);
  });

  it('lie side by side, whatever their size', () => {
    expect([mapCentre(0, 0), mapCentre(63, 0), mapCentre(64, 0), mapCentre(-65, 0)]).toEqual([0, 0, 128, -128]);
    expect([mapCentre(0, 1), mapCentre(0, 4)]).toEqual([64, 960]);
  });

  it('are begun with an empty one, and show the land and whoever holds them', () => {
    hold(f.a, stack('map', 2));
    use(f.a);
    const inv = f.a.p.inventory, made = inv.slots.find((s) => s?.map)!;
    expect(inv.slots[inv.selected]).toMatchObject({ item: 'blockbound:map', count: 1 });
    expect(made).toMatchObject({ item: 'blockbound:filled_map', count: 1, map: { id: 0 } });
    // A line of sand on the floor, east to west, in front of them.
    for (let x = -6; x <= 6; x++) f.world.setBlock(x, 63, 4, B.SAND);
    inv.slots[inv.slots.indexOf(made)] = null;
    hold(f.a, made);
    f.run(40);
    const px = picture(f.a, 0), at = (x: number, z: number) => px[(z + 64) * MAP_SIZE + x + 64] >> 2;
    for (let x = -6; x <= 6; x++) expect(at(x, 4)).toBe(MAP.sand);
    expect(at(0, 6)).toBe(MAP_COLOUR[f.world.getBlock(0, 63, 6)]);
    const { x, z, yaw } = f.a.p, mark = views(f.a).at(-1)!.marks;
    expect(mark).toEqual([{ k: 'you', x: Math.round(x * 2), z: Math.round(z * 2), r: ((Math.round((-yaw / (Math.PI * 2)) * 16) % 16) + 16) % 16 }]);
    // Nothing new: nothing sent.
    const n = views(f.a).length;
    f.run(60);
    expect(views(f.a).length).toBe(n);
    // Something new: only that part.
    f.world.setBlock(3, 63, 5, B.SAND);
    f.run(40);
    const last = views(f.a).filter((v) => v.patch).at(-1)!.patch!;
    expect(last.w * last.h).toBeLessThan(40);
    expect(picture(f.a, 0)[(5 + 64) * MAP_SIZE + 3 + 64] >> 2).toBe(MAP.sand);
  });

  it('show all who carry the same one, and copies are the same one', () => {
    const map = f.server.maps.start('blockbound:overworld', 0, 0);
    const two = craftingResult([map, stack('map'), stack('map'), null], 2)!;
    expect(two).toMatchObject({ count: 3, map: map.map });
    hold(f.a, map);
    f.b.p.inventory.slots[20] = { ...two, count: 1 };
    f.run(10);
    expect(views(f.a).at(-1)!.marks.map((m) => m.k).sort()).toEqual(['other', 'you']);
    f.b.p.inventory.slots[20] = null;
    f.run(10);
    expect(views(f.a).at(-1)!.marks.map((m) => m.k)).toEqual(['you']);
    expect(sameItem(map, { ...map, map: { id: 5 } })).toBe(false);
    expect(sanitize({ ...map, map: { id: -3 } }).map).toBeUndefined();
  });

  it('grow, are locked and are copied on a cartography table', () => {
    const map = f.server.maps.start('blockbound:overworld', 0, 0), inv = f.a.p.inventory;
    hold(f.a, map);
    f.run(20);
    f.world.setBlock(0, 64, 7, block('cartography_table'));
    const open = () => f.server['openBlockMenu'](f.a.p, 0, 64, 7);
    open();
    const menu = f.a.p.menu!;
    expect(menu.kind).toBe('cartography');
    menu.slots[0] = { ...map }; menu.slots[1] = stack('glass_pane', 2);
    f.run(1);
    expect(menu.slots[2]?.map).toEqual({ id: 0, turn: 'lock' });
    hold(f.a, null);
    menu.click(102, 0, true);
    expect([menu.slots[0], menu.slots[1]?.count]).toEqual([null, 1]);
    f.run(6);
    const locked = inv.slots.find((s) => s?.map)!;
    expect(locked.map).toEqual({ id: 1 });
    // What is locked stays as it is.
    inv.slots[inv.slots.indexOf(locked)] = null;
    hold(f.a, locked);
    f.world.setBlock(2, 63, 5, B.SAND);
    f.run(40);
    expect(picture(f.a, 1)[(5 + 64) * MAP_SIZE + 2 + 64] >> 2).not.toBe(MAP.sand);
    expect(views(f.a).at(-1)!.locked).toBe(true);
    menu.slots[0] = { ...locked }; menu.slots[1] = stack('paper'); menu.slots[2] = null;
    f.run(1);
    expect(menu.slots[2]).toBeNull();
    menu.slots[1] = stack('map');
    f.run(1);
    expect(menu.slots[2]).toMatchObject({ count: 2, map: { id: 1 } });
    // Paper: twice as wide, five sizes in all.
    let m: ItemStack = map;
    for (let scale = 1; scale <= 4; scale++) {
      const grid = Array.from({ length: 9 }, (_, i) => (i === 4 ? m : stack('paper')));
      m = craftingResult(grid, 3)!;
      expect(m.map!.turn).toBe('grow');
      hold(f.a, m);
      f.run(10);
      expect(views(f.a).at(-1)).toMatchObject({ id: m.map!.id, scale });
    }
    menu.slots[0] = { ...m }; menu.slots[1] = stack('paper'); menu.slots[2] = null;
    f.run(1);
    expect(menu.slots[2]).toBeNull();
  });

  it('are kept and read again when somebody holds one', async () => {
    const map = f.server.maps.start('blockbound:overworld', 0, 0);
    hold(f.a, map);
    f.run(40);
    const was = picture(f.a, 0), { maps } = f.server.maps.collect();
    expect(maps.length).toBe(1);
    expect(f.server.maps.collect().maps.length).toBe(0);
    const g = field();
    g.server.maps.made = 1;
    let asked = 0;
    g.server.maps.fetch = async (id) => { asked++; return maps.find((m) => m[0] === id)![1]; };
    g.a.p.x = 5000; // (where nothing is loaded that could be drawn anew)
    hold(g.a, map);
    g.run(6);
    await Promise.resolve();
    await new Promise((r) => { setTimeout(r, 0); });
    g.run(10);
    expect(asked).toBe(1);
    expect(picture(g.a, 0)).toEqual(was);
    expect(g.server.maps.start('blockbound:overworld', 0, 0).map!.id).toBe(1);
  });

  it('lead to the nearest treasure, and go on looking after the world was closed', async () => {
    const land = { seed: 77, version: 5 }, search = searchStructure('blockbound:overworld', land, 'buried_treasure', 100, 200);
    let r = search.next(); while (!r.done) r = search.next();
    const [x, , z] = r.value!;
    Object.assign(f.server.land, land);
    const map = f.server.maps.chart('treasure', 100, 200)!;
    expect(map).toMatchObject({ item: 'blockbound:filled_map', map: { id: 0, kind: 'treasure' } });
    const { maps } = f.server.maps.collect();
    expect(maps[0][1]).toContain('"k":{"kind":"treasure"');
    const g = field();
    Object.assign(g.server.land, land);
    g.server.maps.made = 1;
    g.server.maps.fetch = async () => maps[0][1];
    hold(g.a, map);
    for (let i = 0; i < 3000 && !views(g.a).some((v) => v.marks.some((m) => m.k === 'cross')); i++) { g.run(5); await new Promise((d) => { setTimeout(d, 0); }); }
    const v = views(g.a).at(-1)!, cross = v.marks.find((m) => m.k === 'cross')!;
    expect(v.scale).toBe(1);
    expect(mapCentre(x, 1) + cross.x).toBeCloseTo(x, -0.5);
    expect(mapCentre(z, 1) + cross.z).toBeCloseTo(z, -0.5);
    // The coast is on it from the start.
    for (let i = 0; i < 400; i++) { g.run(5); await new Promise((d) => { setTimeout(d, 0); }); if (picture(g.a, 0).some((c) => c >> 2 === MAP.brown)) break; }
    expect(picture(g.a, 0).some((c) => c >> 2 === MAP.brown)).toBe(true);
  }, 60000);

  it('are one set for all dimensions, and none lead anywhere without land', () => {
    expect(new Maps(f.server).chart('treasure', 0, 0)).toBeNull();
  });
});
