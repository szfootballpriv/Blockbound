import { describe, expect, it } from 'vitest';
import { S, field } from './fighters';
import { compatible, enchantment, type EnchantId, type Enchants } from '../../src/inventory/enchantments';
import type { ItemStack } from '../../src/inventory/Inventory';
import { getItem } from '../../src/inventory/items';
import { craftingResult } from '../../src/inventory/recipes';
import { SHELF_SPOTS, anvilWork, enchantable, grindResult, grindXp, mends, tableOffers } from '../../src/inventory/stations';
import { MENU_SLOT_BASE as M } from '../../src/game/protocol';
import * as B from '../../src/world/blocks';

/** Enchanting tables, anvils and grindstones: vanilla's rules, and that nobody gets something for nothing. */

const E = (item: string, ench: Enchants, more: Partial<ItemStack> = {}): ItemStack => ({ ...S(item), ench, ...more });
const worn = (item: string, damage: number, more: Partial<ItemStack> = {}): ItemStack => ({ ...S(item), damage, ...more });
const book = (ench: Enchants): ItemStack => E('enchanted_book', ench);

/** A fighter with one of the blocks open in front of them. */
function at(block: number, level = 30) {
  const f = field(), { a, world, server } = f;
  world.setBlock(0, 64, 6, block);
  const open = () => { a.send({ t: 'placeBlock', x: 0, y: 64, z: 6, face: 2 }); return a.p.menu!; };
  open();
  a.p.stats.xp.level = level;
  let n = 0;
  const click = (slot: number, button: 0 | 1 = 0, shift = false) => a.send({ t: 'inventoryClick', slot, button, shift });
  /** Put a stack into a slot of the menu, by way of the inventory. */
  const put = (slot: number, s: ItemStack) => { const i = 20 + (n++ % 10); a.inv.slots[i] = s; click(i); click(M + slot); };
  const slot = (i: number) => a.p.menu!.slots[i];
  const snap = () => { f.run(1); return a.of('menu').at(-1)!.menu!; };
  return { ...f, open, click, put, slot, snap, server, xp: a.p.stats.xp };
}
const seq = (server: unknown, ...v: number[]) => { let i = 0; (server as { rng: { next(): number } }).rng.next = () => v[i++ % v.length]; };

describe('recipes', () => {
  const _ = null, craft = (g: (string | null)[]) => craftingResult(g.map((s) => (s ? S(s) : null)), 3)?.item;
  it('make the stations and what they need', () => {
    expect(craft([_, 'book', _, 'diamond', 'obsidian', 'diamond', 'obsidian', 'obsidian', 'obsidian'])).toBe('blockbound:enchanting_table');
    expect(craft(['iron_block', 'iron_block', 'iron_block', _, 'iron_ingot', _, 'iron_ingot', 'iron_ingot', 'iron_ingot'])).toBe('blockbound:anvil');
    expect(craft(['oak_planks', 'birch_planks', 'oak_planks', 'book', 'book', 'book', 'oak_planks', 'oak_planks', 'oak_planks'])).toBe('blockbound:bookshelf');
    expect(craft(['paper', 'paper', 'paper', 'leather', _, _, _, _, _])).toBe('blockbound:book');
    expect(craft(['stick', 'stone_slab', 'stick', 'oak_planks', _, 'oak_planks', _, _, _])).toBe('blockbound:grindstone');
    expect(craft(['blaze_rod', _, _, _, _, _, _, _, _])).toBe('blockbound:blaze_powder');
    expect(craft([_, 'blaze_rod', _, 'cobblestone', 'cobblestone', 'cobblestone', _, _, _])).toBe('blockbound:brewing_stand');
  });
});

