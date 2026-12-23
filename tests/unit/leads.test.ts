import { shapeAt } from '../../src/world/shapes';
import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { MENU_SLOT_BASE, type ClientMessage, type ServerMessage } from '../../src/game/protocol';
import { cleanName, copyStack, sameItem, sanitize, type ItemStack } from '../../src/inventory/Inventory';
import { craftingResult } from '../../src/inventory/recipes';
import { itemActsOnMob, type MobType } from '../../src/mobs/defs';
import { collectCollisions } from '../../src/player/physics';
import { clipBlocks } from '../../src/server/arrows';
import { flatWorld } from './helpers';

const S = (item: string, count = 1): ItemStack => ({ item: `blockbound:${item}`, count });
const FENCE = B.blockIdByName('blockbound:oak_fence');

function setup(gameMode: 'survival' | 'creative' = 'survival') {
  const world = flatWorld(4, 64);
  const server = new GameServer(world, { seed: 5 });
  server.mobs.spawning = false;
  const messages: ServerMessage[] = [];
  const p: ServerPlayer = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode, send: (m) => { messages.push(structuredClone(m)); } });
  p.onGround = true;
  server.addPlayer(p);
  const send = (m: ClientMessage) => server.handle('p', structuredClone(m));
  const mob = (type: MobType, x: number, z: number) => { const m = server.mobs.spawn(type, x, 64, z, 0); m.onGround = true; m.persistent = true; return m; };
  const hold = (s: ItemStack | null) => { p.inventory.setSlot(p.inventory.selected, s); };
  const held = () => p.inventory.selectedStack();
  const run = (n: number, each?: () => void) => { for (let i = 0; i < n; i++) { each?.(); server.tick(); } };
  const leads = () => [...server.entities.all()].filter((e) => 'stack' in e && (e.stack as ItemStack).item === 'blockbound:lead').length;
  const use = (id: number) => send({ t: 'interact', id });
  const useFence = (x: number, z: number) => send({ t: 'placeBlock', x, y: 64, z, face: 2 });
  return { world, server, p, messages, send, mob, hold, held, run, leads, use, useFence };
}

describe('fences', () => {
  it('join fences and solid faces, stand a block and a half high to bodies, and let arrows over', () => {
    const { world } = setup();
    world.setBlock(5, 64, 5, FENCE); world.setBlock(6, 64, 5, FENCE); world.setBlock(5, 64, 6, B.blockIdByName('blockbound:stone')); world.setBlock(4, 64, 5, B.blockIdByName('blockbound:oak_leaves'));
    const boxes = shapeAt(world, FENCE, 5, 64, 5, false);
    expect(boxes).toHaveLength(2);
    expect(boxes[0].slice(0, 4)).toEqual([6 / 16, 0, 6 / 16, 1]); // east, not to the leaves in the west
    expect(boxes[1][5]).toBe(1); // south
    const at = (y: number) => collectCollisions(world, { minX: 6.4, minY: y, minZ: 5.4, maxX: 6.6, maxY: y + 0.1, maxZ: 5.6 }).length;
    expect(at(65.3)).toBeGreaterThan(0);
    expect(at(65.55)).toBe(0);
    expect(clipBlocks(world, 6.5, 65.2, 3, 0, 0, 5)).toBeNull();
    expect(clipBlocks(world, 6.5, 64.8, 3, 0, 0, 5)).not.toBeNull();
    const P = S('oak_planks'), k = S('stick');
    expect(craftingResult([P, k, P, P, k, P, null, null, null], 3)).toEqual(S('oak_fence', 3));
  });

  it('keep animals in', () => {
    const { world, mob, run } = setup();
    for (let i = 0; i < 6; i++) for (const [x, z] of [[8 + i, 8], [8 + i, 13], [8, 8 + i], [13, 8 + i]]) world.setBlock(x, 64, z, FENCE);
    const all = (['cow', 'sheep', 'pig', 'chicken', 'horse'] as MobType[]).map((t, i) => mob(t, 9.8 + (i % 3) * 1.1, 10 + Math.floor(i / 3) * 1.5));
    run(1500);
    for (const m of all) { expect(m.x).toBeGreaterThan(8); expect(m.x).toBeLessThan(14); expect(m.z).toBeGreaterThan(8); expect(m.z).toBeLessThan(14); }
  });
});

