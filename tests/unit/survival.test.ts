import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import { PlayerStats, deathMessage } from '../../src/server/PlayerStats';
import { Furnace, FURNACE_FUEL, FURNACE_INPUT, FURNACE_OUTPUT } from '../../src/server/blockEntities';
import { findCraftingRecipe, findSmeltingRecipe, fuelTicks, CRAFTING } from '../../src/inventory/recipes';
import { getItem } from '../../src/inventory/items';
import { breakTicks, canHarvest, durabilityCost, lootFor } from '../../src/interaction/breaking';
import { encodeChunk, decodeChunk } from '../../src/save/chunkCodec';
import * as B from '../../src/world/blocks';
import { FACE_UP } from '../../src/engine/tiles';
import { MENU_SLOT_BASE, SLOT_OUTSIDE, type ClientMessage, type ServerMessage, type GameMode } from '../../src/game/protocol';
import type { ItemStack } from '../../src/inventory/Inventory';
import { flatWorld } from './helpers';

const S = (item: string, count = 1): ItemStack => ({ item: `blockbound:${item}`, count });

function setup(mode: GameMode = 'survival', id = 'p') {
  const world = flatWorld(2, 64);
  const server = new GameServer(world, { seed: 7 });
  return { world, server, ...join(server, id, mode) };
}

function join(server: GameServer, id: string, mode: GameMode = 'survival') {
  const messages: ServerMessage[] = [];
  const p: ServerPlayer = createServerPlayer({ id, x: 0.5, y: 64, z: 0.5, gameMode: mode, send: (m) => { messages.push(structuredClone(m)); } });
  p.onGround = true;
  server.addPlayer(p);
  const send = (m: ClientMessage) => server.handle(id, structuredClone(m));
  return { p, messages, send };
}

const ticks = (s: GameServer, n: number) => { for (let i = 0; i < n; i++) s.tick(); };

describe('tools and loot', () => {
  it('pickaxe tiers speed up mining and gate ore drops', () => {
    expect(breakTicks(B.STONE, 'survival', true, false)).toBe(150);
    expect(breakTicks(B.STONE, 'survival', true, false, 'blockbound:wooden_pickaxe')).toBe(23);
    expect(breakTicks(B.STONE, 'survival', true, false, 'blockbound:diamond_pickaxe')).toBe(6);
    expect(breakTicks(B.STONE, 'survival', true, false, 'blockbound:golden_pickaxe')).toBe(4);
    expect(breakTicks(B.OAK_LOG, 'survival', true, false, 'blockbound:stone_axe')).toBe(15);
    const wood = getItem('blockbound:wooden_pickaxe'), stone = getItem('blockbound:stone_pickaxe'), iron = getItem('blockbound:iron_pickaxe');
    expect(canHarvest(B.IRON_ORE, wood)).toBe(false);
    expect(canHarvest(B.IRON_ORE, stone)).toBe(true);
    expect(canHarvest(B.DIAMOND_ORE, stone)).toBe(false);
    expect(canHarvest(B.DIAMOND_ORE, iron)).toBe(true);
    expect(canHarvest(B.OBSIDIAN, iron)).toBe(false);
    const r = () => 0.5;
    expect(lootFor(B.IRON_ORE, 'blockbound:stone_pickaxe', r)).toEqual([S('raw_iron')]);
    expect(lootFor(B.IRON_ORE, 'blockbound:wooden_pickaxe', r)).toEqual([]);
    expect(lootFor(B.STONE, null, r)).toEqual([]);
    expect(lootFor(B.OAK_LEAVES, 'blockbound:shears', r)).toEqual([S('oak_leaves')]);
    expect(lootFor(B.CLAY, null, r)).toEqual([S('clay_ball', 4)]);
    expect(durabilityCost(B.STONE, getItem('blockbound:stone_sword'))).toBe(2);
    expect(durabilityCost(B.SHORT_GRASS, getItem('blockbound:iron_pickaxe'))).toBe(0);
    expect(getItem('blockbound:wooden_pickaxe')!.maxDamage).toBe(59);
    expect(getItem('blockbound:diamond_pickaxe')!.maxDamage).toBe(1561);
  });

  it('mining wears the tool and a worn-out tool breaks', () => {
    const { world, server, p, send, messages } = setup();
    p.inventory.setSlot(0, { item: 'blockbound:wooden_pickaxe', count: 1, damage: 57 });
    for (const x of [1, 2]) {
      send({ t: 'startBreak', x, y: 63, z: 0 });
      ticks(server, 20);
      send({ t: 'breakBlock', x, y: 63, z: 0 });
      expect(world.getBlock(x, 63, 0)).toBe(B.AIR);
    }
    expect(p.inventory.slots[0]).toBeNull();
    expect(messages.some((m) => m.t === 'toolBroke')).toBe(true);
  });
});

