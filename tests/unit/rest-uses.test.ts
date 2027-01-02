import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { stBlock, stOf } from '../../src/world/blocks';
import { beaconBeam, beaconLevels, beaconPowers } from '../../src/world/beacon';
import { MENU_SLOT_BASE } from '../../src/game/protocol';
import { savedEnder } from '../../src/server/GameServer';
import { rig, type Rig } from './circuits';

const UP = 2, SOUTH = 4, NORTH = 5;
const item = (n: string, count = 1) => ({ item: `blockbound:${n}`, count });
const near = (g: Rig, mode: 'survival' | 'creative' = 'survival') => g.player(5.5, 64, 7.5, mode);
const dropped = (g: Rig) => [...g.server.entities.items.values()].map((e) => `${e.stack.count} ${e.stack.item.slice(11)}`).sort();
const use = (g: Rig, p: ReturnType<typeof near>['p'], face = SOUTH, height = 0.3, across = 0.5) => g.server.useOnBlock(p, 5, 64, 5, face, height, across);

describe('cake', () => {
  it('is eaten in seven bites by whoever is hungry, and by nobody who is full', () => {
    const g = rig(), { p } = near(g);
    g.set(5, 64, 5, 'cake');
    use(g, p);
    expect(stOf(g.get(5, 64, 5), 'cake')!.bites).toBe(0);
    p.stats.food = 4;
    for (let n = 1; n < 7; n++) { use(g, p); expect(stOf(g.get(5, 64, 5), 'cake')!.bites).toBe(n); expect(p.stats.food).toBe(4 + 2 * n); }
    p.stats.food = 10;
    use(g, p);
    expect(g.get(5, 64, 5)).toBe(B.AIR);
    expect(dropped(g)).toEqual([]);
  });
  it('takes a candle, which is lit, blown out, and falls off when the cake is eaten', () => {
    const g = rig(), { p, hold } = near(g);
    g.set(5, 64, 5, 'cake');
    hold('red_candle', 2);
    use(g, p);
    expect(stOf(g.get(5, 64, 5), 'candle_cake')).toMatchObject({ colour: 'red', lit: false });
    expect(p.inventory.slots[0]!.count).toBe(1);
    hold('flint_and_steel');
    use(g, p, UP, 0.9);
    expect(stOf(g.get(5, 64, 5), 'candle_cake')!.lit).toBe(true);
    p.inventory.setSlot(0, null);
    use(g, p, SOUTH, 0.8);
    expect(stOf(g.get(5, 64, 5), 'candle_cake')!.lit).toBe(false);
    p.stats.food = 10;
    use(g, p);
    expect(stOf(g.get(5, 64, 5), 'cake')!.bites).toBe(1);
    expect(dropped(g)).toEqual(['1 red_candle']);
  });
  it('is read by a comparator: 14, and 2 less for each bite', () => {
    const g = rig();
    const read = (id: number) => { g.set(5, 64, 5, id); g.comparator(6, 64, 5, 'east'); g.wire(7, 64, 5); g.run(6); const v = g.power(7, 64, 5); g.set(6, 64, 5, B.AIR); return v; };
    expect([0, 1, 6].map((bites) => read(stBlock({ kind: 'cake', bites })))).toEqual([14, 12, 2]);
    expect(read(stBlock({ kind: 'candle_cake', colour: '', lit: false }))).toBe(14);
  });
});

