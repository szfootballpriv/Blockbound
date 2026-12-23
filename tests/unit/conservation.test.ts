import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import { ARMOR_SLOT_BASE, Inventory, type ItemStack } from '../../src/inventory/Inventory';
import { ARMOR_SLOTS, getItem } from '../../src/inventory/items';
import { FurnaceMenu } from '../../src/server/menus';
import * as B from '../../src/world/blocks';
import { MENU_SLOT_BASE, SLOT_OUTSIDE, type ClientMessage, type ServerMessage } from '../../src/game/protocol';
import { flatWorld } from './helpers';

/**
 * Item conservation: thousands of random clicks, drags, shift-clicks, drops,
 * menu opens and closes by two players sharing a furnace must never create
 * or destroy an item, change a tool's wear, overfill a stack or put a
 * non-armor item in an armor slot. Crafting is the only way items change, so
 * clicks on a crafting result are left out here (crafting has its own tests).
 */

const S = (item: string, count = 1, damage = 0): ItemStack => (damage ? { item: `blockbound:${item}`, count, damage } : { item: `blockbound:${item}`, count });
const FURNACE_AT = { x: 0, y: 64, z: -2 }, TABLE_AT = { x: 2, y: 64, z: -2 };

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
}

function setup() {
  const world = flatWorld(2, 64);
  world.setBlock(FURNACE_AT.x, FURNACE_AT.y, FURNACE_AT.z, B.FURNACE);
  world.setBlock(TABLE_AT.x, TABLE_AT.y, TABLE_AT.z, B.CRAFTING_TABLE);
  const server = new GameServer(world, { seed: 1, spawn: { x: 0.5, y: 64, z: 0.5 }, difficulty: 'normal' });
  server.mobs.spawning = false;
  const players: ServerPlayer[] = [];
  for (const [id, x] of [['a', 0.5], ['b', 1.5]] as const) {
    const msgs: ServerMessage[] = [];
    const p = createServerPlayer({ id, x, y: 64, z: 0.5, gameMode: 'survival', send: (m) => { msgs.push(m); } });
    p.onGround = true;
    server.addPlayer(p);
    players.push(p);
  }
  const a = players[0], b = players[1];
  a.inventory.setSlot(0, S('dirt', 64));
  a.inventory.setSlot(1, S('dirt', 23));
  a.inventory.setSlot(2, S('coal', 40));
  a.inventory.setSlot(5, S('golden_sword', 1, 12));
  a.inventory.setSlot(9, S('golden_sword', 1, 25));
  a.inventory.setSlot(10, S('iron_helmet', 1, 3));
  a.inventory.setSlot(11, S('egg', 16));
  a.inventory.setSlot(12, S('egg', 5));
  a.inventory.setSlot(20, S('raw_iron', 17));
  b.inventory.setSlot(0, S('cobblestone', 50));
  b.inventory.setSlot(3, S('iron_boots', 1));
  b.inventory.setSlot(4, S('diamond_chestplate', 1, 77));
  b.inventory.setSlot(8, S('oak_planks', 7));
  b.inventory.setSlot(13, S('coal', 64));
  b.inventory.setSlot(30, S('raw_gold', 9));
  b.inventory.armor[3] = S('leather_boots', 1, 4);
  return { world, server, a, b };
}

/** Every item in the game: inventories, cursors, armor, open crafting grids, the furnace, dropped items and thrown eggs. */
function census(server: GameServer, players: ServerPlayer[]): Map<string, number> {
  const out = new Map<string, number>();
  const add = (s: ItemStack | null | undefined) => {
    if (!s) return;
    const key = `${s.item}#${s.damage ?? 0}`;
    out.set(key, (out.get(key) ?? 0) + s.count);
  };
  for (const p of players) {
    p.inventory.slots.forEach(add);
    add(p.inventory.cursor);
    p.inventory.armor.forEach(add);
    add(p.inventory.offhand);
    // Crafting grids (not the result, which is only a preview); the furnace is counted once below.
    if (p.menu && !(p.menu instanceof FurnaceMenu)) p.menu.slots.slice(1).forEach(add);
  }
  server.blockEntities.furnaceAt(FURNACE_AT.x, FURNACE_AT.y, FURNACE_AT.z, true)!.items.forEach(add);
  for (const e of server.entities.items.values()) add(e.stack);
  // Thrown eggs still in flight (the server is not ticked here, so none has broken yet).
  for (const t of server.entities.thrown.values()) add({ item: t.item, count: 1 });
  return out;
}

function checkStacks(players: ServerPlayer[]): void {
  for (const p of players) {
    const all = [...p.inventory.slots, p.inventory.cursor, ...p.inventory.armor, ...(p.menu?.slots ?? [])];
    for (const s of all) {
      if (!s) continue;
      const def = getItem(s.item)!;
      expect(def).toBeDefined();
      expect(Number.isInteger(s.count) && s.count >= 1 && s.count <= def.maxStack).toBe(true);
    }
    p.inventory.armor.forEach((s, i) => { if (s) expect(getItem(s.item)?.armor?.slot).toBe(ARMOR_SLOTS[i]); });
    expect(p.inventory.slots.length).toBe(36);
    expect(Object.keys(p.inventory.slots).length).toBe(36);
  }
}