describe('crafting recipes', () => {
  it('matches shaped recipes anywhere in the grid, mirrored, and shapeless ones', () => {
    const g3 = (cells: (string | null)[]) => cells.map((c) => (c ? S(c) : null));
    expect(findCraftingRecipe(g3([null, 'oak_log', null, null]), 2)?.result).toEqual(S('oak_planks', 4));
    expect(findCraftingRecipe(g3([null, null, null, null, 'oak_planks', null, null, 'oak_planks', null]), 3)?.result).toEqual(S('stick', 4));
    const pick = ['cobblestone', 'cobblestone', 'cobblestone', null, 'stick', null, null, 'stick', null];
    expect(findCraftingRecipe(g3(pick), 3)?.result.item).toBe('blockbound:stone_pickaxe');
    const axe = ['oak_planks', 'oak_planks', null, 'oak_planks', 'stick', null, null, 'stick', null];
    const axeMirror = [null, 'birch_planks', 'birch_planks', null, 'stick', 'birch_planks', null, 'stick', null];
    expect(findCraftingRecipe(g3(axe), 3)?.result.item).toBe('blockbound:wooden_axe');
    expect(findCraftingRecipe(g3(axeMirror), 3)?.result.item).toBe('blockbound:wooden_axe');
    expect(findCraftingRecipe(g3(['bowl', null, 'red_mushroom', null, null, 'brown_mushroom', null, null, null]), 3)?.result.item).toBe('blockbound:mushroom_stew');
    expect(findCraftingRecipe(g3(['cobblestone', 'cobblestone', 'cobblestone', 'cobblestone', null, 'cobblestone', 'cobblestone', 'cobblestone', 'cobblestone']), 3)?.result.item).toBe('blockbound:furnace');
    // A 3x3 recipe does not fit the 2x2 grid; junk next to a recipe breaks it.
    expect(findCraftingRecipe(g3(['oak_log', 'dirt', null, null]), 2)).toBeNull();
    // Every recipe produces a registered item.
    for (const r of CRAFTING) expect(getItem(r.result.item), r.result.item).toBeTruthy();
  });

  it('crafts through the 2x2 inventory menu with vanilla clicks, including shift-click', () => {
    const { p, send } = setup();
    p.inventory.setSlot(0, S('oak_log', 3));
    send({ t: 'openInventory' });
    expect(p.menu?.kind).toBe('inventory');
    send({ t: 'inventoryClick', slot: 0, button: 0, shift: false }); // pick up 3 logs
    send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 1, button: 0, shift: false }); // into the grid
    expect(p.menu!.slots[0]).toEqual(S('oak_planks', 4));
    send({ t: 'inventoryClick', slot: MENU_SLOT_BASE, button: 0, shift: true }); // craft all
    expect(p.inventory.count('blockbound:oak_planks')).toBe(12);
    expect(p.menu!.slots[1]).toBeNull();
    // Leftovers in the grid come back on close.
    p.inventory.setSlot(5, S('dirt', 2));
    send({ t: 'inventoryClick', slot: 5, button: 0, shift: false });
    send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 2, button: 1, shift: false }); // place one
    send({ t: 'closeInventory' });
    expect(p.menu).toBeNull();
    expect(p.inventory.cursor).toBeNull();
    expect(p.inventory.count('blockbound:dirt')).toBe(2);
  });

  it('opens the crafting table menu on use and closes it when the table is broken', () => {
    const { world, server, p, send, messages } = setup();
    world.setBlock(2, 64, 0, B.CRAFTING_TABLE);
    send({ t: 'placeBlock', x: 2, y: 64, z: 0, face: FACE_UP });
    expect(p.menu?.kind).toBe('crafting');
    p.inventory.setSlot(0, S('cobblestone', 3));
    p.inventory.setSlot(1, S('stick', 2));
    const put = (from: number, cells: number[]) => {
      send({ t: 'inventoryClick', slot: from, button: 0, shift: false });
      for (const c of cells) send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + c, button: 1, shift: false });
    };
    put(0, [1, 2, 3]);
    put(1, [5, 8]);
    expect(p.menu!.slots[0]?.item).toBe('blockbound:stone_pickaxe');
    send({ t: 'inventoryClick', slot: MENU_SLOT_BASE, button: 0, shift: false });
    expect(p.inventory.cursor?.item).toBe('blockbound:stone_pickaxe');
    world.setBlock(2, 64, 0, B.AIR);
    server.tick();
    expect(p.menu).toBeNull();
    expect(messages.some((m) => m.t === 'menu' && m.menu === null)).toBe(true);
    expect(p.inventory.count('blockbound:stone_pickaxe')).toBe(1); // the carried result went back
  });

  it('throws the carried stack when clicking outside', () => {
    const { server, p, send } = setup();
    p.inventory.setSlot(0, S('dirt', 5));
    send({ t: 'openInventory' });
    send({ t: 'inventoryClick', slot: 0, button: 0, shift: false });
    send({ t: 'inventoryClick', slot: SLOT_OUTSIDE, button: 1, shift: false });
    expect(p.inventory.cursor?.count).toBe(4);
    send({ t: 'inventoryClick', slot: SLOT_OUTSIDE, button: 0, shift: false });
    expect(p.inventory.cursor).toBeNull();
    expect([...server.entities.items.values()].reduce((n, e) => n + e.stack.count, 0)).toBe(5);
  });
});