describe('chiseled bookshelf', () => {
  const shelf = (g: Rig) => g.set(5, 64, 5, stBlock({ kind: 'books', facing: 'south', books: 0 }));
  it('takes a book where it is hit and gives it back; only its front answers', () => {
    const g = rig(), { p, hold } = near(g);
    shelf(g);
    hold('enchanted_book');
    use(g, p, SOUTH, 0.2, 0.8);
    expect(stOf(g.get(5, 64, 5), 'books')!.books).toBe(1 << 5);
    expect(p.inventory.slots[0]).toBeNull();
    use(g, p, SOUTH, 0.7, 0.1);
    expect(stOf(g.get(5, 64, 5), 'books')!.books).toBe(1 << 5);
    use(g, p, SOUTH, 0.2, 0.8);
    expect(stOf(g.get(5, 64, 5), 'books')!.books).toBe(0);
    expect(p.inventory.slots.some((s) => s?.item === 'blockbound:enchanted_book')).toBe(true);
    hold('book');
    expect(use(g, p, NORTH, 0.5, 0.5)).toBe(false);
  });
  it('tells a comparator the place last used, drops its books, and hoppers fill it', () => {
    const g = rig(), { p, hold } = near(g);
    shelf(g);
    g.comparator(6, 64, 5, 'east'); g.wire(7, 64, 5);
    hold('book', 3);
    use(g, p, SOUTH, 0.2, 0.5);
    g.run(6);
    expect(g.power(7, 64, 5)).toBe(5);
    g.set(5, 65, 5, 'hopper');
    g.server.blockEntities.chestAt(5, 65, 5)!.items[0] = item('book', 2);
    g.run(40);
    expect(stOf(g.get(5, 64, 5), 'books')!.books).toBe(0b10011);
    g.server.wreck(5, 64, 5);
    expect(dropped(g).filter((d) => d.endsWith('book'))).toEqual(['1 book', '1 book', '1 book']);
  });
});

describe('ender chest', () => {
  it('is the same in every one of them, each player with their own, and is saved with the player', () => {
    const g = rig(), a = near(g), b = g.player(5.5, 64, 6.9, 'survival', 'q');
    g.set(5, 64, 5, 'ender_chest'); g.set(7, 64, 6, 'ender_chest');
    a.hold('diamond', 5);
    use(g, a.p);
    expect(a.p.menu!.snapshot()).toMatchObject({ kind: 'chest', title: 'Ender Chest' });
    a.p.menu!.click(0, 0, true);
    expect(a.p.ender.items[0]).toMatchObject(item('diamond', 5));
    a.send({ t: 'closeInventory' });
    g.server.useOnBlock(a.p, 7, 64, 6, UP);
    expect(a.p.menu!.snapshot().slots[0]).toMatchObject(item('diamond', 5));
    use(g, b.p);
    expect(b.p.menu!.snapshot().slots.every((s) => !s)).toBe(true);
    expect(savedEnder(a.p)![0]).toMatchObject(item('diamond', 5));
    expect(savedEnder(b.p)).toBeUndefined();
  });
  it('does not open under something solid, and needs silk touch to come along', () => {
    const g = rig(), { p } = near(g);
    g.set(5, 64, 5, 'ender_chest'); g.set(5, 65, 5, 'stone');
    use(g, p);
    expect(p.menu).toBeNull();
    g.server.wreck(5, 64, 5);
    expect(dropped(g)).toEqual(['8 obsidian']);
  });
});