describe('item conservation under random clicking', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    it(`seed ${seed}: no items made or lost, no stack overfilled`, () => {
      const { server, a, b } = setup();
      const players = [a, b];
      const before = census(server, players);
      const r = rng(seed);
      const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
      const slotChoices = (p: ServerPlayer): number[] => {
        const base = [...Array(36).keys(), SLOT_OUTSIDE, ...[0, 1, 2, 3].map((i) => ARMOR_SLOT_BASE + i), 999, -5, 1.5, NaN, 40];
        if (!p.menu) return base;
        // Menu slots, without crafting results (index 0 of a crafting menu).
        const menu = p.menu.slots.map((_, i) => MENU_SLOT_BASE + i).filter((addr) => p.menu instanceof FurnaceMenu || addr !== MENU_SLOT_BASE);
        return [...base, ...menu, MENU_SLOT_BASE + 20];
      };
      for (let step = 0; step < 3000; step++) {
        const p = pick(players);
        const roll = r();
        let msg: ClientMessage;
        if (roll < 0.03) msg = { t: 'closeInventory' };
        else if (roll < 0.05) msg = { t: 'openInventory' };
        else if (roll < 0.07) msg = { t: 'placeBlock', ...FURNACE_AT, face: 2 };
        else if (roll < 0.085) msg = { t: 'placeBlock', ...TABLE_AT, face: 2 };
        else if (roll < 0.1) msg = { t: 'drop', all: r() < 0.5 };
        else if (roll < 0.11) msg = { t: 'selectSlot', slot: Math.floor(r() * 9) };
        else if (roll < 0.115) msg = { t: 'creativeSetSlot', slot: 3, stack: S('diamond', 64) };
        else if (roll < 0.12) msg = { t: 'creativeSetCursor', stack: S('diamond', 64) };
        else if (roll < 0.125) msg = { t: 'useItem', yaw: 0, pitch: 0 };
        else {
          // A click on the result of a crafting menu would craft: skip those.
          const slot = pick(slotChoices(p));
          if (p.menu && !(p.menu instanceof FurnaceMenu) && slot === MENU_SLOT_BASE) continue;
          msg = r() < 0.3 ? { t: 'inventoryKey', slot, to: pick([0, 1, 4, 8, 40, 40, 'one', 'all', 9, -1, 2.5] as const) } : { t: 'inventoryClick', slot, button: r() < 0.6 ? 0 : 1, shift: r() < 0.25 };
        }
        // Equipping armor by use is allowed (it only moves the piece), but no crafting: if a
        // crafting result exists and a shift-click could hit it, that is excluded above.
        server.handle(p.id, structuredClone(msg));
        checkStacks(players);
      }
      for (const p of players) server.handle(p.id, { t: 'closeInventory' });
      const after = census(server, players);
      expect(Object.fromEntries([...after].sort())).toEqual(Object.fromEntries([...before].sort()));
      checkStacks(players);
      // Survival players got nothing from creative messages.
      expect(after.has('blockbound:diamond#0')).toBe(false);
    });
  }

  it('the hotbar, offhand and drop keys over a slot', () => {
    const { server, a } = setup(), inv = a.inventory, key = (slot: number, to: number | 'one' | 'all') => server.handle('a', { t: 'inventoryKey', slot, to });
    inv.slots.fill(null); inv.armor.fill(null); inv.offhand = null;
    inv.slots[0] = S('dirt', 5); inv.slots[20] = S('stone', 7); inv.slots[21] = S('oak_log', 3); inv.slots[1] = S('carved_pumpkin', 9); inv.slots[30] = S('iron_helmet');
    server.handle('a', { t: 'openInventory' });
    key(20, 0); expect([inv.slots[0], inv.slots[20]]).toEqual([S('stone', 7), S('dirt', 5)]);
    key(20, 40); expect([inv.offhand, inv.slots[20]]).toEqual([S('dirt', 5), null]);
    // A helmet slot takes one pumpkin of nine; dirt does not go on a head.
    key(ARMOR_SLOT_BASE, 1); expect([inv.armor[0], inv.slots[1]]).toEqual([S('carved_pumpkin'), S('carved_pumpkin', 8)]);
    key(ARMOR_SLOT_BASE, 0); expect(inv.armor[0]).toEqual(S('carved_pumpkin'));
    // What is crafted goes to the hotbar, once for each press, and nothing goes into the result.
    server.handle('a', { t: 'inventoryClick', slot: 21, button: 0, shift: false }); server.handle('a', { t: 'inventoryClick', slot: MENU_SLOT_BASE + 1, button: 0, shift: false });
    key(MENU_SLOT_BASE, 0); expect(inv.slots[0]).toEqual(S('stone', 7)); expect(a.menu!.slots[1]?.count).toBe(3);
    key(MENU_SLOT_BASE, 5); expect(inv.slots[5]).toEqual(S('oak_planks', 4)); expect(a.menu!.slots[1]?.count).toBe(2);
    const lying = () => [...server.entities.items.values()].reduce((n, e) => n + (e.stack.item === 'blockbound:oak_planks' ? e.stack.count : 0), 0);
    key(MENU_SLOT_BASE, 'all'); expect(lying()).toBe(8); expect(a.menu!.slots[1]).toBeNull();
    key(5, 'one'); expect(inv.slots[5]).toEqual(S('oak_planks', 3)); key(5, 'all'); expect(inv.slots[5]).toBeNull(); expect(lying()).toBe(12);
    // Not with something in hand, and not a helmet that is cursed to stay.
    server.handle('a', { t: 'inventoryClick', slot: 0, button: 0, shift: false }); key(30, 2); expect(inv.slots[2] ?? null).toBeNull();
    server.handle('a', { t: 'inventoryClick', slot: 0, button: 0, shift: false });
    inv.armor[0] = { ...S('iron_helmet'), ench: { binding_curse: 1 } }; key(ARMOR_SLOT_BASE, 6); key(ARMOR_SLOT_BASE, 'all'); expect(inv.armor[0]).not.toBeNull();
  });

  it('saving a player with a full crafting grid and a held stack keeps every item', () => {
    const { server, a } = setup();
    server.handle('a', { t: 'openInventory' });
    // Put 10 dirt in each grid cell and hold the iron helmet.
    for (const cell of [1, 2, 3, 4]) {
      server.handle('a', { t: 'inventoryClick', slot: 0, button: 0, shift: false });
      server.handle('a', { t: 'inventoryClick', slot: MENU_SLOT_BASE + cell, button: 1, shift: false });
      server.handle('a', { t: 'inventoryClick', slot: 0, button: 0, shift: false });
    }
    server.handle('a', { t: 'inventoryClick', slot: 10, button: 0, shift: false });
    const saved = server.savedInventory(a);
    const count = (id: string) => [...saved.slots, saved.cursor].reduce((n, s) => n + (s?.item === `blockbound:${id}` ? s.count : 0), 0);
    expect(count('dirt')).toBe(87);
    expect(count('iron_helmet')).toBe(1);
  });

  it('a crafting grid that cannot fit back into a full inventory is saved as overflow and dropped on joining', () => {
    const { server, a } = setup();
    for (let i = 0; i < 36; i++) if (!a.inventory.slots[i]) a.inventory.setSlot(i, S('stick', 64));
    server.handle('a', { t: 'openInventory' });
    // Put a stick into the grid, then hold a full stack of eggs on the cursor.
    server.handle('a', { t: 'inventoryClick', slot: 3, button: 0, shift: false });
    server.handle('a', { t: 'inventoryClick', slot: MENU_SLOT_BASE + 2, button: 0, shift: false });
    server.handle('a', { t: 'inventoryClick', slot: 11, button: 0, shift: false });
    // A stick took slot 3's place in the grid; slot 3 is empty, so fill it to make the inventory full again.
    a.inventory.setSlot(3, S('dirt', 64));
    expect(a.inventory.cursor?.item).toBe('blockbound:egg');
    a.inventory.setSlot(11, S('dirt', 64));
    const saved = JSON.parse(JSON.stringify(server.savedInventory(a)));
    expect(saved.overflow).toEqual([S('stick', 64)]);
    // Joining again with that save: the sticks land on the ground, nothing is lost.
    const world2 = flatWorld(2, 64);
    const server2 = new GameServer(world2, { seed: 1, spawn: { x: 0.5, y: 64, z: 0.5 }, difficulty: 'normal' });
    const inv = new Inventory();
    inv.load(saved);
    const p2 = createServerPlayer({ id: 'a', x: 0.5, y: 64, z: 0.5, gameMode: 'survival', inventory: inv, send: () => undefined });
    server2.addPlayer(p2);
    const dropped = [...server2.entities.items.values()].map((e) => e.stack);
    expect(dropped).toContainEqual(S('stick', 64));
    expect(server2.savedInventory(p2).overflow).toBeUndefined();
  });

  it('two players keep separate inventories, armor, stats and deaths', () => {
    const { server, a, b } = setup();
    const bBefore = JSON.stringify([b.inventory.snapshot(), b.stats.save()]);
    a.inventory.armor[0] = S('iron_helmet');
    server.damage(a, 6, 'mob');
    a.stats.food = 3;
    server.handle('a', { t: 'drop', all: true });
    server.damage(a, 100, 'generic');
    expect(a.stats.dead).toBe(true);
    expect(a.inventory.slots.every((s) => !s) && a.inventory.armor.every((s) => !s)).toBe(true);
    // Player b is untouched by all of it.
    expect(b.stats.dead).toBe(false);
    expect(JSON.stringify([b.inventory.snapshot(), b.stats.save()])).toBe(bBefore);
    // a respawns with full stats; b's items are still b's.
    server.handle('a', { t: 'respawn' });
    expect([a.stats.health, a.stats.food]).toEqual([20, 20]);
    expect(b.inventory.slots[0]).toEqual(S('cobblestone', 50));
  });
});
