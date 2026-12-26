import { TRIM_MATERIALS } from '../../src/inventory/trims';
import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { MENU_SLOT_BASE } from '../../src/game/protocol';
import { ITEMS, getItem } from '../../src/inventory/items';
import type { Inventory, ItemStack } from '../../src/inventory/Inventory';
import { lootFor, breakTicks } from '../../src/interaction/breaking';
import { craftingResult, findSmeltingRecipe } from '../../src/inventory/recipes';
import { anvilWork, smithResult, upgradeOf } from '../../src/inventory/stations';
import { enchantable } from '../../src/inventory/stations';
import { S, field } from './fighters';

const GEAR = ['sword', 'pickaxe', 'axe', 'shovel', 'hoe', 'helmet', 'chestplate', 'leggings', 'boots', 'horse_armor', 'nautilus_armor', 'spear'];
const countItems = (inv: Inventory, item: string) => inv.slots.reduce((n, s) => n + (s?.item === item ? s.count : 0), 0);
const T = S('netherite_upgrade_smithing_template'), N = S('netherite_ingot');

function bench() {
  const t = field(), { a, world } = t;
  world.setBlock(1, 64, 7, B.SMITHING_TABLE);
  a.hold(null);
  a.send({ t: 'placeBlock', x: 1, y: 64, z: 7, face: 2 });
  const click = (slot: number, button: 0 | 1 = 0, shift = false) => a.send({ t: 'inventoryClick', slot, button, shift });
  /** Put a stack in a slot of the table by hand. */
  const put = (i: number, s: ItemStack) => { a.inv.cursor = s; click(MENU_SLOT_BASE + i); };
  const menu = () => a.p.menu!;
  return { ...t, click, put, menu };
}

describe('smithing', () => {
  it('trims in all eleven materials of Java, amethyst and resin too', () => {
    expect(Object.keys(TRIM_MATERIALS).sort()).toEqual(['amethyst', 'copper', 'diamond', 'emerald', 'gold', 'iron', 'lapis', 'netherite', 'quartz', 'redstone', 'resin']);
    for (const m of Object.values(TRIM_MATERIALS)) expect(getItem(`blockbound:${m.item}`), m.name).toBeTruthy();
  });
  it('there is a netherite version of every diamond tool, weapon and piece of armor, and of nothing else', () => {
    const made = [...ITEMS.keys()].map(upgradeOf).filter(Boolean).sort();
    expect(made).toEqual(GEAR.map((g) => `blockbound:netherite_${g}`).sort());
    for (const g of GEAR) expect(getItem(`blockbound:netherite_${g}`)!.fireproof, g).toBe(true);
  });
  it('keeps enchantments, name, wear and what the anvil counts', () => {
    const base: ItemStack = { item: 'blockbound:diamond_pickaxe', count: 1, damage: 700, name: 'Digger', prior: 3, ench: { efficiency: 5, fortune: 3, mending: 1 } };
    expect(smithResult(T, base, N)).toEqual({ ...base, item: 'blockbound:netherite_pickaxe' });
    expect(base.item).toBe('blockbound:diamond_pickaxe');
    for (const [t, b, n] of [[null, base, N], [T, null, N], [T, base, null], [T, S('iron_pickaxe'), N], [T, base, S('netherite_scrap')], [N, base, T]] as const) expect(smithResult(t, b, n)).toBeNull();
  });
  it('at the table: one of each is used, once, and only the right things go in', () => {
    const { a, put, click, menu, run } = bench();
    expect(menu().kind).toBe('smithing');
    put(0, S('netherite_ingot', 2)); expect(menu().slots[0]).toBeNull(); a.inv.cursor = null;
    put(0, { ...T, count: 2 }); put(1, { ...S('diamond_chestplate'), ench: { protection: 4 } }); put(2, { ...N, count: 3 });
    expect(menu().slots[3]).toMatchObject({ item: 'blockbound:netherite_chestplate', ench: { protection: 4 } });
    a.inv.cursor = null;
    click(MENU_SLOT_BASE + 3);
    expect(a.inv.cursor).toMatchObject({ item: 'blockbound:netherite_chestplate', count: 1, ench: { protection: 4 } });
    expect(menu().slots.map((s) => s?.count ?? 0)).toEqual([1, 0, 2, 0]);
    // Again: nothing there to take.
    a.inv.cursor = null; click(MENU_SLOT_BASE + 3); expect(a.inv.cursor).toBeNull();
    // Closing gives back what is left.
    a.send({ t: 'closeInventory' }); run(1);
    expect([countItems(a.inv, T.item), countItems(a.inv, N.item)]).toEqual([1, 2]);
  });
  it('shift-click fills the three slots and takes the result', () => {
    const { a, click, menu } = bench();
    [{ ...T }, S('diamond_sword'), { ...N, count: 5 }].forEach((s, i) => { a.inv.slots[9 + i] = s; });
    for (let i = 0; i < 3; i++) click(9 + i, 0, true);
    expect(menu().slots.map((s) => s?.item.slice(11))).toEqual(['netherite_upgrade_smithing_template', 'diamond_sword', 'netherite_ingot', 'netherite_sword']);
    click(MENU_SLOT_BASE + 3, 0, true);
    expect(countItems(a.inv, 'blockbound:netherite_sword')).toBe(1); expect(countItems(a.inv, 'blockbound:diamond_sword')).toBe(0);
    expect(menu().slots.map((s) => s?.count ?? 0)).toEqual([0, 0, 4, 0]);
  });
});

