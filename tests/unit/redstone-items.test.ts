import { describe, expect, it } from 'vitest';
import { rig } from './circuits';
import { creativeItems, getItem, TAGS } from '../../src/inventory/items';
import { CRAFTING, craftingResult, findSmeltingRecipe } from '../../src/inventory/recipes';
import { ingredientsOf, tabOf } from '../../src/inventory/recipeBook';
import { CREATIVE_TABS, creativeTabs, type CreativeTab } from '../../src/inventory/creativeTabs';
import { AIR, BLOCKS } from '../../src/world/blocks';

const id = (s: string) => `blockbound:${s}`;
/** Everything of Stage 9 that is an item, as the brief lists it. */
const NEW = ['redstone', 'redstone_block', 'redstone_torch', 'lever', 'repeater', 'comparator', 'observer', 'target', 'daylight_detector', 'redstone_lamp', 'note_block', 'tnt', 'piston', 'sticky_piston', 'slime_block', 'honey_block',
  'dispenser', 'dropper', 'hopper', 'trapped_chest', 'iron_door', 'iron_trapdoor', 'tripwire_hook', 'rail', 'powered_rail', 'detector_rail', 'activator_rail', 'minecart', 'chest_minecart', 'furnace_minecart', 'tnt_minecart', 'hopper_minecart'];
const OPERATORS = ['command_block', 'chain_command_block', 'repeating_command_block', 'command_block_minecart'];
/** What else there is for them. */
const REST = ['debug_stick', 'barrier', 'light', 'jigsaw', 'structure_block', 'structure_void', 'test_block', 'test_instance_block'];

