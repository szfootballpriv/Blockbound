import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { CLOSE_FLOOD } from '../../src/net/wire';
import type { ClientMessage } from '../../src/game/protocol';
import type { Room } from '../../server/room';
import { testApp } from './app';
import { NetPlayer, until, wait } from './player';

/** What a tampered-with page could try. The honest player beside it must notice nothing. */
let app: Awaited<ReturnType<typeof testApp>>, cheat: NetPlayer, honest: NetPlayer, room: Room, X = 0, Z = 0;
const Y = 150;
const raw = (n: NetPlayer, data: unknown) => (n.conn as unknown as { ws: WebSocket }).ws.send(typeof data === 'string' ? data : JSON.stringify(data));
const body = () => app.body(cheat);
const says = (m: Partial<Extract<ClientMessage, { t: 'move' }>>) => cheat.now({ t: 'move', x: cheat.p.x, y: cheat.p.y, z: cheat.p.z, yaw: 0, pitch: 0, onGround: true, flying: false, tp: cheat.tp, ...m });
const home = async () => {
  cheat.stop();
  const tp = cheat.tp;
  room.server.teleport(body(), X - 1.5, Y, Z + 0.5);
  await until(() => cheat.tp !== tp && cheat.p.x === X - 1.5 && cheat.p.z === Z + 0.5); // (it may be standing there already)
  says({});
  await wait(120);
};

beforeAll(async () => {
  app = await testApp();
  [cheat, honest] = await Promise.all(['Cheat_1', 'Honest_1'].map((n) => NetPlayer.signUp(app.url, n)));
  const s = await honest.ask('createServer', { name: 'Fair play', visibility: 'public', rules: { mode: 'survival', difficulty: 'easy' } });
  await honest.join(s.id, { view: 3 }); await cheat.join(s.id, { view: 3 });
  room = app.room(s.id);
  room.server.mobs.spawning = false;
  X = Math.floor(honest.p.x); Z = Math.floor(honest.p.z);
  for (let z = -7; z <= 7; z++) for (let x = -7; x <= 7; x++) room.world.setBlock(X + x, Y - 1, Z + z, B.STONE);
  room.server.teleport(app.body(honest), X + 3.5, Y, Z + 0.5);
  await until(() => honest.p.y === Y && honest.p.onGround);
}, 30_000);
afterAll(() => app.stop());

describe('movement', () => {
  it('no jumping about, no speeding, no flying, no walking through walls; and set right where they stood', async () => {
    await home();
    for (const [why, m] of [['far away', { x: X + 200 }], ['up', { y: Y + 30 }], ['a step too far', { x: X - 0.4 }]] as const) {
      const n = room.guard.total;
      says(m);
      await until(() => room.guard.total > n, 1000, why);
      expect(Math.abs(body().x - (X - 1.5)) + Math.abs(body().y - Y), why).toBeLessThan(0.01);
      await home();
    }
    // Hanging in the air.
    for (let i = 1; i < 12; i++) { says({ y: Y + i * 0.3, onGround: false, flying: true }); await wait(20); }
    expect(body().y).toBeLessThan(Y + 1.5);
    expect(body().flying).toBe(false);
    // Through a wall.
    await home();
    for (const dy of [0, 1]) for (let z = -1; z <= 2; z++) room.world.setBlock(X, Y + dy, Z + z, B.STONE);
    await wait(2100); // (a wall just built may not have been heard of yet)
    for (let i = 1; i <= 14; i++) { says({ x: X - 1.5 + i * 0.2 }); await wait(30); }
    expect(body().x).toBeLessThan(X);
    // More moves than there are ticks.
    await home();
    const from = body().z;
    for (let i = 1; i <= 200; i++) says({ z: Z + 0.5 - i * 0.02 }); // 200 ticks' worth at once
    await wait(200);
    expect(from - body().z).toBeLessThan(1.3);
  }, 20_000);

  it('a fall cannot be talked away', async () => {
    await home();
    room.server.teleport(body(), X - 1.5, Y + 12, Z + 0.5);
    await until(() => cheat.p.y === Y + 12);
    const hp = body().stats.health;
    for (let i = 0; i < 40; i++) { says({ y: Y + 12, onGround: true }); await wait(10); } // "I stand on air"
    await wait(100);
    expect(body().y).toBeLessThan(Y + 12.1);
    let vy = 0, y = Y + 12;
    while (y > Y) { vy = (vy - 0.08) * 0.98; y = Math.max(Y, y + vy); says({ y, onGround: true }); await wait(45); }
    await wait(200);
    expect(body().stats.health).toBeLessThan(hp);
  }, 15_000);
});

