import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import { ARMOR_SLOT_BASE, Inventory } from '../../src/inventory/Inventory';
import { getItem } from '../../src/inventory/items';
import { findCraftingRecipe } from '../../src/inventory/recipes';
import { damageAfterArmor } from '../../src/mobs/defs';
import { MENU_SLOT_BASE, type ClientMessage, type GameMode, type ServerMessage } from '../../src/game/protocol';
import { CraftingMenu } from '../../src/server/menus';
import { flatWorld } from './helpers';

function setup(mode: GameMode = 'survival') {
  const world = flatWorld(2, 64);
  const server = new GameServer(world, { seed: 5, spawn: { x: 8.5, y: 64, z: 8.5 }, difficulty: 'normal' });
  server.mobs.spawning = false;
  const messages: ServerMessage[] = [];
  const p: ServerPlayer = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode: mode, send: (m) => { messages.push(structuredClone(m)); } });
  p.onGround = true;
  server.addPlayer(p);
  const send = (m: ClientMessage) => server.handle('p', structuredClone(m));
  return { world, server, p, messages, send };
}
const S = (item: string, count = 1) => ({ item: `blockbound:${item}`, count });
const HEAD = ARMOR_SLOT_BASE, CHEST = ARMOR_SLOT_BASE + 1, LEGS = ARMOR_SLOT_BASE + 2, FEET = ARMOR_SLOT_BASE + 3;

describe('armor items', () => {
  it('have vanilla points, toughness and durability', () => {
    const expectPiece = (id: string, defense: number, toughness: number, durability: number) => {
      const d = getItem(`blockbound:${id}`)!;
      expect([d.armor?.defense, d.armor?.toughness, d.maxDamage, d.maxStack]).toEqual([defense, toughness, durability, 1]);
    };
    expectPiece('leather_helmet', 1, 0, 55);
    expectPiece('leather_chestplate', 3, 0, 80);
    expectPiece('iron_chestplate', 6, 0, 240);
    expectPiece('iron_boots', 2, 0, 195);
    expectPiece('golden_leggings', 3, 0, 105);
    expectPiece('chainmail_chestplate', 5, 0, 240);
    expectPiece('diamond_chestplate', 8, 2, 528);
    expectPiece('diamond_helmet', 3, 2, 363);
  });

  it('are crafted in the vanilla shapes', () => {
    const I = S('iron_ingot'), _ = null;
    expect(findCraftingRecipe([I, I, I, I, _, I, _, _, _], 3)?.result.item).toBe('blockbound:iron_helmet');
    expect(findCraftingRecipe([I, _, I, I, I, I, I, I, I], 3)?.result.item).toBe('blockbound:iron_chestplate');
    expect(findCraftingRecipe([I, I, I, I, _, I, I, _, I], 3)?.result.item).toBe('blockbound:iron_leggings');
    expect(findCraftingRecipe([I, _, I, I, _, I, _, _, _], 3)?.result.item).toBe('blockbound:iron_boots');
    const L = S('leather');
    expect(findCraftingRecipe([L, _, L, L, L, L, L, L, L], 3)?.result.item).toBe('blockbound:leather_chestplate');
    const D = S('diamond');
    expect(findCraftingRecipe([D, D, D, D, _, D, _, _, _], 3)?.result.item).toBe('blockbound:diamond_helmet');
  });

  it('the inventory sums points and toughness, and saves and loads worn pieces', () => {
    const inv = new Inventory();
    inv.armor = [S('diamond_helmet'), S('iron_chestplate'), null, { ...S('leather_boots'), damage: 7 }];
    expect(inv.armorValue()).toEqual({ defense: 3 + 6 + 1, toughness: 2 });
    const back = new Inventory();
    back.load(JSON.parse(JSON.stringify(inv.snapshot())));
    expect(back.armor).toEqual(inv.armor);
    // A piece in the wrong slot or an unknown item is not loaded.
    back.load({ ...inv.snapshot(), armor: [S('iron_boots'), S('stone'), null, null] });
    expect(back.armor).toEqual([null, null, null, null]);
    // Saves from before armor load with nothing worn.
    back.load({ slots: [], selected: 0, cursor: null });
    expect(back.armor).toEqual([null, null, null, null]);
  });
});