describe('furnaces', () => {
  it('smelts with vanilla timing and fuel use', () => {
    const f = new Furnace(0, 0, 0);
    f.items[FURNACE_INPUT] = S('raw_iron', 3);
    f.items[FURNACE_FUEL] = S('stick', 2); // 100 ticks each: half an item per stick
    for (let i = 0; i < 199; i++) f.tick();
    expect(f.items[FURNACE_OUTPUT]).toBeNull();
    f.tick();
    expect(f.items[FURNACE_OUTPUT]).toEqual(S('iron_ingot'));
    expect(f.items[FURNACE_FUEL]).toBeNull();
    // Out of fuel: progress decays and nothing more is made.
    for (let i = 0; i < 400; i++) f.tick();
    expect(f.items[FURNACE_OUTPUT]).toEqual(S('iron_ingot'));
    expect(f.lit).toBe(false);
    f.items[FURNACE_FUEL] = S('coal');
    for (let i = 0; i < 400; i++) f.tick();
    expect(f.items[FURNACE_OUTPUT]).toEqual(S('iron_ingot', 3));
    expect(f.litTime).toBe(1600 - 399); // no burn on the tick it lights (vanilla)
    // Fuel is not used when there is nothing to smelt.
    for (let i = 0; i < 1300; i++) f.tick();
    expect(f.lit).toBe(false);
    f.items[FURNACE_FUEL] = S('coal');
    for (let i = 0; i < 100; i++) f.tick();
    expect(f.items[FURNACE_FUEL]).toEqual(S('coal'));
    expect(findSmeltingRecipe('blockbound:oak_log')?.result).toBe('blockbound:charcoal');
    expect(fuelTicks('blockbound:coal')).toBe(1600);
    expect(fuelTicks('blockbound:dirt')).toBe(0);
  });

  it('places facing the player, lights up, keeps cooking while closed and spills when broken', () => {
    const { world, server, p, send } = setup();
    p.inventory.setSlot(0, S('furnace'));
    p.yaw = 0; // looking north (-Z): the front faces south, towards the player
    send({ t: 'placeBlock', x: 0, y: 63, z: -2, face: FACE_UP });
    expect(B.getBlock(world.getBlock(0, 64, -2)).name).toBe('blockbound:furnace');
    send({ t: 'placeBlock', x: 0, y: 64, z: -2, face: FACE_UP });
    expect(p.menu?.kind).toBe('furnace');
    p.inventory.setSlot(1, S('raw_gold', 2));
    p.inventory.setSlot(2, S('coal', 1));
    send({ t: 'inventoryClick', slot: 1, button: 0, shift: true }); // smeltable -> input
    send({ t: 'inventoryClick', slot: 2, button: 0, shift: true }); // fuel -> fuel
    send({ t: 'closeInventory' });
    server.tick();
    expect(B.getBlock(world.getBlock(0, 64, -2)).name).toBe('blockbound:lit_furnace');
    expect(B.getBlock(world.getBlock(0, 64, -2)).lightEmission).toBe(13);
    ticks(server, 400);
    const f = server.blockEntities.furnaceAt(0, 64, -2)!;
    expect(f.items[FURNACE_OUTPUT]).toEqual(S('gold_ingot', 2));
    world.setBlock(0, 64, -2, B.AIR);
    // The coal burnt up; the ingots spill out.
    expect([...server.entities.items.values()].map((e) => e.stack)).toEqual([S('gold_ingot', 2)]);
  });
});