describe('blocks, items and fights', () => {
  it('nothing out of reach, nothing through walls, nothing at once', async () => {
    await home();
    room.world.setBlock(X - 6, Y, Z - 6, B.DIRT); // too far
    room.world.setBlock(X - 2, Y, Z + 3, B.DIRT); // behind a wall
    for (const dy of [0, 1, 2]) for (let x = -5; x <= 1; x++) room.world.setBlock(X + x, Y + dy, Z + 2, B.STONE);
    for (const dy of [0, 1, 2]) { room.world.setBlock(X - 1, Y + dy, Z + 3, B.STONE); room.world.setBlock(X - 3, Y + dy, Z + 3, B.STONE); }
    room.world.setBlock(X - 2, Y + 1, Z + 3, B.STONE);
    for (const [x, z] of [[X - 6, Z - 6], [X - 2, Z + 3]]) {
      cheat.now({ t: 'startBreak', x, y: Y, z });
      await wait(900);
      cheat.now({ t: 'breakBlock', x, y: Y, z });
      await wait(100);
      expect(room.world.getBlock(x, Y, z)).toBe(B.DIRT);
    }
    // "I started long ago."
    room.world.setBlock(X - 3, Y, Z, B.DIRT);
    cheat.now({ t: 'startBreak', x: X - 3, y: Y, z: Z });
    cheat.now({ t: 'breakBlock', x: X - 3, y: Y, z: Z });
    await wait(50);
    expect(room.world.getBlock(X - 3, Y, Z)).toBe(B.DIRT);
    // "Look how much time went by": a second's worth of moves in one moment.
    await until(() => room.world.getBlock(X - 3, Y, Z) === B.AIR, 3000);
    room.world.setBlock(X - 3, Y, Z, B.DIRT);
    const p = body();
    cheat.now({ t: 'startBreak', x: X - 3, y: Y, z: Z });
    for (let i = 0; i < 20; i++) cheat.now({ t: 'move', x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, onGround: true, flying: false, tp: p.teleportId });
    cheat.now({ t: 'breakBlock', x: X - 3, y: Y, z: Z });
    await wait(50);
    expect(room.world.getBlock(X - 3, Y, Z)).toBe(B.DIRT);
  }, 10_000);

  it('no items out of nothing', async () => {
    cheat.now({ t: 'creativeSetSlot', slot: 0, stack: { item: 'blockbound:diamond_sword', count: 1 } });
    cheat.now({ t: 'creativeSetCursor', stack: { item: 'blockbound:diamond', count: 64 } });
    cheat.now({ t: 'placeBlock', x: X - 2, y: Y - 1, z: Z, face: 2 }); // with an empty hand
    await wait(150);
    expect(body().inventory.slots.every((s) => !s)).toBe(true);
    expect(body().inventory.cursor).toBeFalsy();
    expect(room.world.getBlock(X - 2, Y, Z)).toBe(B.AIR);
    // Operators' things.
    cheat.now({ t: 'setDifficulty', difficulty: 'hard' });
    await wait(80);
    expect(room.server.difficulty).toBe('easy');
  });

  it('dropping what one has, again and again, makes no more of it', async () => {
    body().inventory.slots[0] = { item: 'blockbound:diamond', count: 3 };
    cheat.now({ t: 'selectSlot', slot: 0 });
    for (let i = 0; i < 20; i++) { cheat.do({ t: 'drop', all: true }); cheat.do({ t: 'inventoryClick', slot: 0, button: 0, shift: false }); cheat.do({ t: 'inventoryClick', slot: 0, button: 0, shift: true }); }
    cheat.link!.flush();
    await wait(150);
    const lying = [...room.server.entities.items.values()].reduce((n, e) => n + (e.stack.item === 'blockbound:diamond' ? e.stack.count : 0), 0);
    expect(lying + body().inventory.slots.reduce((n, s) => n + (s?.item === 'blockbound:diamond' ? s.count : 0), 0) + (body().inventory.cursor?.count ?? 0)).toBe(3);
  });

  it('no blows from afar, through walls, or at a machine gun\'s pace', async () => {
    await home();
    const h = app.body(honest);
    h.stats.health = 20;
    const id = h.entityId;
    for (let i = 0; i < 5; i++) cheat.now({ t: 'attack', id }); // 5 blocks away
    await wait(150);
    expect(h.stats.health).toBe(20);
    room.server.teleport(h, X + 1.5, Y, Z + 0.5); // near, with the wall between
    await until(() => honest.p.x === X + 1.5);
    await wait(700);
    for (let i = 0; i < 5; i++) cheat.now({ t: 'attack', id });
    await wait(150);
    expect(h.stats.health).toBe(20);
    for (const dy of [0, 1]) for (let z = -1; z <= 2; z++) room.world.setBlock(X, Y + dy, Z + z, B.AIR);
    await wait(700);
    for (let i = 0; i < 60; i++) cheat.now({ t: 'attack', id });
    await wait(150);
    expect(h.stats.health).toBeGreaterThanOrEqual(19); // one blow of a fist, not sixty
    expect(h.stats.health).toBeLessThan(20);
  }, 10_000);
});