describe('leads', () => {
  it('go on an animal, come off again, and are neither lost nor copied', () => {
    const { mob, hold, held, use, leads, run } = setup();
    const m = mob('cow', 2.5, 0.5);
    hold(S('lead', 2));
    use(m.id);
    expect(m.leash?.holder).toBe('p');
    expect(held()).toMatchObject({ count: 1 });
    use(m.id);
    expect(m.leash).toBeNull();
    expect(leads()).toBe(1);
    expect(held()).toMatchObject({ count: 1 });
    run(1);
    // Monsters will not have one.
    const z = mob('zombie', 1.5, 1.5);
    use(z.id);
    expect(z.leash).toBeNull();
    expect(held()).toMatchObject({ count: 1 });
  });

  it('lead: the animal walks up to its holder, is dragged when far, and breaks free past twelve blocks', () => {
    const { p, mob, hold, use, run, leads } = setup();
    const m = mob('sheep', 2.5, 0.5);
    hold(S('lead'));
    use(m.id);
    p.x = 5.5; p.z = -2;
    run(100);
    expect(Math.hypot(m.x - p.x, m.z - p.z)).toBeLessThan(3.2);
    // At a run it is pulled along and never falls far behind.
    let far = 0;
    run(120, () => { p.z += 0.2; far = Math.max(far, Math.hypot(m.x - p.x, m.z - p.z)); });
    expect(m.leash).not.toBeNull();
    expect(far).toBeLessThan(9);
    p.z += 14;
    run(2);
    expect(m.leash).toBeNull();
    expect(leads()).toBe(1);
  });

  it('tie to a fence, come back to the hand, and fall when the fence goes', () => {
    const { world, p, mob, hold, held, use, useFence, run, leads } = setup();
    world.setBlock(3, 64, 2, FENCE);
    const a = mob('cow', 2.5, 0.5), b = mob('pig', 1.5, 1.5);
    hold(S('lead', 2));
    use(a.id); use(b.id);
    expect(held()).toBeNull();
    useFence(3, 2);
    expect(a.leash?.holder).toBe('knot:3,64,2');
    expect(b.leash?.holder).toBe('knot:3,64,2');
    p.x = -5;
    run(300);
    expect(Math.hypot(a.x - 3.5, a.z - 2.5)).toBeLessThan(6.5);
    p.x = 0.5;
    useFence(3, 2);
    expect(a.leash?.holder).toBe('p');
    useFence(3, 2);
    world.setBlock(3, 64, 2, B.AIR);
    run(2);
    expect(a.leash).toBeNull();
    expect(leads()).toBe(2);
  });

  it('shears cut them, sneaking ties one animal to another, and death drops them', () => {
    const { p, server, mob, hold, use, run, leads } = setup();
    const a = mob('cow', 2.5, 0.5), b = mob('pig', 1.5, 1.5);
    hold(S('lead'));
    use(a.id);
    p.sneaking = true;
    use(b.id);
    expect(a.leash?.holder).toBe(`mob:${b.id}`);
    p.sneaking = false;
    hold(S('shears'));
    use(a.id);
    expect(a.leash).toBeNull();
    expect(leads()).toBe(1);
    hold(S('lead'));
    use(a.id);
    server.mobs.hurt(a, 100, { cause: 'generic' });
    run(1);
    expect(leads()).toBe(2);
    hold(S('lead'));
    use(b.id);
    p.stats.health = 0; p.stats.dead = true;
    run(1);
    expect(b.leash).toBeNull();
  });

  it('are saved, whoever holds them, and wait a little for a player who is away', () => {
    const { world, server, p, mob, run, leads } = setup();
    world.setBlock(3, 64, 2, FENCE);
    const a = mob('cow', 2.5, 0.5), b = mob('pig', 1.5, 1.5), c = mob('sheep', 3.5, 3.5);
    server.mobs.leash(a, 'p'); server.mobs.leash(b, 'knot:3,64,2'); server.mobs.leash(c, `mob:${a.id}`);
    const saved = [a, b, c].map((m) => JSON.parse(JSON.stringify(m.save())));
    for (const m of [a, b, c]) server.mobs.remove(m);
    const [a2, b2, c2] = saved.map((s) => server.mobs.load(s)!);
    run(2);
    expect(a2.leash?.holder).toBe('p');
    expect(b2.leash?.holder).toBe('knot:3,64,2');
    expect(c2.leash?.holder).toBe(`mob:${a2.id}`);
    server.removePlayer('p');
    // (Someone else keeps the place alive.)
    server.addPlayer(createServerPlayer({ id: 'q', x: 1, y: 64, z: 1, gameMode: 'creative', send: () => {} }));
    run(60);
    expect(a2.leash).not.toBeNull();
    run(60);
    expect(a2.leash).toBeNull();
    expect(leads()).toBe(1);
    void p;
  });

  it('llamas fall in behind a led llama', () => {
    const { p, server, mob, run } = setup();
    const line = [mob('llama', 2.5, 0.5), mob('llama', 5.5, 0.5), mob('llama', 8, 0.5)];
    server.mobs.leash(line[0], 'p');
    run(60);
    expect(line.filter((m) => m.caravanHead)).toHaveLength(2);
    run(240, () => { if (p.z < 25) p.z += 0.13; });
    for (const m of line) expect(Math.hypot(m.x - p.x, m.z - p.z)).toBeLessThan(14);
    server.mobs.unleash(line[0], false);
    // (One that is grazing at that moment finishes first: mounts do nothing else meanwhile, as in vanilla.)
    run(60);
    expect(line.some((m) => m.caravanHead || m.caravanTail)).toBe(false);
  });
});

