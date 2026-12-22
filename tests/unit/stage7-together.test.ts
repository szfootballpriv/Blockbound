import { describe, expect, it } from 'vitest';
import { S, field } from './fighters';
import { seeded } from './duel';
import { MENU_SLOT_BASE as M, SLOT_OUTSIDE, type ClientMessage } from '../../src/game/protocol';
import { ARMOR_SLOT_BASE, type ItemStack } from '../../src/inventory/Inventory';
import { getItem } from '../../src/inventory/items';
import { isEnchanted } from '../../src/inventory/enchantments';
import { xpToReach } from '../../src/player/xp';
import type { Menu } from '../../src/server/menus';
import * as B from '../../src/world/blocks';
import { blockIdByName as blockId } from '../../src/world/blocks';

/** Stage 7's stations worked together, and worked at random: nothing made, nothing lost, nothing for free. */

/** What is shown there is made only when it is taken. */
const isResult = (m: Menu, i: number): boolean => (m as unknown as { slotKind(i: number): string }).slotKind(i) === 'result';
const STATIONS = [B.ENCHANTING_TABLE, blockId('blockbound:anvil'), B.GRINDSTONE, B.BREWING_STAND];
/** Everything about a stack but how many: enchantments, name, wear and what its past workings cost. */
const kindOf = (s: ItemStack) => { const { count, ...rest } = s; void count; return JSON.stringify(rest, [...Object.keys(rest), ...Object.keys(s.ench ?? {})].sort()); };

function shop() {
  const f = field(), { a, world, server } = f;
  // The stations stand two and three blocks off, one beside the other.
  STATIONS.forEach((b, i) => { world.setBlock(i - 2, 64, 6, b); });
  f.server.entities.items.clear();
  const open = (i: number) => a.send({ t: 'placeBlock', x: i - 2, y: 64, z: 6, face: 2 });
  /** Every stack there is, results aside: those are only shown until they are taken. */
  const census = () => {
    const out: Record<string, number> = {}, add = (s: ItemStack | null | undefined) => { if (s) out[kindOf(s)] = (out[kindOf(s)] ?? 0) + s.count; };
    a.inv.slots.forEach(add); a.inv.armor.forEach(add); add(a.inv.offhand); add(a.inv.cursor);
    const m = a.p.menu, stand = server.blockEntities.standAt(1, 64, 6)!;
    if (m && m.slots !== stand.items) m.slots.forEach((s, i) => { if (!isResult(m, i)) add(s); });
    stand.items.forEach(add);
    for (const e of server.entities.items.values()) add(e.stack);
    return out;
  };
  return { ...f, open, census };
}

const GOODS: ItemStack[] = [
  { ...S('diamond_sword'), ench: { sharpness: 3, looting: 1 }, name: 'Bite', prior: 3 }, { ...S('diamond_sword'), ench: { sharpness: 3 } }, { ...S('iron_pickaxe'), damage: 120 }, { ...S('iron_pickaxe'), damage: 30, ench: { fortune: 2 } },
  { ...S('enchanted_book'), ench: { mending: 1 } }, { ...S('enchanted_book'), ench: { protection: 2, binding_curse: 1 } }, S('book', 12), S('lapis_lazuli', 40), S('lapis_lazuli', 60), S('iron_ingot', 33), S('diamond', 7),
  S('water_potion'), S('awkward_potion'), S('splash_poison_potion'), S('glass_bottle', 20), S('nether_wart', 30), S('blaze_powder', 25), S('redstone', 64), S('gunpowder', 9), { ...S('iron_helmet'), ench: { protection: 1 }, damage: 4 }, { ...S('stone', 40), name: 'Rock' }, S('stone', 40),
];

describe('the stations under random clicks', () => {
  it.each([1, 2, 3, 4])('seed %i: no thing made, lost, or changed', (seed) => {
    const { a, server, open, census } = shop(), r = seeded(seed);
    GOODS.forEach((s, i) => { a.inv.slots[i] = structuredClone(s); });
    a.p.stats.xp.level = 40;
    const before = census();
    const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
    let used = 0;
    for (let step = 0; step < 4000; step++) {
      const roll = r(), m = a.p.menu;
      let msg: ClientMessage;
      if (roll < 0.04) { open(Math.floor(r() * 4)); used++; continue; }
      if (roll < 0.05) msg = { t: 'closeInventory' };
      else if (roll < 0.06) msg = { t: 'drop', all: r() < 0.5 };
      else if (roll < 0.065) msg = { t: 'swapHands' };
      else if (roll < 0.08) msg = { t: 'anvilName', name: pick(['', 'Whisper', 'x'.repeat(80)]) };
      else {
        const slot = pick([...Array(36).keys(), SLOT_OUTSIDE, 40, ...[0, 1, 2, 3].map((i) => ARMOR_SLOT_BASE + i), ...(m ? m.slots.map((_, i) => M + i) : []), ...(m ? m.slots.map((_, i) => M + i) : []), M + 30, NaN]);
        if (m && slot >= M && isResult(m, slot - M)) continue; // taking a result is work done, and has tests of its own
        msg = { t: 'inventoryClick', slot, button: r() < 0.6 ? 0 : 1, shift: r() < 0.3 };
      }
      server.handle('a', structuredClone(msg));
      for (const s of [...a.inv.slots, a.inv.cursor, ...(a.p.menu?.slots ?? [])]) if (s) { if (!(s.count >= 1 && s.count <= getItem(s.item)!.maxStack)) throw new Error(`${s.count} ${s.item} in a stack`); }
    }
    a.send({ t: 'closeInventory' });
    expect(used).toBeGreaterThan(50);
    expect(census()).toEqual(before);
    expect(a.p.stats.xp.level).toBe(40);
  });
});