describe('crafter', () => {
  const place = (g: Rig, front: 'east_up' | 'up_south' = 'east_up') => { g.set(5, 64, 5, stBlock({ kind: 'crafter', front, triggered: false, crafting: false })); return g.server.blockEntities.keptAt(5, 64, 5)!.data as { kind: 'crafter'; items: (ReturnType<typeof item> | null)[]; off: number }; };
  it('makes one thing for each signal and throws it out of its front', () => {
    const g = rig(), d = place(g);
    d.items[4] = item('oak_log', 2);
    g.lever(4, 64, 5);
    g.use(4, 64, 5);
    g.run(3);
    expect(dropped(g)).toEqual([]);
    g.run(2);
    expect(dropped(g)).toEqual(['4 oak_planks']);
    expect(stOf(g.get(5, 64, 5), 'crafter')).toMatchObject({ triggered: true, crafting: true });
    g.run(20);
    expect(dropped(g)).toEqual(['4 oak_planks']);
    expect(stOf(g.get(5, 64, 5), 'crafter')!.crafting).toBe(false);
    expect([...g.server.entities.items.values()][0].x).toBeGreaterThan(6);
    g.use(4, 64, 5); g.run(4); g.use(4, 64, 5); g.run(6);
    expect(d.items[4]).toBeNull();
    expect(dropped(g).reduce((n, s) => n + parseInt(s), 0)).toBe(8);
  });
  it('puts what it makes into a chest before it, and buckets come back empty', () => {
    const g = rig(), d = place(g);
    g.set(6, 64, 5, 'chest');
    for (const [i, n] of ['milk_bucket', 'milk_bucket', 'milk_bucket', 'sugar', 'egg', 'sugar', 'wheat', 'wheat', 'wheat'].entries()) d.items[i] = item(n);
    g.lever(4, 64, 5); g.use(4, 64, 5); g.run(6);
    const c = g.server.blockEntities.chestAt(6, 64, 5)!.items.filter((s) => s).map((s) => `${s!.count} ${s!.item.slice(11)}`);
    expect(c).toEqual(['1 cake', expect.stringMatching(/bucket/), ...c.slice(2)]);
    expect(c.filter((s) => s.endsWith(' bucket')).reduce((n, s) => n + parseInt(s), 0)).toBe(3);
    expect(dropped(g)).toEqual([]);
  });
  it('is filled evenly by a hopper, not in places that are switched off; a comparator counts both', () => {
    const g = rig(), { p } = near(g), d = place(g, 'up_south');
    use(g, p);
    const m = p.menu!;
    expect(m.snapshot().kind).toBe('crafter');
    for (const i of [0, 1, 2, 3, 5]) m.click(MENU_SLOT_BASE + i, 0, false);
    expect(d.off).toBe(0b101111);
    m.click(MENU_SLOT_BASE + 5, 0, false);
    expect(d.off).toBe(0b1111);
    m.click(MENU_SLOT_BASE + 9, 0, false);
    expect(p.inventory.cursor).toBeNull();
    g.set(5, 65, 5, 'hopper');
    g.server.blockEntities.chestAt(5, 65, 5)!.items[0] = item('stick', 7);
    g.comparator(6, 64, 5, 'east'); g.wire(7, 64, 5);
    g.run(90);
    expect(d.items.map((s) => s?.count ?? 0)).toEqual([0, 0, 0, 0, 2, 2, 1, 1, 1]);
    expect(g.power(7, 64, 5)).toBe(9);
  });
  it('fails without a recipe and keeps what it holds', () => {
    const g = rig(), { got } = near(g), d = place(g);
    d.items[0] = item('dirt');
    g.lever(4, 64, 5); g.use(4, 64, 5); g.run(6);
    expect(d.items[0]).toMatchObject(item('dirt'));
    expect(got.some((m) => m.t === 'sound' && m.name === 'block.crafter.fail')).toBe(true);
  });
});

describe('beacon', () => {
  const pyramid = (g: Rig, levels: number, of = 'iron_block') => { for (let n = 1; n <= levels; n++) for (let dx = -n; dx <= n; dx++) for (let dz = -n; dz <= n; dz++) g.set(5 + dx, 64 + levels - n, 5 + dz, of); g.set(5, 64 + levels, 5, 'beacon'); return 64 + levels; };
  it('counts the steps under it and sees the sky through glass, which dyes its beam', () => {
    const g = rig(), y = pyramid(g, 3, 'gold_block');
    expect(beaconLevels(g.world, 5, y, 5)).toBe(3);
    g.set(5, y - 2, 6, 'stone');
    expect(beaconLevels(g.world, 5, y, 5)).toBe(1);
    expect(beaconBeam(g.world, 5, y, 5)).toHaveLength(1);
    g.set(5, y + 3, 5, 'red_stained_glass');
    g.set(5, y + 6, 5, 'blue_stained_glass_pane');
    expect(beaconBeam(g.world, 5, y, 5)!.map((p) => [p.y0 - y, p.colour])).toEqual([[0, 0xf9fffe], [3, 0xb02e26], [6, 0x763968]]);
    g.set(5, y + 9, 5, 'stone');
    expect(beaconBeam(g.world, 5, y, 5)).toBeNull();
  });
  it('gives only what its pyramid is high enough for', () => {
    expect(beaconPowers(1, 'speed', 'speed')).toEqual({ primary: 'speed', secondary: '' });
    expect(beaconPowers(2, 'strength', '')).toEqual({ primary: '', secondary: '' });
    expect(beaconPowers(4, 'haste', 'haste')).toEqual({ primary: 'haste', secondary: 'haste' });
    expect(beaconPowers(4, 'haste', 'regeneration')).toEqual({ primary: 'haste', secondary: 'regeneration' });
    expect(beaconPowers(4, 'regeneration', '')).toEqual({ primary: '', secondary: '' });
  });
  it('is paid, and gives its power to whoever is near', () => {
    const g = rig(3), y = pyramid(g, 1), { p } = g.player(5.5, 64, 8.5), far = g.player(5.5, 64, 40.5, 'survival', 'far').p;
    g.run(81);
    g.server.useOnBlock(p, 5, y, 5, SOUTH);
    const m = p.menu!;
    expect(m.snapshot()).toMatchObject({ kind: 'beacon', level: 1, powers: ['', ''] });
    m.choose(1);
    expect(m.snapshot().powers).toEqual(['', '']);
    p.inventory.setSlot(0, item('iron_ingot', 3));
    m.click(0, 0, true);
    expect(m.snapshot().slots[0]).toMatchObject(item('iron_ingot'));
    m.choose(5);
    expect(m.snapshot().powers).toEqual(['', '']);
    m.choose(1);
    expect(m.snapshot()).toMatchObject({ powers: ['speed', ''], slots: [null] });
    g.run(81);
    expect(p.stats.effects.get('speed')).toMatchObject({ amplifier: 0 });
    expect(far.stats.effects.size).toBe(0);
  });
});

