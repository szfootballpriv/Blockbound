import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { afar } from './afar';
import { createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { blockIdByName } from '../../src/world/blocks';
import { MENU_SLOT_BASE, SLOT_OUTSIDE, type ClientMessage, type GameMode, type MenuSnapshot } from '../../src/game/protocol';
import { OFFHAND_SLOT, type InventorySnapshot, type ItemStack } from '../../src/inventory/Inventory';
import { recipeById } from '../../src/inventory/recipeBook';
import { Random } from '../../src/world/gen/random';
import type { World } from '../../src/world/World';

const S = (item: string, count = 1, more: Partial<ItemStack> = {}): ItemStack => ({ item: `blockbound:${item}`, count, ...more });
type Place = [x: number, y: number, z: number, name: string];
/** What stands in reach around (0, 64, 0), each with a screen of its own. */
const SCREENS: Place[] = [
  [2, 64, -2, 'crafting_table'], [-2, 64, 2, 'chest'], [2, 64, 2, 'barrel'], [-2, 64, -2, 'stonecutter'], [0, 64, -3, 'grindstone'], [0, 64, 3, 'smithing_table'], [3, 64, 0, 'loom'], [-3, 64, 0, 'anvil'],
  [1, 64, 3, 'hopper'], [-2, 65, -2, 'dispenser'], [0, 65, -3, 'dropper'], [-1, 64, -3, ''], [-2, 64, -3, ''],
];
/** And some that go on by themselves. */
const BUSY: Place[] = [[3, 64, 1, 'furnace'], [3, 64, -1, 'smoker'], [-3, 64, 1, 'brewing_stand'], [-3, 64, -1, 'enchanting_table']];
const furnish = (w: World, all = SCREENS) => {
  for (const [x, y, z, name] of all) if (name) w.setBlock(x, y, z, blockIdByName(`blockbound:${name}`));
  // (A chest of two halves as well.)
  w.setBlock(-1, 64, -3, B.chestBlock('south', 'left'));
  w.setBlock(-2, 64, -3, B.chestBlock('south', 'right'));
};
const THINGS = ['oak_log', 'oak_planks', 'stick', 'cobblestone', 'iron_ingot', 'gold_ingot', 'diamond', 'stone', 'coal', 'white_wool', 'white_dye', 'white_banner', 'string', 'leather', 'netherite_ingot', 'netherite_upgrade_smithing_template', 'iron_ore', 'beef', 'lapis_lazuli', 'blaze_powder', 'nether_wart'];
const SINGLE = ['iron_helmet', 'diamond_chestplate', 'iron_leggings', 'golden_boots', 'diamond_sword', 'iron_pickaxe', 'shield', 'bow', 'carved_pumpkin', 'water_potion'];
const some = <T>(r: Random, a: readonly T[]): T => a[r.nextInt(a.length)];
const stack = (r: Random): ItemStack => (r.nextInt(8) === 0 ? S(some(r, ['bundle', 'red_bundle']), 1, r.nextInt(2) ? { bundle: [S('stick', 1 + r.nextInt(20)), S('coal', 1 + r.nextInt(40))] } : {}) : r.nextInt(7) < 5 ? S(some(r, THINGS), 1 + r.nextInt(64)) : S(some(r, SINGLE), 1, r.nextInt(2) ? { damage: 1 + r.nextInt(40) } : {}));

const RECIPES = [...recipeById.keys()];
/** Anything a player can do to their bag, at random. */
function whim(r: Random, menu: MenuSnapshot | null, mode: GameMode, screens: Place[]): ClientMessage {
  const own = menu ? menu.slots.length : 0, slot = (out = false) => { const k = r.nextInt(20); return own && k < 9 ? MENU_SLOT_BASE + r.nextInt(own) : k < 17 ? r.nextInt(36) : k < 19 || !out ? 36 + r.nextInt(5) : SLOT_OUTSIDE; };
  const k = r.nextInt(100), ground = () => ({ x: r.nextInt(7) - 3, y: 63, z: r.nextInt(7) - 3 });
  if (k < 50) return { t: 'inventoryClick', slot: slot(true), button: r.nextInt(3) ? 0 : 1, shift: r.nextInt(4) === 0 };
  if (k < 53) return { t: 'bundlePick', slot: slot(), index: r.nextInt(4) - 1 };
  if (k < 58) return { t: 'inventoryKey', slot: slot(), to: r.nextInt(5) ? r.nextInt(9) : OFFHAND_SLOT };
  if (k < 61) return { t: 'inventoryKey', slot: slot(), to: r.nextInt(2) ? 'one' : 'all' };
  if (k < 65) return { t: 'placeRecipe', id: some(r, RECIPES), most: !r.nextInt(3) };
  if (k < 70) return { t: 'menuButton', index: r.nextInt(6) };
  if (k < 72) return { t: 'anvilName', name: `n${r.nextInt(4)}` };
  if (k < 76) return { t: 'selectSlot', slot: r.nextInt(9) };
  if (k < 78) return { t: 'swapHands' };
  if (k < 81) return { t: 'drop', all: !r.nextInt(3) };
  if (k < 84) return { t: 'closeInventory' };
  if (k < 86) return { t: 'openInventory' };
  if (k < 88) return { t: 'pickBlock', ...ground() };
  if (k < 91) return { t: 'placeBlock', ...ground(), face: 2, height: 1, ...(r.nextInt(3) ? {} : { hand: 'off' }) };
  if (k < 94 && mode === 'creative') return r.nextInt(2) ? { t: 'creativeSetSlot', slot: r.nextInt(41), stack: r.nextInt(3) ? stack(r) : null } : { t: 'creativeSetCursor', stack: r.nextInt(3) ? stack(r) : null };
  const [x, y, z] = some(r, screens);
  return { t: 'placeBlock', x, y, z, face: 2, height: 1 };
}
/** Without its number, and without what only the server can know. */
const plain = (m: MenuSnapshot | null) => { if (!m) return null; const { id: _i, burn: _b, cook: _c, runes: _r, enchants: _e, power: _p, ...rest } = m; return rest; };
const everything = (inv: InventorySnapshot, menu: MenuSnapshot | null) => [...inv.slots, ...inv.armor!, inv.offhand, inv.cursor, ...(menu?.slots ?? [])].filter((s): s is ItemStack => !!s);

describe('the bag of a player far from the server', () => {
  let errors: ReturnType<typeof vi.spyOn>;
  beforeEach(() => { errors = vi.spyOn(console, 'error').mockImplementation(() => undefined); });
  afterEach(() => { const calls = [...errors.mock.calls]; errors.mockRestore(); expect(calls).toEqual([]); });
  const start = (seed: number, mode: GameMode, build: (w: World) => void) => {
    const r = new Random(seed * 101), f = afar({ way: 3 + seed % 4, uneven: seed % 3, seed, mode, build });
    f.p.inventory.slots = Array.from({ length: 36 }, () => (r.nextInt(10) < 3 ? null : stack(r)));
    f.p.stats.xp.level = 30;
    f.server.markInv(f.p);
    f.settle();
    // (What is thrown out is not picked up again.)
    const sweep = () => { for (const e of [...f.server.entities.all()]) f.server.entities.remove(e); };
    return { r, f, sweep };
  };

  it.each([[1, 'survival'], [2, 'survival'], [3, 'survival'], [4, 'survival'], [5, 'creative'], [6, 'creative']] as const)('shows at once what the server will make of every click, key and recipe (%i, %s)', (seed, mode) => {
    const { r, f, sweep } = start(seed, mode, furnish);
    const shown: { inv: unknown; menu: unknown; m: ClientMessage }[] = [];
    for (let i = 0; i < 1200; i++) {
      const m = whim(r, f.game.menu, mode, SCREENS);
      f.act(m);
      const now = { inv: f.game.inventory, menu: plain(f.game.menu) };
      shown[f.counted] = { ...now, m };
      // (Several in a tick, or none for some.) What the server says of it meanwhile changes nothing that is seen.
      if (r.nextInt(3)) f.run(r.nextInt(3), sweep);
      expect(f.game.inventory).toEqual(now.inv);
      expect(plain(f.game.menu)).toEqual(now.menu);
    }
    // (What the land does by itself in the last moment, as grass does that dries out under a block, is still on its way otherwise.)
    f.settle();
    f.server.sim.rules.set('random_tick_speed', 0);
    f.settle();
    let n = 0;
    shown.forEach((s, i) => {
      n++;
      expect(s.inv, `inventory after ${i} ${JSON.stringify(s.m)}`).toEqual(f.after[i].inv);
      expect(s.menu, `screen after ${i} ${JSON.stringify(s.m)}`).toEqual(plain(f.after[i].menu));
    });
    expect(n).toBe(1200);
    for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) for (let y = 62; y < 68; y++) expect(f.theirs.getBlock(x, y, z), `block at ${x} ${y} ${z}`).toBe(f.world.getBlock(x, y, z));
    expect(f.link.wrongGuesses).toBe(0);
  });

  it.each([11, 12, 13, 14])('is right again when others reach into the same chests, ovens cook and things are picked up (%i)', (seed) => {
    const screens = [...SCREENS, ...BUSY], { r, f, sweep } = start(seed, 'survival', (w) => furnish(w, screens));
    // Things there is only one of.
    for (let i = 0; i < 12; i++) f.p.inventory.slots[r.nextInt(36)] = S('diamond_sword', 1, { damage: 100 + i });
    f.server.markInv(f.p);
    f.settle();
    const others = () => {
      sweep();
      const [x, y, z] = some(r, SCREENS), c = f.server.blockEntities.chestAt(x, y, z);
      if (c && r.nextInt(2)) { const i = r.nextInt(c.items.length); c.items[i] = c.items[i] && r.nextInt(2) ? null : S(some(r, THINGS), 1 + r.nextInt(64)); c.version++; }
      if (!r.nextInt(6)) { f.p.inventory.addStack(S(some(r, THINGS), 1 + r.nextInt(8))); f.server.markInv(f.p); }
    };
    let same = 0;
    for (let round = 0; round < 60; round++) {
      for (let i = 0; i < 20; i++) {
        f.act(whim(r, f.game.menu, 'survival', screens));
        if (r.nextInt(3)) f.run(r.nextInt(3), others);
        const swords = everything(f.game.inventory, f.game.menu).filter((s) => (s.damage ?? 0) >= 100).map((s) => s.damage);
        expect(new Set(swords).size, 'nothing is in two places').toBe(swords.length);
      }
      f.settle();
      expect(f.game.inventory).toEqual(f.p.inventory.snapshot());
      expect(plain(f.game.menu)).toEqual(plain(f.p.menu?.snapshot() ?? null));
      same++;
    }
    expect(same).toBe(60);
  });

  it('opens the hold of a donkey with the inventory key in the saddle: from memory the second time', () => {
    const { r, f } = start(21, 'survival', furnish), d = f.server.mobs.spawn('donkey', 1.5, 64, 0.5, 0), item = (i: number) => (f.game.menu?.slots[i] ?? null);
    Object.assign(d, { persistent: true, onGround: true, owner: 'a' });
    d.steed!.temper = 100;
    d.steed!.chest = Array.from({ length: 15 }, () => null);
    d.steed!.chest[3] = S('dirt', 7);
    f.p.inventory.slots[f.p.inventory.selected] = null;
    f.server.markInv(f.p);
    f.settle();
    f.act({ t: 'interact', id: d.id });
    f.settle();
    expect(f.p.riding).toBe(d.id);
    f.act({ t: 'openInventory' });
    // (What is in it nobody here knows yet; one's own bag is not what opens.)
    expect(f.game.menu).toBeNull();
    f.settle();
    expect(f.game.menu).toMatchObject({ kind: 'mount', mob: d.id });
    expect(item(5)).toEqual(S('dirt', 7));
    f.act({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 5, button: 0, shift: false }, { t: 'closeInventory' });
    expect(f.game.menu).toBeNull();
    expect(f.game.inventory.slots.some((s) => s?.item === 'blockbound:dirt' && s.count === 7)).toBe(true);
    f.act({ t: 'openInventory' });
    expect(f.game.menu).toMatchObject({ kind: 'mount', mob: d.id });
    expect(item(5)).toBeNull();
    for (let i = 0; i < 200; i++) {
      const m = whim(r, f.game.menu, 'survival', SCREENS);
      if (!/^(inventory|select|swap)/.test(m.t)) continue;
      f.act(m);
      const now = { inv: f.game.inventory, menu: plain(f.game.menu) };
      f.run(r.nextInt(3));
      expect(f.game.inventory).toEqual(now.inv);
      expect(plain(f.game.menu)).toEqual(now.menu);
    }
    f.settle();
    expect(f.game.inventory).toEqual(f.p.inventory.snapshot());
    expect(plain(f.game.menu)).toEqual(plain(f.p.menu!.snapshot()));
  });

  it('hears a lid, a grindstone and armor going on at once, and once only', () => {
    const { f } = start(22, 'survival', furnish), of = (what: string) => f.heard.filter((m) => (m.t === 'fx' && m.kind === what) || (m.t === 'sound' && m.name === what)).length;
    f.p.inventory.slots.fill(null);
    f.p.inventory.slots[0] = S('iron_helmet');
    f.p.inventory.slots[1] = S('iron_pickaxe', 1, { damage: 100 });
    f.p.inventory.slots[2] = S('iron_pickaxe', 1, { damage: 120 });
    f.server.markInv(f.p);
    f.settle();
    f.heard.length = 0;
    f.act({ t: 'placeBlock', x: -2, y: 64, z: 2, face: 2, height: 1 });
    expect(of('block.chest.open')).toBe(1);
    f.run(2);
    f.act({ t: 'closeInventory' });
    expect(of('block.chest.close')).toBe(1);
    f.act({ t: 'openInventory' }, { t: 'inventoryClick', slot: 0, button: 0, shift: true });
    expect(of('equip')).toBe(1);
    expect(f.game.inventory.armor![0]).toEqual(S('iron_helmet'));
    f.act({ t: 'closeInventory' }, { t: 'placeBlock', x: 0, y: 64, z: -3, face: 2, height: 1 }, { t: 'inventoryClick', slot: 1, button: 0, shift: true }, { t: 'inventoryClick', slot: 2, button: 0, shift: true });
    expect(of('grind')).toBe(0);
    f.act({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 2, button: 0, shift: true });
    expect(of('grind')).toBe(1);
    f.settle();
    expect(f.game.inventory).toEqual(f.p.inventory.snapshot());
    expect([of('block.chest.open'), of('block.chest.close'), of('equip'), of('grind')]).toEqual([1, 1, 1, 1]);
  });

  it('does not hear a lid again that somebody else holds open', () => {
    const { f } = start(24, 'survival', furnish), of = (what: string) => f.heard.filter((m) => m.t === 'sound' && m.name === what).length;
    const b = createServerPlayer({ id: 'b', x: -1.5, y: 64, z: 1.5, gameMode: 'survival', send: () => undefined });
    f.server.addPlayer(b);
    f.server.handle('b', { t: 'placeBlock', x: -2, y: 64, z: 2, face: 2, height: 1 });
    f.settle();
    f.act({ t: 'placeBlock', x: -2, y: 64, z: 2, face: 2, height: 1 });
    f.settle();
    f.act({ t: 'closeInventory' });
    f.settle();
    // Theirs is the first hand on it, and will be the last.
    expect([of('block.chest.open'), of('block.chest.close')]).toEqual([1, 0]);
    f.server.handle('b', { t: 'closeInventory' });
    f.settle();
    f.act({ t: 'placeBlock', x: -2, y: 64, z: 2, face: 2, height: 1 }, { t: 'closeInventory' });
    f.settle();
    expect([of('block.chest.open'), of('block.chest.close')]).toEqual([2, 2]);
  });

  it('puts right a slot chosen when nothing could be done any more', () => {
    const { f } = start(23, 'survival', furnish);
    f.server.gamerules.set('keep_inventory', true);
    f.server.slay(f.p, 'someone');
    f.act({ t: 'selectSlot', slot: 5 });
    expect(f.game.inventory.selected).toBe(5);
    f.settle();
    expect(f.p.inventory.selected).toBe(0);
    expect(f.game.inventory.selected).toBe(0);
  });
});