describe('equipping', () => {
  it('right-clicking with armor puts it on and swaps with what was worn', () => {
    const { p, send, messages } = setup();
    p.inventory.setSlot(0, S('iron_helmet'));
    send({ t: 'useItem', yaw: 0, pitch: 0 });
    expect(p.inventory.armor[0]?.item).toBe('blockbound:iron_helmet');
    expect(p.inventory.slots[0]).toBeNull();
    expect(messages.some((m) => m.t === 'fx' && m.kind === 'equip' && m.id === 'iron')).toBe(true);
    p.inventory.setSlot(0, S('diamond_helmet'));
    send({ t: 'useItem', yaw: 0, pitch: 0 });
    expect(p.inventory.armor[0]?.item).toBe('blockbound:diamond_helmet');
    expect(p.inventory.slots[0]?.item).toBe('blockbound:iron_helmet');
  });

  it('the same piece already worn is refused; creative wears a copy', () => {
    const s = setup();
    s.p.inventory.armor[1] = S('iron_chestplate');
    s.p.inventory.setSlot(0, S('iron_chestplate'));
    s.send({ t: 'useItem', yaw: 0, pitch: 0 });
    expect(s.p.inventory.slots[0]?.item).toBe('blockbound:iron_chestplate');
    expect(s.messages.some((m) => m.t === 'actionRejected' && m.reason === 'already worn')).toBe(true);
    const c = setup('creative');
    c.p.inventory.setSlot(0, S('golden_boots'));
    c.send({ t: 'useItem', yaw: 0, pitch: 0 });
    expect(c.p.inventory.armor[3]?.item).toBe('blockbound:golden_boots');
    expect(c.p.inventory.slots[0]?.item).toBe('blockbound:golden_boots');
  });

  it('armor slots accept only their piece; shift-click equips and unequips', () => {
    const { p, send } = setup();
    send({ t: 'openInventory' });
    p.inventory.setSlot(9, S('iron_leggings'));
    // Picking up leggings and clicking the head slot does nothing.
    send({ t: 'inventoryClick', slot: 9, button: 0, shift: false });
    send({ t: 'inventoryClick', slot: HEAD, button: 0, shift: false });
    expect(p.inventory.armor[0]).toBeNull();
    expect(p.inventory.cursor?.item).toBe('blockbound:iron_leggings');
    send({ t: 'inventoryClick', slot: LEGS, button: 0, shift: false });
    expect(p.inventory.armor[2]?.item).toBe('blockbound:iron_leggings');
    expect(p.inventory.cursor).toBeNull();
    // Shift-click off goes to the main inventory, shift-click on goes back.
    send({ t: 'inventoryClick', slot: LEGS, button: 0, shift: true });
    expect(p.inventory.armor[2]).toBeNull();
    const at = p.inventory.slots.findIndex((s) => s?.item === 'blockbound:iron_leggings');
    expect(at).toBeGreaterThanOrEqual(9);
    send({ t: 'inventoryClick', slot: at, button: 0, shift: true });
    expect(p.inventory.armor[2]?.item).toBe('blockbound:iron_leggings');
    // A block cannot go in the feet slot.
    p.inventory.setSlot(10, S('stone', 5));
    send({ t: 'inventoryClick', slot: 10, button: 0, shift: false });
    send({ t: 'inventoryClick', slot: FEET, button: 0, shift: false });
    expect(p.inventory.armor[3]).toBeNull();
    expect(p.inventory.cursor?.count).toBe(5);
    void CHEST;
  });

  it('armor slots are not reachable from a crafting table or furnace menu', () => {
    const { p, server, send } = setup();
    p.inventory.armor[1] = S('iron_chestplate');
    send({ t: 'openInventory' });
    send({ t: 'closeInventory' });
    // A 3x3 menu: the armor address is rejected and the piece stays worn.
    (server as unknown as { openMenu(p: ServerPlayer, m: unknown): void }).openMenu(p, new CraftingMenu({ inventory: p.inventory, drop: () => undefined }, 3));
    send({ t: 'inventoryClick', slot: CHEST, button: 0, shift: false });
    expect(p.inventory.armor[1]?.item).toBe('blockbound:iron_chestplate');
    expect(p.inventory.cursor).toBeNull();
    void MENU_SLOT_BASE;
  });
});