describe('the way to netherite', () => {
  it('debris needs a diamond pickaxe; it smelts to scrap, and scrap with gold makes an ingot', () => {
    const debris = B.ANCIENT_DEBRIS, r = () => 0.5;
    expect(lootFor(debris, S('iron_pickaxe'), r)).toEqual([]);
    expect(lootFor(debris, S('diamond_pickaxe'), r)).toEqual([{ item: 'blockbound:ancient_debris', count: 1 }]);
    // vanilla: 5.65 seconds with diamond, 5 with netherite.
    expect(breakTicks(debris, 'survival', true, false, S('diamond_pickaxe'))).toBe(113);
    expect(breakTicks(debris, 'survival', true, false, S('netherite_pickaxe'))).toBe(100);
    expect(findSmeltingRecipe('blockbound:ancient_debris')).toMatchObject({ result: 'blockbound:netherite_scrap', xp: 2 });
    const grid = [...Array(4).fill(S('netherite_scrap')), ...Array(4).fill(S('gold_ingot')), null];
    expect(craftingResult(grid, 3)).toMatchObject({ item: 'blockbound:netherite_ingot', count: 1 });
  });
  it('quartz and nuggets from their ores; Fortune helps', () => {
    const quartz = B.NETHER_QUARTZ_ORE, gold = B.NETHER_GOLD_ORE;
    expect(lootFor(quartz, S('wooden_pickaxe'), () => 0.5)).toEqual([{ item: 'blockbound:quartz', count: 1 }]);
    expect(lootFor(quartz, null, () => 0.5)).toEqual([]);
    const n = lootFor(gold, S('wooden_pickaxe'), () => 0.5)[0]; expect(n.item).toBe('blockbound:gold_nugget'); expect(n.count).toBe(4);
    expect(lootFor(quartz, { ...S('diamond_pickaxe'), ench: { fortune: 3 } }, () => 0.99)[0].count).toBe(4);
    expect(lootFor(gold, { ...S('diamond_pickaxe'), ench: { silk_touch: 1 } }, () => 0.5)).toEqual([{ item: 'blockbound:nether_gold_ore', count: 1 }]);
  });
  it('is mended with ingots and takes enchantments', () => {
    const sword = { ...S('netherite_sword'), damage: 1500 };
    expect(anvilWork(sword, S('netherite_ingot', 2), '').result!.damage).toBe(1500 - 2 * Math.floor(2031 / 4));
    expect(anvilWork(sword, S('diamond'), '').result).toBeNull();
    expect(enchantable(S('netherite_boots'))).toBe(true);
  });
  it('a full suit swallows four tenths of a knock', () => {
    const { b, server } = field();
    const push = () => { server.knock(b.p, { strength: 0.4, x: 0, z: 8 }); return b.of('knockback').at(-1)!; };
    const plain = push();
    ['helmet', 'chestplate', 'leggings', 'boots'].forEach((s, i) => { b.inv.armor[i] = S(`netherite_${s}`); });
    const firm = push();
    expect(firm.vz / plain.vz).toBeCloseTo(0.6, 5); expect(firm.vy).toBeLessThan(plain.vy);
    // Mobs in it too.
    const [m, n] = [server.mobs.spawn('zombie', 10.5, 64, 0.5), server.mobs.spawn('zombie', 14.5, 64, 0.5)];
    for (const z of [m, n]) { z.onGround = true; z.vx = z.vz = 0; }
    n.setEquip('chest', S('netherite_chestplate'));
    for (const z of [m, n]) server.mobs.knockback(z, 1, -1, 0);
    expect(n.vx / m.vx).toBeCloseTo(0.9, 5);
  });
});