describe('from one station to the next', () => {
  it('enchant, take it off again: always a loss of experience, however often', () => {
    const { a, server, open, run } = shop();
    let spent = 0, back = 0;
    for (let i = 0; i < 60; i++) {
      a.inv.slots.fill(null);
      a.inv.slots[0] = S('golden_sword'); a.inv.slots[1] = S('lapis_lazuli', 3);
      a.p.stats.xp.level = 30; a.p.stats.xp.progress = 0;
      open(0);
      a.send({ t: 'inventoryClick', slot: 0, button: 0, shift: true }); a.send({ t: 'inventoryClick', slot: 1, button: 0, shift: true });
      // (Without shelves the dearest offer is not always there.)
      for (const index of [2, 1, 0]) if (a.p.stats.xp.level === 30) a.send({ t: 'menuButton', index });
      spent += xpToReach(30) - xpToReach(a.p.stats.xp.level);
      expect(a.p.stats.xp.level).toBeLessThan(30);
      a.send({ t: 'closeInventory' });
      const at = a.inv.slots.findIndex((s) => s?.item === 'blockbound:golden_sword');
      expect(isEnchanted(a.inv.slots[at])).toBe(true);
      open(2);
      a.send({ t: 'inventoryClick', slot: at, button: 0, shift: true });
      a.p.stats.xp.level = 0; a.p.stats.xp.progress = 0;
      const xp = () => [...server.entities.orbs.values()].reduce((n, o) => n + o.value * o.count, 0);
      const was = xp();
      a.send({ t: 'inventoryClick', slot: M + 2, button: 0, shift: true });
      back += xp() - was;
      a.send({ t: 'closeInventory' });
      expect(a.inv.slots.filter((s) => s?.item === 'blockbound:golden_sword').map((s) => s!.ench)).toEqual([undefined]);
      run(1);
    }
    expect(back).toBeGreaterThan(0);
    expect(back).toBeLessThan(spent * 0.75);
  });
  it('an enchanted, named and worn thing keeps all of it in a chest, on the ground, through an unloaded chunk, through death and a save', () => {
    const { a, server, world, run } = shop();
    const it_: ItemStack = { ...S('diamond_pickaxe'), damage: 55, name: 'Deep', ench: { efficiency: 4, unbreaking: 3, vanishing_curse: 0 } as never, prior: 7 };
    delete it_.ench!.vanishing_curse;
    const mine = () => a.inv.slots.find((s) => s?.item === it_.item);
    world.setBlock(3, 64, 6, B.chestBlock('south', 'single'));
    a.inv.slots[0] = structuredClone(it_);
    a.send({ t: 'placeBlock', x: 3, y: 64, z: 6, face: 2 });
    a.send({ t: 'inventoryClick', slot: 0, button: 0, shift: true });
    a.send({ t: 'closeInventory' });
    expect(mine()).toBeUndefined();
    a.send({ t: 'placeBlock', x: 3, y: 64, z: 6, face: 2 });
    const from = a.p.menu!.slots.findIndex((s) => !!s);
    a.send({ t: 'inventoryClick', slot: M + from, button: 0, shift: true });
    a.send({ t: 'closeInventory' });
    expect(mine()).toEqual(it_);
    // Dropped, saved with its chunk, and back.
    a.inv.selected = a.inv.slots.findIndex((s) => s?.item === it_.item);
    a.send({ t: 'drop', all: true });
    expect([...server.entities.items.values()].map((e) => e.stack)).toEqual([it_]);
    const e = [...server.entities.items.values()][0], cx = Math.floor(e.x / 16), cz = Math.floor(e.z / 16), c = world.getChunk(cx, cz)!;
    a.p.x = 40; server.prepareSave();
    world.removeChunk(cx, cz);
    expect(server.entities.items.size).toBe(0);
    c.entities = JSON.parse(JSON.stringify(c.entities));
    world.addChunk(c);
    expect([...server.entities.items.values()].map((x) => x.stack)).toEqual([it_]);
    server.entities.items.clear();
    // Death scatters it as it is.
    a.inv.slots.fill(null); a.inv.slots[4] = structuredClone(it_);
    server.damage(a.p, 1000, 'outOfWorld');
    run(1);
    expect([...server.entities.items.values()].map((x) => x.stack)).toEqual([it_]);
  });
});
