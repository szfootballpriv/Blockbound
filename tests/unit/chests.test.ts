import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import { PlayerStats } from '../../src/server/PlayerStats';
import { findCraftingRecipe, findSmeltingRecipe } from '../../src/inventory/recipes';
import * as B from '../../src/world/blocks';
import { FACE_EAST, FACE_UP } from '../../src/engine/tiles';
import { MENU_SLOT_BASE, type ClientMessage, type ServerMessage } from '../../src/game/protocol';
import type { ItemStack } from '../../src/inventory/Inventory';
import { flatWorld } from './helpers';

const S = (item: string, count = 1): ItemStack => ({ item: `blockbound:${item}`, count });

function setup() {
  const world = flatWorld(2, 64);
  const server = new GameServer(world, { seed: 7 });
  const join = (id: string) => {
    const messages: ServerMessage[] = [];
    const p: ServerPlayer = createServerPlayer({ id, x: 0.5, y: 64, z: 0.5, gameMode: 'survival', send: (m) => { messages.push(structuredClone(m)); } });
    p.onGround = true;
    server.addPlayer(p);
    return { p, messages, send: (m: ClientMessage) => server.handle(id, structuredClone(m)) };
  };
  return { world, server, join, ...join('p') };
}
const state = (w: ReturnType<typeof setup>['world'], x: number, z: number) => { const { facing, type } = B.CHEST_STATE[w.getBlock(x, 64, z)]!; return { facing, type }; };

describe('chests', () => {
  it('face the player, and join a single chest beside them into a double one', () => {
    const { world, p, send } = setup();
    p.inventory.setSlot(0, S('chest', 8));
    p.yaw = 0; // looking north
    send({ t: 'placeBlock', x: 0, y: 63, z: -2, face: FACE_UP });
    expect(state(world, 0, -2)).toEqual({ facing: 'south', type: 'single' });
    // To its east: facing south, clockwise is west, so the new one is the left half.
    send({ t: 'placeBlock', x: 1, y: 63, z: -2, face: FACE_UP });
    expect(state(world, 1, -2)).toEqual({ facing: 'south', type: 'left' });
    expect(state(world, 0, -2)).toEqual({ facing: 'south', type: 'right' });
    // A third one stays single.
    send({ t: 'placeBlock', x: 2, y: 63, z: -2, face: FACE_UP });
    expect(state(world, 2, -2)).toEqual({ facing: 'south', type: 'single' });
    // Sneaking keeps a chest single; clicking the side of another joins that one.
    p.sneaking = true;
    send({ t: 'placeBlock', x: 3, y: 63, z: -2, face: FACE_UP });
    expect(state(world, 3, -2)?.type).toBe('single');
    send({ t: 'placeBlock', x: 3, y: 64, z: -2, face: FACE_EAST });
    expect(state(world, 4, -2)?.type).toBe('left');
    expect(state(world, 3, -2)?.type).toBe('right');
  });

  it('a double chest holds 54 stacks; breaking a half spills only that half', () => {
    const { world, server, p, send, messages, join } = setup();
    world.setBlock(0, 64, -2, B.chestBlock('south', 'right'));
    world.setBlock(1, 64, -2, B.chestBlock('south', 'left'));
    send({ t: 'placeBlock', x: 1, y: 64, z: -2, face: FACE_UP });
    expect(p.menu?.kind).toBe('chest');
    expect(p.menu!.slots.length).toBe(54);
    p.inventory.setSlot(0, S('dirt', 20));
    p.inventory.setSlot(1, S('stone', 5));
    send({ t: 'inventoryClick', slot: 0, button: 0, shift: true });
    expect(server.blockEntities.chestAt(0, 64, -2)!.items[0]).toEqual(S('dirt', 20)); // the right half's rows come first
    send({ t: 'inventoryClick', slot: 1, button: 0, shift: false });
    send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 53, button: 0, shift: false });
    expect(server.blockEntities.chestAt(1, 64, -2)!.items[26]).toEqual(S('stone', 5));
    // A second player looking in sees what the first takes.
    const other = join('q');
    other.send({ t: 'placeBlock', x: 0, y: 64, z: -2, face: FACE_UP });
    server.tick();
    messages.length = 0; other.messages.length = 0;
    send({ t: 'inventoryClick', slot: MENU_SLOT_BASE, button: 0, shift: true });
    server.tick();
    expect(p.inventory.slots.some((s) => s?.item === 'blockbound:dirt' && s.count === 20)).toBe(true);
    const seen = other.messages.filter((m) => m.t === 'menu').at(-1);
    expect(seen && seen.t === 'menu' && seen.menu?.slots[0]).toBe(null);
    world.setBlock(1, 64, -2, B.AIR);
    expect(state(world, 0, -2)?.type).toBe('single');
    expect([...server.entities.items.values()].map((e) => e.stack)).toEqual([S('stone', 5)]);
    server.tick();
    expect(p.menu).toBe(null);
  });

  it('stay shut under a block or a sitting cat, and keep their items over a save', () => {
    const { world, server, p, send } = setup();
    world.setBlock(0, 64, -2, B.CHEST_STATE.findIndex((s) => s?.type === 'single' && s.facing === 'south'));
    const open = () => { send({ t: 'closeInventory' }); send({ t: 'placeBlock', x: 0, y: 64, z: -2, face: FACE_UP }); return p.menu?.kind === 'chest'; };
    expect(open()).toBe(true);
    world.setBlock(0, 65, -2, B.STONE);
    expect(open()).toBe(false);
    world.setBlock(0, 65, -2, B.AIR);
    const cat = server.mobs.spawn('cat', 0.5, 64.875, -1.5);
    cat.sitting = true;
    expect(open()).toBe(false);
    server.mobs.remove(cat);
    expect(open()).toBe(true);
    server.blockEntities.chestAt(0, 64, -2)!.items[5] = S('diamond', 3);
    const chunk = world.getChunk(0, -1)!;
    server.blockEntities.storeInChunk(chunk, true);
    expect(server.blockEntities.chests.size).toBe(0);
    chunk.blockEntities = JSON.parse(JSON.stringify(chunk.blockEntities));
    server.blockEntities.chunkLoaded(chunk);
    expect(server.blockEntities.chestAt(0, 64, -2)!.items[5]).toEqual(S('diamond', 3));
  });
});