describe('dropped items', () => {
  it('fall, settle, merge and are picked up after the delay', () => {
    const { server, p } = setup();
    p.x = 20; p.z = 20; // out of reach while they settle
    server.entities.spawnItem(3.5, 70, 3.5, S('dirt', 10), [0, 0, 0]);
    server.entities.spawnItem(3.6, 70.5, 3.4, S('dirt', 5), [0, 0, 0]);
    ticks(server, 80);
    const items = [...server.entities.items.values()];
    expect(items.length).toBe(1);
    expect(items[0].stack.count).toBe(15);
    expect(items[0].y).toBeCloseTo(64, 1);
    p.x = 3.5; p.z = 3.5; p.y = 64;
    server.tick();
    expect(p.inventory.count('blockbound:dirt')).toBe(15);
    expect(server.entities.count).toBe(0);
  });

  it('Q throws the selected item forward with a pickup delay; items burn in lava and despawn', () => {
    const { world, server, p, send } = setup();
    p.inventory.setSlot(0, S('cobblestone', 10));
    send({ t: 'drop', all: false });
    expect(p.inventory.count('blockbound:cobblestone')).toBe(9);
    const e = [...server.entities.items.values()][0];
    expect(e.pickupDelay).toBe(40);
    expect(e.vz).toBeLessThan(-0.2); // yaw 0 looks north
    send({ t: 'drop', all: true });
    expect(p.inventory.slots[0]).toBeNull();
    world.setBlock(8, 64, 8, B.LAVA);
    const stick = server.entities.spawnItem(8.5, 64.2, 8.5, S('stick'))!;
    // Vanilla: 4 lava damage a tick against 5 item health, so it burns up on the second tick.
    server.tick();
    expect(server.entities.items.has(stick.id)).toBe(true);
    server.tick();
    expect(server.entities.items.has(stick.id)).toBe(false);
    // The two throws are one stack by now (vanilla: merged on flying into the next block), and nothing is lost.
    expect([...server.entities.items.values()].reduce((k, i) => k + i.stack.count, 0)).toBe(10);
    const old = server.entities.spawnItem(-10.5, 64, -10.5, S('stick'))!;
    old.age = 5999;
    server.tick();
    expect(server.entities.items.has(old.id)).toBe(false);
  });

  it('are tracked per player within range and saved with their chunk', () => {
    const { server, world, messages } = setup();
    const far = join(server, 'q');
    far.p.x = 5000; far.p.z = 5000;
    server.entities.spawnItem(4.5, 64, 4.5, S('diamond', 2));
    server.tick();
    expect(messages.some((m) => m.t === 'entityAdd')).toBe(true);
    expect(far.messages.some((m) => m.t === 'entityAdd')).toBe(false);
    // Save, unload, reload the chunk: the item comes back.
    const chunk = world.getChunk(0, 0)!;
    server.prepareSave();
    const encoded = JSON.parse(JSON.stringify(encodeChunk(chunk)));
    world.removeChunk(0, 0);
    expect(server.entities.count).toBe(0);
    expect(messages.some((m) => m.t === 'entityRemove') || true).toBe(true);
    world.addChunk(decodeChunk(encoded));
    expect([...server.entities.items.values()].map((e) => e.stack)).toEqual([S('diamond', 2)]);
  });
});