describe('name tags', () => {
  it('take a name, keep apart from others, and give it to a mob for good', () => {
    const { server, mob, hold, held, send, use } = setup();
    hold(S('name_tag', 2));
    const z = mob('zombie', 2.5, 0.5);
    z.persistent = false;
    use(z.id);
    expect(z.customName).toBeNull();
    // Names are given at an anvil, a level for the whole stack (vanilla).
    const anvil = (name: string) => {
      const p = server.players.values().next().value!, inv = p.inventory;
      server.world.setBlock(Math.floor(p.x), Math.floor(p.y) + 1, Math.floor(p.z) + 1, B.ANVILS[0].south);
      p.stats.xp.level = 5;
      send({ t: 'placeBlock', x: Math.floor(p.x), y: Math.floor(p.y) + 1, z: Math.floor(p.z) + 1, face: 2 });
      expect(p.menu?.kind).toBe('anvil');
      send({ t: 'inventoryClick', slot: inv.selected, button: 0, shift: false });
      send({ t: 'inventoryClick', slot: MENU_SLOT_BASE, button: 0, shift: false });
      send({ t: 'anvilName', name });
      send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 2, button: 0, shift: false });
      send({ t: 'inventoryClick', slot: inv.selected, button: 0, shift: false });
      send({ t: 'closeInventory' });
      expect(p.stats.xp.level).toBe(4);
    };
    anvil('  Bob\u0007 the zombie ');
    expect(held()).toEqual({ item: 'blockbound:name_tag', count: 2, name: 'Bob the zombie' });
    expect(sameItem(held()!, S('name_tag'))).toBe(false);
    use(z.id);
    expect(z.customName).toBe('Bob the zombie');
    expect(z.displayName).toBe('Bob the zombie');
    expect(z.persistent).toBe(true);
    expect(held()).toMatchObject({ count: 1 });
    expect(z.extra()?.name).toBe('Bob the zombie');
    const n = server.mobs.load(JSON.parse(JSON.stringify(z.save())))!;
    expect(n.customName).toBe('Bob the zombie');
    anvil('');
    expect(held()).toEqual(S('name_tag'));
  });

  it('names are cleaned, bounded and survive copying and saving', () => {
    expect(cleanName('x'.repeat(80))).toHaveLength(50);
    expect(cleanName(12)).toBe('');
    const s = { ...S('name_tag'), name: 'Rex' };
    expect(copyStack(s)).toEqual(s);
    expect(sanitize(s)).toEqual(s);
// Anvils name anything (Stage 7); only what is no name at all is dropped.
    expect(sanitize({ ...S('stone'), name: 'Rex' })).toEqual({ ...S('stone'), name: 'Rex' });
    expect(sanitize({ ...S('stone'), name: 7 as unknown as string })).toEqual(S('stone'));
  });
});

it('the client knows what a hand does to a mob', () => {
  expect(itemActsOnMob('blockbound:lead', 'cow', { leashable: true })).toBe(true);
  expect(itemActsOnMob('blockbound:lead', 'zombie', {})).toBe(false);
  expect(itemActsOnMob(null, 'cow', { leash: 'mine' })).toBe(true);
  expect(itemActsOnMob(null, 'cow', { leash: 'other' })).toBe(false);
  expect(itemActsOnMob('blockbound:shears', 'cow', { leash: 'other' })).toBe(true);
  expect(itemActsOnMob('blockbound:name_tag', 'zombie', { tagged: true })).toBe(true);
  expect(itemActsOnMob('blockbound:name_tag', 'zombie', {})).toBe(false);
});
