import { describe, expect, it } from 'vitest';
import './fighters'; // the server first: its parts lean on one another
import { Inventory, type ItemStack } from '../../src/inventory/Inventory';
import { CRAFTING, findCraftingRecipe } from '../../src/inventory/recipes';
import { RECIPE_GROUPS, RECIPE_TABS, choose, ingredientsOf, layOut, optionsOf, recipeById, stockOf } from '../../src/inventory/recipeBook';
import { CraftingMenu } from '../../src/server/menus';
import { readMessage } from '../../src/net/validate';

const id = (n: string) => `blockbound:${n}`;
const S = (n: string, count = 1, more: Partial<ItemStack> = {}): ItemStack => ({ item: id(n), count, ...more });
const R = (n: string) => recipeById.get(n)!;

function table(size: 2 | 3, ...have: ItemStack[]) {
  const inventory = new Inventory(), dropped: ItemStack[] = [];
  have.forEach((s, i) => { inventory.slots[i] = s; });
  const menu = new CraftingMenu({ inventory, drop: (s) => dropped.push(s) }, size);
  /** Everything there is, in the bag and in the grid. */
  const all = () => {
    const n: Record<string, number> = {};
    for (const s of [...inventory.slots, inventory.offhand, ...menu.slots.slice(1)]) if (s) n[s.item.split(':')[1]] = (n[s.item.split(':')[1]] ?? 0) + s.count;
    return n;
  };
  const grid = () => menu.slots.slice(1).map((s) => (s ? `${s.item.split(':')[1]}:${s.count}` : '-')).join(' ');
  return { inventory, menu, all, grid, dropped };
}