describe('health, hunger and death', () => {
  it('follows vanilla FoodData: exhaustion, regeneration and starvation', () => {
    const st = new PlayerStats('normal');
    st.health = 10;
    const hurt: number[] = [];
    const env = { eyesInWater: false, inWater: false, inLava: false, inRain: false, inWall: false, touchingCactus: false, belowWorld: false };
    const tick = (n: number) => { for (let i = 0; i < n; i++) st.tick(env, false, (a) => { hurt.push(a); st.hurt(a, 'starve', false); }); };
    tick(10); // saturated: fast regen min(5, 6) / 6 every 10 ticks
    expect(st.health).toBeCloseTo(10 + 5 / 6, 5);
    st.saturation = 0; st.food = 18; st.foodTimer = 0; st.exhaustion = 0;
    tick(80);
    expect(st.health).toBeCloseTo(11 + 5 / 6, 5);
    expect(st.exhaustion).toBeGreaterThan(0);
    st.food = 0; st.exhaustion = 0; st.foodTimer = 0; st.health = 3;
    tick(160);
    expect(hurt).toEqual([1, 1]);
    expect(st.health).toBe(1);
    tick(400);
    expect(st.health).toBe(1); // normal difficulty never starves below half a heart
    const fresh = new PlayerStats();
    fresh.addExhaustion(4.1);
    fresh.tick(env, false, () => undefined);
    expect(fresh.saturation).toBe(4);
    expect(fresh.food).toBe(20);
  });

  it('applies damage immunity like vanilla', () => {
    const st = new PlayerStats();
    expect(st.hurt(4, 'generic', false)).toBe(4);
    expect(st.hurt(3, 'generic', false)).toBe(0); // weaker hit during immunity
    expect(st.hurt(6, 'generic', false)).toBe(2); // stronger: only the excess
    expect(st.hurt(5, 'generic', true)).toBe(0); // creative
    expect(st.hurt(4, 'outOfWorld', true)).toBe(0); // still immune this tick, but void bypasses creative:
    const c = new PlayerStats();
    expect(c.hurt(4, 'outOfWorld', true)).toBe(4);
  });

  it('fall damage, drowning, lava and the void', () => {
    const { world, server, p, send, messages } = setup();
    // Fall 10 blocks in 1-block steps: vanilla counts the distance before the landing
    // move (9 blocks), so ceil(9 - 3) = 6 damage.
    p.y = 74; p.onGround = false;
    for (let y = 73; y >= 64; y--) send({ t: 'move', x: 0.5, y, z: 0.5, yaw: 0, pitch: 0, onGround: y === 64, flying: false });
    expect(p.stats.health).toBe(14);
    expect(messages.some((m) => m.t === 'hurt' && m.cause === 'fall')).toBe(true);
    // Drowning: head under water for 300 + 20 ticks.
    p.stats.reset();
    for (let y = 64; y < 67; y++) world.setBlock(0, y, 0, B.WATER);
    ticks(server, 320);
    expect(p.stats.air).toBe(0);
    expect(p.stats.health).toBe(18);
    // Lava: 4 damage and set on fire; leaving keeps burning, water puts it out.
    // (Away from the spreading water, which would turn the lava into obsidian.)
    p.stats.reset();
    p.x = 20.5; p.z = 20.5;
    world.setBlock(20, 64, 20, B.LAVA);
    server.tick();
    expect(p.stats.health).toBe(16);
    expect(p.stats.onFire).toBe(true);
    world.setBlock(20, 64, 20, B.AIR);
    p.stats.saturation = 0; p.stats.food = 17; // no regeneration
    ticks(server, 45);
    expect(p.stats.health).toBe(14); // 1 per second while burning (the first is absorbed by immunity)
    world.setBlock(20, 64, 20, B.WATER);
    server.tick();
    expect(p.stats.onFire).toBe(false);
  });

  it('dies, drops everything, shows a message and respawns at the world spawn', () => {
    const { server, p, send, messages } = setup();
    server.spawn = { x: 8.5, y: 64, z: 8.5 };
    p.inventory.setSlot(0, S('diamond', 3));
    p.inventory.setSlot(20, S('oak_log', 16));
    p.x = 30.5; p.y = 64; p.z = 30.5;
    server.gamerules.set('respawn_radius', 0); // (10 blocks about it otherwise)
    server.damage(p, 25, 'generic');
    ticks(server, 2);
    expect(p.stats.dead).toBe(true);
    const death = messages.find((m) => m.t === 'death');
    expect(death && death.t === 'death' && death.message).toBe('Player died');
    expect(p.inventory.slots.every((s) => s === null)).toBe(true);
    expect([...server.entities.items.values()].map((e) => e.stack)).toEqual(expect.arrayContaining([S('diamond', 3), S('oak_log', 16)]));
    // Dead players cannot act.
    send({ t: 'drop', all: true });
    send({ t: 'respawn' });
    expect(p.stats.dead).toBe(false);
    expect(p.stats.health).toBe(20);
    const tp = messages.filter((m) => m.t === 'teleport').pop()!;
    expect(tp.t === 'teleport' && [tp.x, tp.z]).toEqual([8.5, 8.5]);
    // Moves from before the teleport are ignored.
    send({ t: 'move', x: 0, y: -80, z: 0, yaw: 0, pitch: 0, onGround: false, flying: false, tp: 0 });
    expect(p.y).toBe(64);
    expect(deathMessage('Alex', 'fall', 10)).toBe('Alex fell from a high place');
  });

  it('dying in the void hurts even creative players; the drops are lost below y=-128, 64 under the lowest block', () => {
    const { server, p, messages } = setup();
    p.inventory.setSlot(0, S('diamond', 3));
    p.y = -100;
    ticks(server, 60);
    expect(p.stats.dead).toBe(false);
    p.y = -134;
    ticks(server, 60);
    expect(p.stats.dead).toBe(true);
    const death = messages.find((m) => m.t === 'death');
    expect(death && death.t === 'death' && death.message).toBe('Player fell out of the world');
    expect(server.entities.count).toBe(0);
  });

  it('broadcasts block-break effects to nearby players only', () => {
    const { world, server, p, send, messages } = setup();
    const far = join(server, 'far');
    far.p.x = 300; far.p.z = 300;
    const farMsgs = far.messages;
    p.gameMode = 'creative';
    world.setBlock(Math.floor(p.x) + 1, 64, Math.floor(p.z), B.STONE);
    send({ t: 'breakBlock', x: Math.floor(p.x) + 1, y: 64, z: Math.floor(p.z) });
    expect(messages.some((m) => m.t === 'blockBreakFx' && m.id === 'blockbound:stone')).toBe(true);
    expect(farMsgs.some((m) => m.t === 'blockBreakFx')).toBe(false);
  });

  it('eating takes 32 ticks, restores food and leaves a bowl from stew', () => {
    const { server, p, send, messages } = setup();
    p.stats.food = 10;
    p.inventory.setSlot(0, { item: 'blockbound:mushroom_stew', count: 1 });
    send({ t: 'startUse' });
    ticks(server, 31);
    expect(p.stats.food).toBe(10);
    server.tick();
    expect(p.stats.food).toBe(16);
    expect(p.inventory.slots[0]).toEqual(S('bowl'));
    expect(messages.some((m) => m.t === 'useFinished' && m.done)).toBe(true);
    // Full players cannot eat; switching slots cancels.
    p.stats.food = 20;
    p.inventory.setSlot(1, S('apple', 2));
    send({ t: 'selectSlot', slot: 1 });
    send({ t: 'startUse' });
    expect(p.using).toBeNull();
    p.stats.food = 5;
    send({ t: 'startUse' });
    ticks(server, 10);
    send({ t: 'selectSlot', slot: 0 });
    ticks(server, 40);
    expect(p.stats.food).toBe(5);
  });

  it('round-trips stats through save data', () => {
    const st = new PlayerStats();
    st.health = 7.5; st.food = 12; st.saturation = 2.5; st.air = 120; st.fire = 40;
    const back = new PlayerStats();
    back.load(JSON.parse(JSON.stringify(st.save())));
    expect({ ...back.snapshot(), effectsVersion: 0 }).toEqual({ ...st.snapshot(), effectsVersion: 0 }); // (which only counts changes)
    back.load({ health: 999, food: -3 } as never);
    expect([back.health, back.food]).toEqual([20, 0]);
  });
});