describe('enchanting table offers', () => {
  const sword = S('diamond_sword');
  it('stay in vanilla\'s ranges: 1-8 without shelves, up to 30 with fifteen', () => {
    for (let seed = 0; seed < 400; seed++) {
      const [a, b, c] = tableOffers(sword, 0, seed).map((o) => o.level);
      expect(a).toBeGreaterThanOrEqual(1); expect(a).toBeLessThanOrEqual(2);
      if (b) { expect(b).toBeGreaterThanOrEqual(2); expect(b).toBeLessThanOrEqual(6); }
      if (c) { expect(c).toBeGreaterThanOrEqual(3); expect(c).toBeLessThanOrEqual(8); }
      const [d, e, f] = tableOffers(sword, 15, seed).map((o) => o.level);
      expect(d).toBeGreaterThanOrEqual(2); expect(d).toBeLessThanOrEqual(10);
      expect(e).toBeGreaterThanOrEqual(6); expect(e).toBeLessThanOrEqual(21);
      expect(f).toBe(30);
      expect(tableOffers(sword, 40, seed)).toEqual(tableOffers(sword, 15, seed));
    }
  });

  it('depend on the item, the shelves and the seed, and on nothing else', () => {
    const key = (s: ItemStack, p: number, seed: number) => JSON.stringify(tableOffers(s, p, seed));
    expect(key(sword, 7, 5)).toBe(key(S('diamond_sword'), 7, 5));
    const differs = (f: (seed: number) => boolean) => Array.from({ length: 50 }, (_, i) => f(i)).filter(Boolean).length;
    expect(differs((s) => key(sword, 7, s) !== key(sword, 7, s + 1))).toBeGreaterThan(45);
    expect(differs((s) => key(sword, 7, s) !== key(sword, 12, s))).toBeGreaterThan(45);
    expect(differs((s) => key(sword, 7, s) !== key(S('golden_pickaxe'), 7, s))).toBeGreaterThan(45);
  });

  it('are for things without enchantments that take them', () => {
    for (const s of [null, S('stone'), S('stick'), S('enchanted_book'), S('shears'), S('shield'), E('iron_sword', { sharpness: 1 })]) {
      expect(enchantable(s)).toBe(false);
      expect(tableOffers(s, 15, 3).every((o) => o.level === 0)).toBe(true);
    }
    for (const s of ['book', 'bow', 'crossbow', 'iron_boots', 'wooden_hoe', 'turtle_helmet']) expect(enchantable(S(s)), s).toBe(true);
  });
});

describe('an enchanting table', () => {
  const shelves = (t: ReturnType<typeof at>, n = 99) => { let k = 0; for (const [x, y, z] of SHELF_SPOTS) if (k < n && !(z === 2)) { t.world.setBlock(x, 64 + y, 6 + z, B.BOOKSHELF); k++; } return k; };

  it('counts the shelves two blocks out, unless something is in the way', () => {
    const t = at(B.ENCHANTING_TABLE);
    expect(SHELF_SPOTS).toHaveLength(32);
    expect(t.server.shelfPower(0, 64, 6)).toBe(0);
    const n = shelves(t);
    expect(t.server.shelfPower(0, 64, 6)).toBe(n);
    t.world.setBlock(-1, 64, 6, B.TORCH); // vanilla: only what can be built over lets it through
    expect(t.server.shelfPower(0, 64, 6)).toBeLessThan(n);
    t.world.setBlock(-1, 64, 6, B.SHORT_GRASS);
    expect(t.server.shelfPower(0, 64, 6)).toBe(n);
    t.world.setBlock(3, 64, 6, B.BOOKSHELF); t.world.setBlock(-2, 66, 6, B.BOOKSHELF);
    expect(t.server.shelfPower(0, 64, 6)).toBe(n);
  });

  it('takes an item and lapis, and gives what the offer hinted at', () => {
    for (let run = 0; run < 12; run++) {
      const t = at(B.ENCHANTING_TABLE, 40);
      shelves(t);
      t.a.p.stats.enchantSeed = 1000 + run;
      t.put(1, S('lapis_lazuli', 10));
      t.put(0, S('diamond_sword'));
      const m = t.snap(), offer = m.enchants![2];
      expect(m.power).toBeGreaterThanOrEqual(15);
      expect(offer.level).toBe(30);
      t.a.send({ t: 'menuButton', index: 2 });
      const s = t.slot(0)!;
      expect(s.ench![offer.id!]).toBe(offer.l);
      expect(t.xp.level).toBe(37);
      expect(t.slot(1)!.count).toBe(7);
      const ids = Object.keys(s.ench!) as EnchantId[];
      ids.forEach((e, i) => { expect(enchantment(e).on(getItem(s.item)!)).toBe(true); for (const o of ids.slice(i + 1)) expect(compatible(e, o)).toBe(true); });
      // Used up: no second helping on the same sword.
      expect(t.snap().enchants!.every((o) => o.level === 0)).toBe(true);
      t.a.send({ t: 'menuButton', index: 0 });
      expect(t.xp.level).toBe(37);
      expect(t.a.p.stats.enchantSeed).not.toBe(1000 + run);
    }
  });

  it('refuses without the levels, the lapis, or an offer', () => {
    const t = at(B.ENCHANTING_TABLE, 29);
    shelves(t);
    t.put(0, S('iron_pickaxe'));
    for (const i of [0, 1, 2, 3, -1]) t.a.send({ t: 'menuButton', index: i });
    expect(t.slot(0)).toEqual(S('iron_pickaxe'));
    t.put(1, S('lapis_lazuli', 2));
    t.a.send({ t: 'menuButton', index: 2 }); // too few levels, and too little lapis
    expect(t.slot(0)!.ench).toBeUndefined();
    t.xp.level = 30;
    t.a.send({ t: 'menuButton', index: 2 });
    expect(t.slot(0)!.ench).toBeUndefined();
    t.a.send({ t: 'menuButton', index: 1 });
    expect(t.slot(0)!.ench).toBeDefined();
    expect(t.slot(1)).toBeNull();
    expect(t.xp.level).toBe(28);
  });

  it('keeps its offers when the item is taken out, or the table closed: no fishing for better ones', () => {
    const t = at(B.ENCHANTING_TABLE);
    t.put(0, S('iron_sword'));
    const first = t.snap().enchants;
    t.click(M); t.click(M);
    expect(t.snap().enchants).toEqual(first);
    t.a.send({ t: 'closeInventory' });
    expect(t.a.inv.slots.filter((s) => s?.item === 'blockbound:iron_sword')).toHaveLength(1);
    const again = at(B.ENCHANTING_TABLE);
    again.a.p.stats.load(JSON.parse(JSON.stringify(t.a.p.stats.save())));
    again.put(0, S('iron_sword'));
    expect(again.snap().enchants).toEqual(first);
  });

  it('makes enchanted books, one at a time', () => {
    const t = at(B.ENCHANTING_TABLE);
    t.a.inv.slots[12] = S('book', 5);
    t.click(12, 0, true);
    expect(t.slot(0)).toEqual(S('book'));
    expect(t.a.inv.slots[12]).toEqual(S('book', 4));
    t.put(1, S('lapis_lazuli', 3));
    t.a.send({ t: 'menuButton', index: 0 });
    expect(t.slot(0)).toMatchObject({ item: 'blockbound:enchanted_book', count: 1 });
    expect(t.slot(0)!.ench).toBeDefined();
  });

  it('takes only lapis lazuli in its second slot, and is free in creative', () => {
    const t = at(B.ENCHANTING_TABLE, 0);
    t.put(1, S('diamond', 3));
    expect(t.slot(1)).toBeNull();
    t.a.inv.cursor = null;
    t.a.p.gameMode = 'creative';
    t.put(0, S('bow'));
    t.a.send({ t: 'menuButton', index: 0 });
    expect(t.slot(0)!.ench).toBeDefined();
  });
});