describe('nonsense', () => {
  it('is dropped, whatever it is, and harms nobody', async () => {
    await home();
    const x = honest.others.size, junk: unknown[] = [
      '', '{', '[]', 'null', '42', '"x"', '{"m":1}', '{"m":[1,null,"a",[],{}]}', { m: [{ t: '__proto__' }, { t: 'constructor' }, { t: 'move' }] },
      '{"m":[{"t":"move","x":1e999,"y":0,"z":0,"yaw":0,"pitch":0,"onGround":true,"flying":false}]}', { m: [{ t: 'move', x: null, y: 'a', z: {}, yaw: 0, pitch: 0, onGround: 1, flying: 0 }] },
      { m: [{ t: 'inventoryClick', slot: 1.5, button: 0, shift: false }, { t: 'inventoryClick', slot: -5, button: 0, shift: false }, { t: 'inventoryClick', slot: 1999, button: 0, shift: false }] },
      { m: [{ t: 'attack', id: -1 }, { t: 'attack', id: 1e15 }, { t: 'interact', id: 12345 }, { t: 'breakBlock', x: 1e7, y: 0, z: 1e7 }, { t: 'placeBlock', x: 0, y: 0, z: 0, face: 9 }] },
      { r: 'x', op: 'ping' }, { r: 1, op: 5 }, { r: 5000, op: 'servers', d: { query: { a: 1 }, sort: [], page: -1e9 } }, { r: 5001, op: 'join', d: { id: ['x'] } }, { r: 5002, op: 'createServer', d: { name: { x: 1 }, rules: 'none' } },
    ];
    for (const j of junk) raw(cheat, j);
    await wait(300);
    expect(cheat.conn.up).toBe(true);
    expect(honest.conn.up).toBe(true);
    expect(honest.others.size).toBe(x);
    expect(Number.isFinite(body().x)).toBe(true);
    const hub = app.hub.rooms.size;
    expect(hub).toBe(1);
  });

  it('too much of it ends the connection of whoever sends it, and only theirs', async () => {
    for (let i = 0; i < 100; i++) raw(cheat, 'rubbish');
    await until(() => cheat.closed, 3000);
    expect(cheat.closed!.code).toBe(CLOSE_FLOOD);
    await until(() => honest.others.size === 0);
    expect(honest.conn.up).toBe(true);
    const again = await cheat.again(app.url);
    for (let i = 0; i < 3000; i++) raw(again, { m: [] });
    await until(() => again.closed, 3000);
    const third = await cheat.again(app.url);
    raw(third, 'x'.repeat(70_000)); // larger than any message may be
    await until(() => third.closed, 3000);
    expect((await honest.ask('server', { id: honest.info.server.id })).online).toBe(1);
  }, 10_000);
});