describe('items for riding', () => {
  const craft = (rows: (string | null)[]) => findCraftingRecipe(rows.map((r) => (r ? S(r) : null)), 3)?.result;
  it('recipes', () => {
    const _ = null;
    expect(craft([_, 'leather', _, 'leather', 'iron_ingot', 'leather', _, _, _])).toEqual(S('saddle'));
    expect(craft(['string', 'string', _, 'string', 'string', _, _, _, 'string'])).toEqual(S('lead', 2));
    expect(craft(['paper', 'copper_nugget', _, _, _, _, _, _, _])).toEqual(S('name_tag'));
    expect(craft(['oak_planks', 'oak_planks', 'birch_planks', 'oak_planks', _, 'oak_planks', 'oak_planks', 'oak_planks', 'oak_planks'])).toEqual(S('chest'));
    expect(craft(['sugar_cane', 'sugar_cane', 'sugar_cane', _, _, _, _, _, _])).toEqual(S('paper', 3));
    expect(craft(new Array(9).fill('iron_nugget'))).toEqual(S('iron_ingot'));
    expect(craft(['leather', _, 'leather', 'leather', 'leather', 'leather', 'leather', _, 'leather'])).toEqual(S('leather_horse_armor'));
    expect(findSmeltingRecipe('blockbound:iron_horse_armor')?.result).toBe('blockbound:iron_nugget');
  });

  it('a golden apple gives four absorption points that soak up damage, and heals', () => {
    const s = new PlayerStats();
    s.health = 10;
    s.addEffect('regeneration', 100, 1);
    s.addEffect('absorption', 2400, 0);
    expect(s.snapshot().absorption).toBe(4);
    expect(s.hurt(6, 'fall', false)).toBe(6);
    expect([s.health, s.absorption]).toEqual([8, 0]);
    const env = { eyesInWater: false, inWater: false, inLava: false, inRain: false, inWall: false, touchingCactus: false, belowWorld: false };
    s.food = 10; // no natural healing
    for (let i = 0; i < 100; i++) s.tick(env, false, () => undefined);
    expect(s.health).toBe(12); // every 25 ticks for 5 seconds
    expect(s.effects.has('absorption')).toBe(false); // gone with its last heart
  });

  it('hay takes four fifths of a fall', () => {
    const { world, p, send } = setup();
    for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) world.setBlock(x, 63, z, B.HAY_BLOCK);
    const move = (y: number, onGround: boolean) => send({ t: 'move', x: 0.5, y, z: 0.5, yaw: 0, pitch: 0, onGround, flying: false, tp: p.teleportId });
    for (let y = 76; y > 64; y -= 2) move(y, false);
    p.stats.fallDistance = 13;
    move(64, true);
    expect(p.stats.health).toBe(20 - 2);
  });
});