describe('anvil rules', () => {
  it('mend with the material: a quarter for each unit, a level each', () => {
    expect(anvilWork(worn('iron_pickaxe', 200), S('iron_ingot', 5), '')).toEqual({ result: { ...S('iron_pickaxe'), prior: 1 }, cost: 4, uses: 4 });
    expect(anvilWork(worn('iron_pickaxe', 200), S('iron_ingot', 3), '')).toEqual({ result: worn('iron_pickaxe', 14, { prior: 1 }), cost: 3, uses: 3 });
    expect(anvilWork(worn('iron_pickaxe', 200), S('iron_ingot', 2), '')).toMatchObject({ result: { damage: 76 }, cost: 2, uses: 2 });
    expect(anvilWork(worn('diamond_pickaxe', 1561 - 1), S('diamond', 64), '')).toEqual({ result: { ...S('diamond_pickaxe'), prior: 1 }, cost: 4, uses: 4 });
    expect(anvilWork(S('iron_pickaxe'), S('iron_ingot'), '')).toEqual({ result: null, cost: 0, uses: 0 });
    expect(anvilWork(worn('iron_pickaxe', 5), S('gold_ingot'), '').result).toBeNull();
  });

  it('knows each thing\'s material', () => {
    const m = (material: string, item: string) => mends(`blockbound:${material}`, `blockbound:${item}`);
    expect([m('oak_planks', 'wooden_sword'), m('cobblestone', 'stone_axe'), m('gold_ingot', 'golden_boots'), m('iron_ingot', 'chainmail_helmet'), m('leather', 'leather_boots'), m('birch_planks', 'shield'), m('turtle_scute', 'turtle_helmet')]).toEqual(Array(7).fill(true));
    expect([m('string', 'bow'), m('iron_ingot', 'shears'), m('diamond', 'iron_sword'), m('stick', 'crossbow'), m('iron_ingot', 'flint_and_steel')]).toEqual(Array(5).fill(false));
  });

  it('join two of a kind, with 12% on top, for 2 levels', () => {
    expect(anvilWork(worn('iron_sword', 200), worn('iron_sword', 150), '')).toEqual({ result: worn('iron_sword', 70, { prior: 1 }), cost: 2, uses: 1 }); // 50 + 100 + 30 left of 250
    expect(anvilWork(worn('iron_sword', 200), worn('stone_sword', 1), '').result).toBeNull();
    expect(anvilWork(S('stone'), S('stone'), '').result).toBeNull();
    // Nothing gained: nothing to pay for.
    expect(anvilWork(S('iron_sword'), S('iron_sword'), '')).toEqual({ result: null, cost: 0, uses: 0 });
  });

  it('put enchantments together: equal ones rise by a level, up to their highest', () => {
    const r = (a: Enchants, b: Enchants, item = 'diamond_sword') => anvilWork(E(item, a), E(item, b), '');
    expect(r({ sharpness: 3 }, { sharpness: 3 })).toMatchObject({ result: { ench: { sharpness: 4 }, prior: 1 }, cost: 4 });
    expect(r({ sharpness: 4 }, { sharpness: 2 })).toMatchObject({ result: { ench: { sharpness: 4 } }, cost: 4 });
    expect(r({ sharpness: 5 }, { sharpness: 5 })).toMatchObject({ result: { ench: { sharpness: 5 } }, cost: 5 });
    expect(r({ sharpness: 1 }, { looting: 2, unbreaking: 1 })).toMatchObject({ result: { ench: { sharpness: 1, looting: 2, unbreaking: 1 } }, cost: 10 });
    // One that does not go with what is there costs a level and is lost; alone, it is refused.
    const mixed = r({ sharpness: 3 }, { smite: 5, looting: 1 });
    expect(mixed.result!.ench).toEqual({ sharpness: 3, looting: 1 });
    expect(mixed.cost).toBe(5);
    expect(r({ sharpness: 3 }, { smite: 5 }).result).toBeNull();
  });

  it('take books at half the price, and only what suits the item', () => {
    expect(anvilWork(S('diamond_sword'), book({ looting: 3 }), '')).toMatchObject({ result: { ench: { looting: 3 } }, cost: 6, uses: 1 });
    expect(anvilWork(S('diamond_sword'), book({ sharpness: 5 }), '').cost).toBe(5);
    expect(anvilWork(S('iron_axe'), book({ sharpness: 5 }), '').result!.ench).toEqual({ sharpness: 5 });
    expect(anvilWork(S('diamond_sword'), book({ power: 5 }), '').result).toBeNull();
    expect(anvilWork(S('diamond_sword'), book({ power: 5 }), '', true).result!.ench).toEqual({ power: 5 }); // creative may
    expect(anvilWork(S('iron_boots'), book({ protection: 4, sharpness: 1 }), '').result!.ench).toEqual({ protection: 4 });
    expect(anvilWork(book({ mending: 1 }), book({ unbreaking: 3 }), '').result).toMatchObject({ item: 'blockbound:enchanted_book', ench: { mending: 1, unbreaking: 3 } });
    expect(anvilWork(book({ infinity: 1 }), book({ mending: 1 }), '').result).toBeNull();
    expect(anvilWork(S('book'), book({ mending: 1 }), '').result).toBeNull();
    expect(anvilWork(S('stone'), book({ mending: 1 }), '').result).toBeNull();
  });

  it('cost more each time, until it is too much', () => {
    let s: ItemStack = worn('diamond_sword', 1000);
    const costs: number[] = [];
    for (let i = 0; i < 6; i++) {
      const w = anvilWork(s, S('diamond'), '');
      costs.push(w.cost);
      if (!w.result) break;
      s = { ...w.result, damage: 1000 };
    }
    expect(costs).toEqual([1, 2, 4, 8, 16, 32]);
    expect(s.prior).toBe(63);
    expect(anvilWork(s, S('diamond'), '')).toEqual({ result: null, cost: 64, uses: 0 });
    expect(anvilWork(s, S('diamond'), '', true).result).not.toBeNull();
    // Both sides' past counts for the price, the longer one for what comes next.
    const w = anvilWork(E('iron_sword', { sharpness: 1 }, { prior: 3 }), { ...book({ looting: 1 }), prior: 7 }, '');
    expect(w).toMatchObject({ cost: 3 + 7 + 2, result: { prior: 15 } });
  });

  it('name anything for a level, whatever its past, and take the name off again', () => {
    expect(anvilWork(S('dirt', 64), null, 'Home')).toEqual({ result: { ...S('dirt', 64), name: 'Home' }, cost: 1, uses: 0 });
    expect(anvilWork(S('dirt'), null, 'Dirt').result).toBeNull();
    expect(anvilWork(S('dirt'), null, '').result).toBeNull();
    expect(anvilWork({ ...S('dirt'), name: 'Home' }, null, 'Home').result).toBeNull();
    expect(anvilWork({ ...S('dirt'), name: 'Home' }, null, '')).toEqual({ result: S('dirt'), cost: 1, uses: 0 });
    expect(anvilWork(E('iron_sword', { sharpness: 1 }, { prior: 63 }), null, 'Old')).toMatchObject({ cost: 39, result: { name: 'Old', prior: 63 } });
    // With other work it is one level more.
    expect(anvilWork(worn('iron_pickaxe', 50), S('iron_ingot'), 'Digger')).toMatchObject({ cost: 2, result: { name: 'Digger', prior: 1 } });
  });
});