describe('the recipe book', () => {
  it('has every recipe once, under a name of its own, and each on a page of the book', () => {
    expect(recipeById.size).toBe(CRAFTING.length);
    expect(RECIPE_GROUPS.flatMap((g) => g.recipes).length).toBe(CRAFTING.length);
    for (const g of RECIPE_GROUPS) expect(RECIPE_TABS).toContain(g.tab);
    const tab = (n: string) => RECIPE_GROUPS.find((g) => g.recipes.includes(R(n)))!.tab;
    expect(['stone_bricks', 'iron_pickaxe', 'torch', 'oak_door', 'bread', 'shield', 'bow', 'melon_seeds', 'chest', 'oak_stairs', 'submarine', 'white_bed'].map(tab))
      .toEqual(['building', 'equipment', 'misc', 'redstone', 'misc', 'equipment', 'equipment', 'misc', 'misc', 'building', 'equipment', 'misc']);
    // The same thing out of every wood is one place in the book, every colour of a banner another.
    const group = (n: string) => RECIPE_GROUPS.find((g) => g.recipes.includes(R(n)))!.recipes.length;
    expect(group('oak_planks')).toBeGreaterThanOrEqual(8);
    expect(group('red_banner')).toBe(16);
    expect(group('crafting_table')).toBe(1);
  });

  it('lays out every recipe so that it is that recipe, from exactly what it takes', () => {
    for (const r of CRAFTING) for (const size of [2, 3] as const) {
      const at = layOut(r, size);
      if (!at) { expect(size, r.id).toBe(2); continue; }
      const need = at.map(([, ing]) => S(optionsOf(ing)[0].split(':')[1]));
      const t = table(size, ...need);
      t.menu.placeRecipe(r, false);
      expect(findCraftingRecipe(t.menu.slots.slice(1), size)?.result, r.id).toEqual(r.result);
      expect(t.menu.slots[0], r.id).toEqual(r.result);
      expect(t.inventory.slots.every((s) => !s), r.id).toBe(true);
    }
  });

  it('puts a narrow recipe in the middle of the table (as Java does)', () => {
    const t = table(3, S('stick', 2), S('oak_planks', 2));
    t.menu.placeRecipe(R('wooden_shovel'), false); // three high, one wide
    expect(t.grid()).toBe('- oak_planks:1 - - stick:1 - - stick:1 -');
  });

  it('adds one of each when asked again, and as many as there are with shift', () => {
    const t = table(3, S('stick', 9), S('coal', 5)), all = t.all();
    t.menu.placeRecipe(R('torch'), false);
    expect(t.grid()).toBe('- coal:1 - - stick:1 - - - -');
    t.menu.placeRecipe(R('torch'), false);
    t.menu.placeRecipe(R('torch'), false);
    expect(t.grid()).toBe('- coal:3 - - stick:3 - - - -');
    t.menu.placeRecipe(R('torch'), true);
    expect(t.grid()).toBe('- coal:5 - - stick:5 - - - -');
    t.menu.placeRecipe(R('torch'), false); // no more coal: it stays as it is
    expect(t.grid()).toBe('- coal:5 - - stick:5 - - - -');
    expect(t.all()).toEqual(all);
  });

  it('puts back what lay in the grid, and leaves it empty when something is missing', () => {
    const t = table(3, S('stick', 9), S('coal', 5), S('iron_ingot', 2)), all = t.all();
    t.menu.placeRecipe(R('torch'), true);
    t.menu.placeRecipe(R('iron_pickaxe'), false); // three ingots wanted, two there
    expect(t.grid()).toBe('- - - - - - - - -');
    expect(t.menu.slots[0]).toBeNull();
    t.menu.placeRecipe(R('iron_sword'), false);
    expect(t.menu.slots[0]).toEqual(S('iron_sword'));
    expect(t.all()).toEqual(all);
  });

  it('changes nothing when what lies in the grid has no room in the bag', () => {
    const t = table(2, S('stick', 1), S('coal', 1));
    t.menu.placeRecipe(R('torch'), false);
    t.inventory.slots.fill(null);
    for (let i = 0; i < 36; i++) t.inventory.slots[i] = S('dirt', 64);
    const before = t.grid(), all = t.all();
    t.menu.placeRecipe(R('stick'), false);
    expect(t.grid()).toBe(before);
    expect(t.all()).toEqual(all);
    expect(t.dropped).toEqual([]);
  });

  it('takes whatever wood there is, one kind for each place, and never what is worn, named or enchanted', () => {
    const t = table(3, S('oak_planks', 3), S('birch_planks', 5));
    t.menu.placeRecipe(R('chest'), false); // eight planks: no single wood would do
    expect(t.menu.slots[0]).toEqual(S('chest'));
    expect(t.inventory.slots.every((s) => !s)).toBe(true);
    const named = table(3, S('stick', 1), S('coal', 1, { name: 'Keep' }));
    named.menu.placeRecipe(R('torch'), false);
    expect(named.menu.slots[0]).toBeNull();
    expect(named.inventory.slots.some((s) => s?.name === 'Keep')).toBe(true);
    expect(choose(ingredientsOf(R('torch')), stockOf([S('stick'), S('coal', 1, { ench: { sharpness: 1 } })]))).toBeNull();
    expect(stockOf([S('bow', 1, { damage: 3 })]).size).toBe(0);
  });

  it('lets two ingredients share what there is fairly', () => {
    // A tag that takes anything of a kind must leave the one thing another place insists on.
    const tag = '#planks';
    expect(choose([tag, id('oak_planks')], stockOf([S('oak_planks'), S('birch_planks')]))).toEqual([id('birch_planks'), id('oak_planks')]);
    expect(choose([tag, id('oak_planks')], stockOf([S('oak_planks')]))).toBeNull();
    expect(choose([tag, tag, id('oak_planks')], stockOf([S('oak_planks', 4), S('birch_planks', 2)]), 2)!.sort()).toEqual([id('birch_planks'), id('oak_planks'), id('oak_planks')]);
  });

  it('lays out only what fits, and stacks only what stacks', () => {
    const small = table(2, S('oak_planks', 8));
    small.menu.placeRecipe(R('chest'), false);
    expect(small.grid()).toBe('- - - -');
    const cake = table(3, S('water_bucket'), S('oak_planks', 64), S('stick', 64), S('iron_ingot', 64));
    cake.menu.placeRecipe(R('shield'), true);
    const n = cake.menu.slots.slice(1).filter((s) => s).map((s) => s!.count);
    expect(new Set(n).size).toBe(1);
    expect(n[0]).toBe(10); // 64 planks, six to a shield
  });

  it('is asked for by name, and by nothing else', () => {
    expect(readMessage({ t: 'placeRecipe', id: 'torch', most: true })).toBeTruthy();
    for (const bad of [{ t: 'placeRecipe', id: 5, most: true }, { t: 'placeRecipe', id: 'torch' }, { t: 'placeRecipe', id: 'x'.repeat(200), most: false }]) expect(readMessage(bad)).toBeNull();
  });
});

describe('every shaped recipe', () => {
  it('has no empty column or row at its edge, which no grid could ever match', () => {
    for (const r of recipeById.values()) {
      if (r.kind !== 'shaped') continue;
      const w = Math.max(...r.pattern.map((l) => l.length)), filled = (x: number): boolean => r.pattern.some((l) => (l[x] ?? ' ') !== ' ');
      expect([r.id, filled(0), filled(w - 1), !!r.pattern[0].trim(), !!r.pattern.at(-1)!.trim()]).toEqual([r.id, true, true, true, true]);
    }
  });
});
