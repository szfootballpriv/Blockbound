import { describe, expect, it } from 'vitest';
import { field, S } from './fighters';
import { BREW_TICKS, FUEL_USES, allBrews, brew, brewPath, isBottle, isIngredient } from '../../src/inventory/brewing';
import { POTIONS, POTION_FORMS, POTION_IDS, potionItem, type PotionForm, type PotionId } from '../../src/inventory/potions';
import { getItem } from '../../src/inventory/items';
import { MENU_SLOT_BASE, type MenuSnapshot } from '../../src/game/protocol';
import type { ItemStack } from '../../src/inventory/Inventory';
import * as B from '../../src/world/blocks';

const it_ = (id: PotionId, form: PotionForm = 'drink') => potionItem(id, form);
const make = (id: PotionId, i: string, form: PotionForm = 'drink') => brew(it_(id, form), `blockbound:${i}`);
const bottle = (id: PotionId, form: PotionForm = 'drink'): ItemStack => ({ item: it_(id, form), count: 1 });

describe('brewing recipes', () => {
  it('water makes the bases', () => {
    expect(make('water', 'nether_wart')).toBe(it_('awkward'));
    expect(make('water', 'glowstone_dust')).toBe(it_('thick'));
    expect(make('water', 'fermented_spider_eye')).toBe(it_('weakness'));
    for (const i of ['redstone', 'sugar', 'rabbit_foot', 'glistering_melon_slice', 'spider_eye', 'magma_cream', 'blaze_powder', 'ghast_tear']) expect(make('water', i), i).toBe(it_('mundane'));
    for (const i of ['golden_carrot', 'pufferfish', 'phantom_membrane', 'turtle_helmet', 'dragon_breath', 'stick']) expect(make('water', i), i).toBeNull();
  });
  it('each ingredient has its own potion', () => {
    const want: Record<string, PotionId> = {
      sugar: 'swiftness', rabbit_foot: 'leaping', glistering_melon_slice: 'healing', spider_eye: 'poison', pufferfish: 'water_breathing', magma_cream: 'fire_resistance',
      golden_carrot: 'night_vision', blaze_powder: 'strength', ghast_tear: 'regeneration', turtle_helmet: 'turtle_master', phantom_membrane: 'slow_falling',
    };
    for (const [i, id] of Object.entries(want)) expect(make('awkward', i), i).toBe(it_(id));
    for (const base of ['mundane', 'thick'] as const) for (const i of [...Object.keys(want), 'nether_wart', 'fermented_spider_eye']) expect(make(base, i), `${base} ${i}`).toBeNull();
  });
  it('redstone lengthens, glowstone strengthens, and never both', () => {
    for (const id of POTION_IDS) {
      if (id === 'water') continue;
      const long = make(id, 'redstone'), strong = make(id, 'glowstone_dust');
      if (long) { expect(long).toBe(it_(`long_${id}` as PotionId)); expect(POTIONS[`long_${id}` as PotionId].effects[0].duration).toBeGreaterThan(POTIONS[id].effects[0].duration); }
      if (strong) { expect(strong).toBe(it_(`strong_${id}` as PotionId)); expect(POTIONS[`strong_${id}` as PotionId].effects[0].amplifier).toBeGreaterThan(POTIONS[id].effects[0].amplifier); }
      if (/^(long|strong)_/.test(id)) expect([long, strong]).toEqual([null, null]);
    }
    expect(make('healing', 'redstone')).toBeNull();
    expect(make('invisibility', 'glowstone_dust')).toBeNull();
  });
  it('a fermented eye turns a potion about', () => {
    expect(make('healing', 'fermented_spider_eye')).toBe(it_('harming'));
    expect(make('strong_healing', 'fermented_spider_eye')).toBe(it_('strong_harming'));
    expect(make('long_poison', 'fermented_spider_eye')).toBe(it_('harming'));
    expect(make('long_leaping', 'fermented_spider_eye')).toBe(it_('long_slowness'));
    expect(make('long_night_vision', 'fermented_spider_eye')).toBe(it_('long_invisibility'));
    expect(make('strong_swiftness', 'fermented_spider_eye')).toBeNull();
  });
  it('gunpowder makes any of them to throw, dragon breath those to linger, and both still brew on', () => {
    expect([make('luck', 'gunpowder'), make('luck', 'dragon_breath', 'splash')]).toEqual([null, null]);
    for (const id of POTION_IDS) {
      if (id === 'luck') continue;
      expect(make(id, 'gunpowder')).toBe(it_(id, 'splash'));
      expect(make(id, 'dragon_breath')).toBeNull();
      expect(make(id, 'gunpowder', 'splash')).toBeNull();
      expect(make(id, 'dragon_breath', 'splash')).toBe(it_(id, 'lingering'));
      expect(make(id, 'dragon_breath', 'lingering')).toBeNull();
    }
    expect(make('awkward', 'sugar', 'splash')).toBe(it_('swiftness', 'splash'));
    expect(make('poison', 'redstone', 'lingering')).toBe(it_('long_poison', 'lingering'));
  });
  it('every brew uses real things, and every potion but that of luck can be brewed from water', () => {
    const all = allBrews();
    // all of the newest Java Edition's 292 but the 45 around wind charging, weaving, oozing, infestation and freezing.
    expect(all).toHaveLength(247);
    for (const [a, b, c] of all) for (const i of [a, b, c]) expect(getItem(i), i).toBeDefined();
    for (const id of POTION_IDS) for (const form of POTION_FORMS) expect(brewPath(it_(id, form)) === null, id).toBe(id === 'luck');
    expect(brewPath(it_('long_invisibility'))!.map((s) => s.slice(11))).toEqual(['nether_wart', 'golden_carrot', 'redstone', 'fermented_spider_eye']);
    expect(isBottle('blockbound:glass_bottle')).toBe(true);
    expect(isBottle('blockbound:honey_bottle')).toBe(false);
    expect(isIngredient('blockbound:dirt')).toBe(false);
  });
});