describe('damage', () => {
  it('worn armor reduces mob and arrow damage by the vanilla formula and wears every piece', () => {
    const { p, server } = setup();
    p.inventory.armor = [S('iron_helmet'), S('iron_chestplate'), S('iron_leggings'), S('iron_boots')];
    const dealt = server.damage(p, 8, 'mob');
    expect(dealt).toBeCloseTo(damageAfterArmor(8, 15, 0), 5);
    // f = 2; g = max(15 - 8/2, 3) = 11.
    expect(dealt).toBeCloseTo(8 * (1 - 11 / 25), 5);
    // max(1, floor(8 / 4)) = 2 durability off each piece.
    expect(p.inventory.armor.map((s) => s?.damage)).toEqual([2, 2, 2, 2]);
    p.stats.invulnerable = 0;
    const small = server.damage(p, 1, 'arrow');
    expect(small).toBeCloseTo(1 * (1 - 14.5 / 25), 5);
    expect(p.inventory.armor.map((s) => s?.damage)).toEqual([3, 3, 3, 3]);
  });

  it('toughness keeps big hits from going through (diamond)', () => {
    const { p, server } = setup();
    p.inventory.armor = [S('diamond_helmet'), S('diamond_chestplate'), S('diamond_leggings'), S('diamond_boots')];
    const dealt = server.damage(p, 15, 'mob');
    // f = 2 + 8/4 = 4; g = max(20 - 15/4, 4) = 16.25; 15 * (1 - 16.25/25).
    expect(dealt).toBeCloseTo(15 * (1 - 16.25 / 25), 5);
  });

  it('falling, drowning, starving, suffocating and burning do not touch armor', () => {
    const { p, server } = setup();
    p.inventory.armor = [S('iron_helmet'), S('iron_chestplate'), null, null];
    for (const cause of ['fall', 'drown', 'starve', 'inWall', 'onFire'] as const) {
      p.stats.invulnerable = 0;
      p.stats.health = 20;
      expect(server.damage(p, 4, cause)).toBe(4);
    }
    expect(p.inventory.armor.map((s) => s?.damage ?? 0)).toEqual([0, 0, 0, 0]);
    // Lava and standing in fire are reduced (not in vanilla #bypasses_armor).
    p.stats.invulnerable = 0;
    p.stats.health = 20;
    expect(server.damage(p, 4, 'lava')).toBeLessThan(4);
  });

  it('a piece that runs out breaks and stops protecting', () => {
    const { p, server, messages } = setup();
    p.inventory.armor = [{ ...S('leather_helmet'), damage: 54 }, null, null, null];
    const dealt = server.damage(p, 4, 'mob');
    expect(p.inventory.armor[0]).toBeNull();
    expect(messages.some((m) => m.t === 'toolBroke' && m.item === 'blockbound:leather_helmet')).toBe(true);
    // vanilla hurts the armor before reading its value, so the broken cap no longer counts.
    expect(dealt).toBe(4);
  });

  it('creative players neither take damage nor wear armor', () => {
    const { p, server } = setup('creative');
    p.inventory.armor = [S('iron_helmet'), null, null, null];
    expect(server.damage(p, 5, 'mob')).toBe(0);
    expect(p.inventory.armor[0]?.damage ?? 0).toBe(0);
  });

  it('dying drops worn armor with everything else', () => {
    const { p, server } = setup();
    p.inventory.armor = [S('iron_helmet'), null, S('golden_leggings'), null];
    server.damage(p, 100, 'generic');
    expect(p.inventory.armor.every((s) => s === null)).toBe(true);
    const dropped = [...server.entities.items.values()].map((e) => e.stack.item);
    expect(dropped).toEqual(expect.arrayContaining(['blockbound:iron_helmet', 'blockbound:golden_leggings']));
  });

  it('the saved inventory keeps worn armor', () => {
    const { p, server } = setup();
    p.inventory.armor = [null, { ...S('diamond_chestplate'), damage: 12 }, null, null];
    const saved = server.savedInventory(p);
    expect(saved.armor?.[1]).toEqual({ item: 'blockbound:diamond_chestplate', count: 1, damage: 12 });
  });
});