describe('the things of redstone', () => {
  it('are all in the creative inventory once, with a name and a picture', () => {
    const list = creativeItems().map((i) => i.id);
    for (const n of [...NEW, ...OPERATORS]) { expect(list.filter((i) => i === id(n)), n).toHaveLength(1); expect(getItem(id(n))!.displayName, n).toMatch(/^[A-Z]/); }
    // None of the states a block can be in is a thing of its own, and none looks the same by name.
    for (const i of list) if (NEW.concat(OPERATORS).some((n) => i.startsWith(id(`${n}_`)))) expect(NEW.concat(OPERATORS, ['redstone_ore']).map(id), i).toContain(i);
  });

  it('can all be had in Survival, starting from what the world itself gives', () => {
    // From the ground, trees, mobs and water: nothing that has to be made.
    const have = new Set(['oak_log', 'cobblestone', 'raw_iron', 'raw_gold', 'raw_copper', 'coal', 'diamond', 'redstone', 'quartz', 'string', 'sand', 'gunpowder', 'slime_ball', 'honeycomb', 'wheat', 'glowstone_dust', 'emerald', 'netherrack', 'blackstone'].map(id));
    const any = (ing: string) => (ing.startsWith('#') ? TAGS[ing.slice(1)].some((t) => have.has(t)) : have.has(ing));
    for (let size = 0; size !== have.size;) {
      size = have.size;
      for (const i of [...have]) { const r = findSmeltingRecipe(i); if (r) have.add(r.result); }
      for (const r of CRAFTING) if (ingredientsOf(r).every(any)) have.add(r.result.item);
      if (have.has(id('glass_bottle'))) have.add(id('honey_bottle')); // from a hive
    }
    for (const n of NEW) expect(have.has(id(n)), n).toBe(true);
    for (const n of OPERATORS) expect(have.has(id(n)), n).toBe(false);
  });

  it('are made as in the newest version', () => {
    const grid = (rows: string, key: Record<string, string>) => [...rows.replace(/\//g, '')].map((c) => (c === ' ' ? null : { item: id(key[c]), count: 1 }));
    const make = (rows: string, key: Record<string, string>) => { const r = craftingResult(grid(rows, key), 3); return r ? `${r.count} ${r.item.slice(11)}` : null; };
    expect(make(' r /   /   ', { r: 'redstone_block' })).toBe('9 redstone');
    expect(make('t t/tdt/   '.replace('t t/tdt', 'tdt/sss'), { t: 'redstone_torch', d: 'redstone', s: 'stone' })).toBe('1 repeater');
    expect(make(' t /tqt/sss', { t: 'redstone_torch', q: 'quartz', s: 'stone' })).toBe('1 comparator');
    expect(make('ccc/rrq/ccc', { c: 'cobblestone', r: 'redstone', q: 'quartz' })).toBe('1 observer');
    expect(make('ppp/cic/crc', { p: 'birch_planks', c: 'cobblestone', i: 'iron_ingot', r: 'redstone' })).toBe('1 piston');
    expect(make(' s / p /   ', { s: 'slime_ball', p: 'piston' })).toBe('1 sticky_piston');
    expect(make('gsg/rgs/gsg'.replace('r', 'k'), { g: 'gunpowder', s: 'sand', k: 'red_sand' })).toBe('1 tnt');
    expect(make('i i/ici/ i ', { i: 'iron_ingot', c: 'chest' })).toBe('1 hopper');
    expect(make('i i/isi/i i', { i: 'iron_ingot', s: 'stick' })).toBe('16 rail');
    expect(make('g g/gsg/grg', { g: 'gold_ingot', s: 'stick', r: 'redstone' })).toBe('6 powered_rail');
    expect(make('ii /ii /ii ', { i: 'iron_ingot' })).toBe('3 iron_door');
    expect(make('m  / h /   ', { m: 'minecart', h: 'hopper' })).toBe('1 hopper_minecart');
    expect(make('hb /bb / b ', { h: 'honey_block', b: 'glass_bottle' })).toBe('4 honey_bottle');
  });

  it('are on their pages of the recipe book', () => {
    const tab = (n: string) => tabOf(CRAFTING.find((r) => r.result.item === id(n))!);
    for (const n of NEW) expect(tab(n), n).toBe(/rail$|minecart$/.test(n) ? 'misc' : 'redstone');
  });

  it('give back what they are when broken, with the tool they need and without', () => {
    const r = rig(1), w = r.player(2.5, 64, 2.5, 'survival');
    w.p.inventory.slots[0] = { item: id('diamond_pickaxe'), count: 1 };
    const seen = new Set<string>();
    for (const b of BLOCKS) {
      const n = b.item?.slice(11);
      if (!n || !NEW.includes(n) && n !== 'string') continue;
      if (n === 'string' && b.renderType !== 'string') continue;
      if (/_head_|_upper|_top$/.test(b.name)) continue;
      if (seen.has(n)) continue;
      seen.add(n);
      // (Where it holds: on the floor.)
      expect(b.drops === null ? null : typeof b.drops === 'string' ? b.drops : b.item, b.name).toBe(b.item);
    }
    expect([...seen].filter((n) => n !== 'string').sort()).toEqual(NEW.filter((n) => !/minecart$/.test(n) && getItem(id(n))!.block !== null).sort());
    // And for real, one that needs a pickaxe, by hand and with it.
    const broken = (held: string | null) => {
      r.server.entities.items.clear();
      w.p.inventory.slots[0] = held ? { item: id(held), count: 1 } : null;
      w.p.inventory.selected = 0;
      r.set(3, 64, 3, 'observer');
      w.send({ t: 'startBreak', x: 3, y: 64, z: 3 }); r.run(400); w.send({ t: 'breakBlock', x: 3, y: 64, z: 3 });
      return [r.get(3, 64, 3) === AIR, r.server.entities.items.size];
    };
    expect(broken('diamond_pickaxe')).toEqual([true, 1]);
    expect(broken(null)).toEqual([true, 0]);
  });
});

describe('the pages of the creative inventory', () => {
  const on = (page: CreativeTab) => creativeItems().map((i) => i.id).filter((i) => creativeTabs(i).includes(page)).map((i) => i.slice(11));
  it('have a place for every item there is, and a picture that is one', () => {
    for (const i of creativeItems()) expect(creativeTabs(i.id).length, i.id).toBeGreaterThan(0);
    for (const [name, icon] of Object.values(CREATIVE_TABS)) expect(getItem(id(icon)), name).toBeTruthy();
  });
  it('have everything of redstone on theirs, and what is for operators on another', () => {
    for (const n of NEW) expect(on('redstone'), n).toContain(n);
    expect(on('operator').sort()).toEqual([...OPERATORS, ...REST].sort());
    expect(on('eggs').every((i) => i.endsWith('_spawn_egg'))).toBe(true);
    expect(on('combat')).toEqual(expect.arrayContaining(['netherite_sword', 'bow', 'shield', 'diamond_chestplate', 'iron_spear']));
    expect(on('food')).toEqual(expect.arrayContaining(['golden_apple', 'bread', 'healing_potion']));
    expect(on('building')).toEqual(expect.arrayContaining(['oak_planks', 'bricks', 'oak_stairs', 'glass']));
    expect(on('building')).not.toContain('lever');
  });
});