function room() {
  const f = field(), { world, server, a, run } = f, at = [0, 64, 6] as const;
  world.setBlock(...at, B.BREWING_STAND);
  const open = () => a.send({ t: 'placeBlock', x: at[0], y: at[1], z: at[2], face: 4 });
  const stand = () => server.blockEntities.standAt(...at)!;
  const menu = () => a.of('menu').at(-1)?.menu as MenuSnapshot;
  const bits = () => B.STAND_BOTTLES[world.getBlock(...at)];
  const dropped = () => [...server.entities.items.values()].map((i) => `${i.stack.item.slice(11)} ${i.stack.count}`).sort();
  return { ...f, at, open, stand, menu, bits, dropped, server, run };
}

describe('the brewing stand', () => {
  it('brews three bottles in 400 ticks, showing them as they stand', () => {
    const r = room(), s = r.stand();
    s.items = [bottle('water'), bottle('water'), null, S('nether_wart', 2), S('blaze_powder', 2)];
    r.run(1);
    expect(r.bits()).toBe(3);
    expect(s.fuel).toBe(FUEL_USES - 1);
    expect(s.items[4]!.count).toBe(1);
    expect(s.time).toBe(BREW_TICKS);
    r.run(BREW_TICKS - 1);
    expect(s.items[0]!.item).toBe(it_('water'));
    r.run(1);
    expect(s.items.slice(0, 3)).toEqual([bottle('awkward'), bottle('awkward'), null]);
    expect(s.items[3]!.count).toBe(1);
    expect(r.a.fx('brew')).toBe(1);
    r.run(500);
    expect(s.items[3]!.count).toBe(1); // no more to do: neither wart nor powder goes
    expect(s.fuel).toBe(FUEL_USES - 1);
  });
  it('twenty brews to a piece of powder', () => {
    const r = room(), s = r.stand();
    s.items[4] = S('blaze_powder', 1); s.items[3] = S('sugar', 64);
    for (let i = 0; i < FUEL_USES; i++) { s.items[0] = bottle('water'); r.run(1); s.time = 1; r.run(1); expect(s.items[0]!.item, String(i)).toBe(it_('mundane')); }
    expect(s.fuel).toBe(0);
    s.items[0] = bottle('water');
    r.run(5);
    expect(s.time).toBe(0);
  });
  it('taking what it needs away stops it; the fuel for it is spent', () => {
    const r = room(), s = r.stand();
    s.items = [bottle('water'), null, null, S('nether_wart'), S('blaze_powder')];
    r.run(100);
    s.items[0] = null;
    r.run(1);
    expect([s.time, s.fuel]).toEqual([0, 19]);
    s.items[0] = bottle('water');
    r.run(100);
    s.items[3] = S('sugar'); // something else that would do: from the start
    r.run(1);
    expect(s.time).toBe(0);
    r.run(1);
    expect([s.time, s.fuel]).toEqual([BREW_TICKS, 17]);
  });
  it('dragon breath leaves its bottle', () => {
    const r = room(), s = r.stand();
    const go = (n: number) => { s.items = [bottle('healing', 'splash'), null, null, S('dragon_breath', n), null]; s.fuel = 5; r.run(1); s.time = 1; r.run(1); };
    go(1);
    expect(s.items[0]).toEqual(bottle('healing', 'lingering'));
    expect(s.items[3]).toEqual(S('glass_bottle'));
    go(2);
    expect(s.items[3]).toEqual(S('dragon_breath'));
    expect(r.dropped()).toEqual(['glass_bottle 1']);
  });
  it('its menu takes each thing where it belongs, one bottle to a place', () => {
    const r = room();
    r.a.p.inventory.slots.fill(null);
    r.a.inv.slots[9] = S('blaze_powder', 3); r.a.inv.slots[10] = bottle('water'); r.a.inv.slots[11] = S('nether_wart', 5); r.a.inv.slots[12] = S('glass_bottle', 4); r.a.inv.slots[13] = S('dirt', 2);
    r.open(); r.run(1);
    expect(r.menu().kind).toBe('brewing');
    const click = (slot: number, shift = false) => r.a.send({ t: 'inventoryClick', slot, button: 0, shift });
    for (const i of [9, 10, 11, 12, 13]) click(i, true);
    r.run(1);
    const s = r.stand();
    expect(s.items[0]).toEqual(bottle('water'));
    expect([s.items[1], s.items[2]]).toEqual([S('glass_bottle'), S('glass_bottle')]);
    expect(s.items[3]).toEqual(S('nether_wart', 5));
    expect(s.fuel).toBe(20 - 1);
    expect(r.a.inv.slots.filter((x) => x?.item === 'blockbound:dirt')).toHaveLength(1);
    expect(r.menu()).toMatchObject({ kind: 'brewing', burn: 0.95 });
    // Powder only for fuel; no wart among the bottles.
    r.a.inv.cursor = S('nether_wart', 2);
    click(MENU_SLOT_BASE + 4); click(MENU_SLOT_BASE);
    expect(r.a.inv.cursor).toEqual(S('nether_wart', 2));
    r.a.inv.cursor = null;
    r.run(BREW_TICKS);
    expect(r.menu()).toMatchObject({ slots: [{ item: it_('awkward') }, {}, {}, { count: 4 }, { count: 2 }] });
    click(MENU_SLOT_BASE, true);
    expect(r.a.inv.slots.some((x) => x?.item === it_('awkward'))).toBe(true);
  });
  it('is kept with its chunk in the middle of a brew, and goes on', () => {
    const r = room(), s = r.stand();
    s.items = [bottle('awkward'), null, bottle('awkward'), S('ghast_tear'), S('blaze_powder', 7)];
    r.run(151);
    const chunk = r.world.getChunk(0, 0)!, be = r.server.blockEntities;
    be.storeInChunk(chunk, true);
    expect(be.stands.size).toBe(0);
    chunk.blockEntities = JSON.parse(JSON.stringify(chunk.blockEntities));
    be.chunkLoaded(chunk);
    const back = r.stand();
    expect(back).not.toBe(s);
    expect([back.time, back.fuel, back.items[4]!.count]).toEqual([s.time, s.fuel, 6]);
    r.run(250);
    expect([back.items[0], back.items[2]]).toEqual([bottle('regeneration'), bottle('regeneration')]);
    expect(r.bits()).toBe(5);
  });
  it('broken, it gives everything back once', () => {
    const r = room(), s = r.stand();
    s.items = [bottle('water'), null, null, S('sugar', 3), S('blaze_powder', 2)];
    r.open(); r.run(2);
    r.world.setBlock(...r.at, B.AIR);
    r.run(2);
    expect(r.server.blockEntities.stands.size).toBe(0);
    expect(r.a.p.menu).toBeNull();
    expect(r.dropped().filter((d) => !d.startsWith('brewing'))).toEqual(['blaze_powder 1', 'sugar 3', 'water_potion 1']);
  });
});