describe('cauldrons', () => {
  it('hold lava and powder snow too, and a comparator tells how full they are', () => {
    const g = rig(), { p, hold } = near(g);
    for (const [full, of, level] of [['lava_bucket', 'lava', 3], ['powder_snow_bucket', 'snow', 3]] as const) {
      g.set(5, 64, 5, B.CAULDRONS[0]);
      hold(full);
      use(g, p);
      expect(stOf(g.get(5, 64, 5), 'full_cauldron')).toMatchObject({ of: expect.stringContaining(of), level });
      expect(p.inventory.slots[0]).toMatchObject(item('bucket'));
      g.comparator(6, 64, 5, 'east'); g.wire(7, 64, 5); g.run(6);
      expect(g.power(7, 64, 5)).toBe(3);
      g.set(6, 64, 5, B.AIR);
      use(g, p);
      expect(g.get(5, 64, 5)).toBe(B.CAULDRONS[0]);
      expect(p.inventory.slots[0]).toMatchObject(item(full));
    }
  });
  it('wash the dye out of leather and the uppermost pattern off one banner', () => {
    const g = rig(), { p } = near(g);
    g.set(5, 64, 5, B.CAULDRONS[3]);
    p.inventory.setSlot(0, { ...item('leather_boots'), dye: 0xff0000 });
    use(g, p);
    expect(p.inventory.slots[0]).toEqual(item('leather_boots'));
    p.inventory.setSlot(0, { ...item('white_banner', 2), patterns: [{ pattern: 'cross', colour: 'red' }, { pattern: 'border', colour: 'blue' }] } as never);
    use(g, p);
    expect(p.inventory.slots[0]!.count).toBe(1);
    expect(p.inventory.slots.find((s, i) => i && s)!.patterns).toHaveLength(1);
    expect(g.get(5, 64, 5)).toBe(B.CAULDRONS[1]);
  });
});

describe('lightning rod', () => {
  it('draws the bolt to itself and gives a signal for eight ticks', () => {
    const g = rig();
    g.set(5, 64, 5, 'stone'); g.set(5, 65, 5, 'lightning_rod');
    g.wire(6, 65, 5); g.set(6, 64, 5, 'stone');
    expect(g.server.uses.rest.drawn(20, 64, 20)).toEqual([5, 66, 5]);
    g.server.lightning(5, 66, 5);
    expect(stOf(g.get(5, 65, 5), 'rod')!.powered).toBe(true);
    g.run(3);
    expect(g.power(6, 65, 5)).toBe(15);
    g.run(10);
    expect(g.power(6, 65, 5)).toBe(0);
    expect(stOf(g.get(5, 65, 5), 'rod')!.powered).toBe(false);
    g.set(5, 67, 5, 'stone');
    expect(g.server.uses.rest.drawn(20, 64, 20)).toEqual([20, 64, 20]);
  });
});