describe('repairing in the crafting grid', () => {
  it('two worn tools of the same kind combine their durability plus 5% (vanilla RepairItemRecipe)', async () => {
    const { repairResult, craftingResult } = await import('../../src/inventory/recipes');
    const pick = (damage: number) => ({ item: 'blockbound:iron_pickaxe', count: 1, damage });
    // Iron pickaxe: 250 uses. 250-200 + 250-180 + floor(12.5) = 132 left -> damage 118.
    expect(repairResult([pick(200), null, null, pick(180)])).toEqual({ item: 'blockbound:iron_pickaxe', count: 1, damage: 118 });
    // Combined past the maximum: a fresh tool.
    expect(repairResult([pick(10), pick(20)])).toEqual({ item: 'blockbound:iron_pickaxe', count: 1 });
    // Different tools, three tools, or non-damageable items do not combine.
    expect(repairResult([pick(10), { item: 'blockbound:stone_pickaxe', count: 1, damage: 3 }])).toBeNull();
    expect(repairResult([pick(10), pick(10), pick(10)])).toBeNull();
    expect(repairResult([{ item: 'blockbound:stick', count: 1 }, { item: 'blockbound:stick', count: 1 }])).toBeNull();
    // Armor repairs the same way; recipes still win where they match.
    expect(craftingResult([{ ...S('iron_boots'), damage: 150 }, null, null, { ...S('iron_boots'), damage: 100 }], 2)).toEqual({ item: 'blockbound:iron_boots', count: 1, damage: 46 });
    expect(craftingResult([S('oak_log'), null, null, null], 2)?.item).toBe('blockbound:oak_planks');
  });

  it('taking the repaired tool uses up both worn ones', () => {
    const { p, send } = setup();
    send({ t: 'openInventory' });
    p.inventory.setSlot(9, { ...S('stone_sword'), damage: 100 });
    p.inventory.setSlot(10, { ...S('stone_sword'), damage: 90 });
    send({ t: 'inventoryClick', slot: 9, button: 0, shift: false });
    send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 1, button: 0, shift: false });
    send({ t: 'inventoryClick', slot: 10, button: 0, shift: false });
    send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 4, button: 0, shift: false });
    // Stone sword: 131 uses. 31 + 41 + 6 = 78 left -> damage 53.
    send({ t: 'inventoryClick', slot: MENU_SLOT_BASE, button: 0, shift: true });
    const swords = p.inventory.slots.filter((s) => s?.item === 'blockbound:stone_sword');
    expect(swords).toEqual([{ item: 'blockbound:stone_sword', count: 1, damage: 53 }]);
    expect(p.menu?.slots.every((s) => s === null)).toBe(true);
  });
});

describe('creative armor slots', () => {
  it('a creative player takes armor from the palette onto the cursor and clicks it into its slot, and back out', () => {
    const { p, send } = setup('creative');
    send({ t: 'openInventory' }); // E opens the player's inventory menu in creative too
    send({ t: 'creativeSetCursor', stack: S('diamond_helmet') });
    send({ t: 'inventoryClick', slot: HEAD, button: 0, shift: false });
    expect(p.inventory.armor[0]).toMatchObject(S('diamond_helmet'));
    expect(p.inventory.cursor).toBeNull();
    // The wrong piece does not fit.
    send({ t: 'creativeSetCursor', stack: S('iron_boots') });
    send({ t: 'inventoryClick', slot: CHEST, button: 0, shift: false });
    expect(p.inventory.armor[1]).toBeNull();
    send({ t: 'inventoryClick', slot: FEET, button: 0, shift: false });
    expect(p.inventory.armor[3]).toMatchObject(S('iron_boots'));
    // Taking the helmet off again.
    send({ t: 'inventoryClick', slot: HEAD, button: 0, shift: false });
    expect(p.inventory.armor[0]).toBeNull();
    expect(p.inventory.cursor).toMatchObject(S('diamond_helmet'));
  });
});