describe('an anvil', () => {
  it('shows what it would make, takes its price once, and gives back the rest', () => {
    const t = at(B.ANVILS[0].south, 10);
    seq(t.server, 0.5);
    t.put(0, worn('iron_pickaxe', 100, { ench: { efficiency: 2 } }));
    t.put(1, S('iron_ingot', 9));
    expect(t.snap()).toMatchObject({ kind: 'anvil', cost: 2, have: 10 });
    expect(t.slot(2)).toMatchObject({ item: 'blockbound:iron_pickaxe', ench: { efficiency: 2 }, prior: 1 });
    expect(t.xp.level).toBe(10); // looking is free
    t.click(M + 2);
    expect(t.a.inv.cursor).toMatchObject({ prior: 1 });
    expect(t.xp.level).toBe(8);
    expect([t.slot(0), t.slot(1), t.slot(2)]).toEqual([null, S('iron_ingot', 7), null]);
    t.click(M + 2); // a second click finds nothing
    expect(t.xp.level).toBe(8);
    t.click(30);
    t.a.send({ t: 'closeInventory' });
    const has = t.a.inv.slots.filter(Boolean).map((s) => `${s!.count} ${s!.item}`);
    expect(has.filter((s) => s.includes('iron_ingot'))).toEqual(['7 blockbound:iron_ingot']);
    expect(has.filter((s) => s.includes('pickaxe'))).toHaveLength(1);
  });

  it('does not sell on credit', () => {
    const t = at(B.ANVILS[0].south, 1);
    t.put(0, worn('iron_pickaxe', 100));
    t.put(1, S('iron_ingot', 2));
    for (const shift of [false, true]) t.click(M + 2, 0, shift);
    expect(t.a.inv.cursor).toBeNull();
    expect(t.slot(0)).toMatchObject({ damage: 100 });
    expect(t.slot(1)).toMatchObject({ count: 2 });
    expect(t.xp.level).toBe(1);
  });

  it('names what is on it, and forgets the name with the next thing', () => {
    const t = at(B.ANVILS[0].south, 5);
    seq(t.server, 0.5);
    t.put(0, S('diamond_sword'));
    t.a.send({ t: 'anvilName', name: '  Night\u0007fall ' });
    expect(t.slot(2)).toMatchObject({ name: 'Nightfall' });
    t.click(M);
    t.click(M);
    expect(t.slot(2)).toBeNull();
    t.a.send({ t: 'anvilName', name: 'Nightfall' });
    t.click(M + 2, 0, true);
    expect(t.a.inv.slots.filter((s) => s?.name === 'Nightfall')).toHaveLength(1);
    expect(t.xp.level).toBe(4);
    expect(t.slot(0)).toBeNull();
  });

  it('wears out, twelve times in a hundred: chipped, damaged, gone', () => {
    const t = at(B.ANVILS[0].south, 100);
    const use = (roll: number) => { seq(t.server, roll); if (!t.a.p.menu) return; t.put(0, S('dirt')); t.a.send({ t: 'anvilName', name: `n${Math.random()}` }); t.click(M + 2, 0, true); };
    use(0.5);
    expect(t.world.getBlock(0, 64, 6)).toBe(B.ANVILS[0].south);
    use(0.11);
    expect(t.world.getBlock(0, 64, 6)).toBe(B.ANVILS[1].south);
    t.run(2);
    expect(t.a.p.menu?.kind).toBe('anvil'); // and it stays open
    use(0.11);
    expect(t.world.getBlock(0, 64, 6)).toBe(B.ANVILS[2].south);
    t.put(0, worn('iron_pickaxe', 60));
    t.put(1, S('iron_ingot', 4));
    seq(t.server, 0.11);
    t.click(M + 2, 0, true);
    expect(t.world.getBlock(0, 64, 6)).toBe(B.AIR);
    t.run(2);
    expect(t.a.p.menu).toBeNull();
    expect(t.a.inv.slots.filter((s) => s?.item === 'blockbound:iron_ingot')).toEqual([S('iron_ingot', 3)]);
    expect([...t.server.entities.items.values()]).toHaveLength(0); // the anvil itself is not dropped
  });

  it('gives back what lies on it when it closes, and never the result', () => {
    const t = at(B.ANVILS[0].south, 30);
    t.put(0, E('iron_sword', { sharpness: 2 }));
    t.put(1, E('iron_sword', { sharpness: 2 }));
    expect(t.slot(2)).not.toBeNull();
    t.run(1);
    t.a.p.x = 40; // walked off
    t.run(2);
    expect(t.a.p.menu).toBeNull();
    expect(t.a.inv.slots.filter((s) => s?.item === 'blockbound:iron_sword').map((s) => s!.ench)).toEqual([{ sharpness: 2 }, { sharpness: 2 }]);
  });
});