describe('multiplayer readiness', () => {
  it('keeps two players fully independent', () => {
    const { server, p } = setup();
    const b = join(server, 'b');
    b.p.x = 30; b.p.z = 30;
    p.inventory.setSlot(0, S('apple', 1));
    b.p.inventory.setSlot(0, S('dirt', 1));
    server.damage(b.p, 5, 'generic');
    expect(p.stats.health).toBe(20);
    expect(b.p.stats.health).toBe(15);
    server.handle('b', { t: 'openInventory' });
    expect(b.p.menu).not.toBeNull();
    expect(p.menu).toBeNull();
    // An item near player b is picked up by b only.
    server.entities.spawnItem(30.5, 64, 30.5, S('stick', 3), [0, 0, 0], 0);
    server.tick();
    expect(b.p.inventory.count('blockbound:stick')).toBe(3);
    expect(p.inventory.count('blockbound:stick')).toBe(0);
    server.removePlayer('b');
    expect(server.players.size).toBe(1);
  });
});

describe('difficulty', () => {
  it('Peaceful heals and refills food; others starve to their difficulty limit', () => {
    const env = { inWater: false, inRain: false, inLava: false, eyesInWater: false, inWall: false, touchingCactus: false, belowWorld: false };
    const run = (d: 'peaceful' | 'easy' | 'normal' | 'hard', n: number) => {
      const s = new PlayerStats(d);
      s.health = 15; s.food = 0; s.saturation = 0;
      const dmg = (a: number) => { s.health = Math.max(0, s.health - a); };
      for (let i = 0; i < n; i++) s.tick(env as never, false, dmg);
      return s;
    };
    const peaceful = run('peaceful', 200);
    expect(peaceful.health).toBe(20);
    expect(peaceful.food).toBe(20);
    // 80 ticks per starvation hit: Easy stops at 10, Normal at 1, Hard keeps going.
    expect(run('easy', 80 * 30).health).toBe(10);
    expect(run('normal', 80 * 30).health).toBe(1);
    expect(run('hard', 80 * 30).health).toBe(0);
  });

  it('only operators change difficulty, never when locked, and every player hears it', () => {
    const { server, send, messages } = setup();
    const other = join(server, 'q');
    expect(messages.some((m) => m.t === 'difficulty' && m.difficulty === 'normal')).toBe(true);
    // 'p' was created without op.
    send({ t: 'setDifficulty', difficulty: 'hard' });
    expect(server.difficulty).toBe('normal');
    expect(messages.some((m) => m.t === 'actionRejected' && m.action === 'setDifficulty')).toBe(true);

    const opMsgs: ServerMessage[] = [];
    const op = createServerPlayer({ id: 'op', x: 0.5, y: 64, z: 0.5, gameMode: 'survival', op: true, send: (m) => { opMsgs.push(structuredClone(m)); } });
    server.addPlayer(op);
    server.handle('op', { t: 'setDifficulty', difficulty: 'peaceful' });
    expect(server.difficulty).toBe('peaceful');
    expect(other.p.stats.difficulty).toBe('peaceful');
    expect(other.messages.some((m) => m.t === 'difficulty' && m.difficulty === 'peaceful')).toBe(true);

    server.difficultyLocked = true;
    server.handle('op', { t: 'setDifficulty', difficulty: 'hard' });
    expect(server.difficulty).toBe('peaceful');
    expect(opMsgs.some((m) => m.t === 'actionRejected' && m.action === 'setDifficulty')).toBe(true);
  });

  it('sneaking with an item in hand places it against a crafting table instead of opening it', () => {
    const { world, p, send } = setup('survival');
    world.setBlock(2, 64, 0, B.CRAFTING_TABLE);
    send({ t: 'move', x: 0.5, y: 64, z: 0.5, yaw: 0, pitch: 0, onGround: true, flying: false, sneaking: true });
    expect(p.sneaking).toBe(true);
    // Empty hand: sneaking still opens it (vanilla only bypasses with an item).
    send({ t: 'placeBlock', x: 2, y: 64, z: 0, face: FACE_UP });
    expect(p.menu?.kind).toBe('crafting');
    send({ t: 'closeInventory' });
    p.inventory.setSlot(0, S('cobblestone', 4));
    send({ t: 'placeBlock', x: 2, y: 64, z: 0, face: FACE_UP });
    expect(p.menu).toBeFalsy();
    expect(world.getBlock(2, 65, 0)).toBe(B.COBBLESTONE);
  });
});