describe('a grindstone', () => {
  it('takes off all but curses, and what was paid for them', () => {
    expect(grindResult(E('iron_sword', { sharpness: 3, vanishing_curse: 1 }, { damage: 20, prior: 7, name: 'Bob' }), null)).toEqual(E('iron_sword', { vanishing_curse: 1 }, { damage: 20, prior: 1, name: 'Bob' }));
    expect(grindResult(null, E('iron_sword', { sharpness: 3 }))).toEqual(S('iron_sword'));
    expect(grindResult(book({ sharpness: 3 }), null)).toEqual(S('book'));
    expect(grindResult(book({ binding_curse: 1, thorns: 1 }), null)).toEqual(E('enchanted_book', { binding_curse: 1 }, { prior: 1 }));
    expect(grindResult(S('iron_sword'), null)).toBeNull();
  });

  it('makes one of two of a kind, with 5% on top', () => {
    expect(grindResult(worn('iron_sword', 200), worn('iron_sword', 150, { ench: { looting: 1 } }))).toEqual(worn('iron_sword', 88));
    expect(grindResult(worn('iron_sword', 200), worn('iron_axe', 150))).toBeNull();
    expect(grindResult(book({ sharpness: 1 }), book({ sharpness: 1 }))).toBeNull();
    expect(grindResult(E('iron_boots', { binding_curse: 1 }), E('iron_boots', { vanishing_curse: 1 }))!.ench).toEqual({ binding_curse: 1, vanishing_curse: 1 });
  });

  it('pays back from half of what they are worth to all but one point of it', () => {
    // Sharpness III is worth 23, Unbreaking II 13: 36, so 18 to 35.
    const s = [E('iron_sword', { sharpness: 3, unbreaking: 2, vanishing_curse: 1 }), null];
    expect(grindXp(s, () => 0)).toBe(18);
    expect(grindXp(s, () => 0.9999)).toBe(35);
    expect(grindXp([E('iron_sword', { vanishing_curse: 1 }), S('iron_sword')], () => 0.5)).toBe(0);
  });

  it('does it once, and drops the experience at the player\'s feet', () => {
    const t = at(B.GRINDSTONE, 0);
    t.put(0, S('dirt'));
    expect(t.slot(0)).toBeNull();
    t.a.inv.cursor = null;
    t.put(0, E('diamond_sword', { sharpness: 5 }));
    expect(t.slot(2)).toEqual(S('diamond_sword'));
    t.click(M + 2, 0, true);
    t.click(M + 2, 0, true);
    expect(t.a.inv.slots.filter((s) => s?.item === 'blockbound:diamond_sword')).toEqual([S('diamond_sword')]);
    expect([t.slot(0), t.slot(1), t.slot(2)]).toEqual([null, null, null]);
    t.run(60);
    expect(t.xp.total).toBeGreaterThanOrEqual(23);
    expect(t.xp.total).toBeLessThanOrEqual(45);
  });
});
