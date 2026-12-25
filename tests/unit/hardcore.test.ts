import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { FACE_UP } from '../../src/engine/tiles';
import { createPhysicsState, tickPhysics } from '../../src/player/physics';
import type { ClientMessage, GameMode, ServerMessage } from '../../src/game/protocol';
import { flatWorld } from './helpers';

/** A flat hardcore world with one player standing at the origin. */
function setup(opts: { hardcore?: boolean; mode?: GameMode } = {}) {
  const world = flatWorld(2, 64);
  const server = new GameServer(world, { seed: 5, spawn: { x: 8.5, y: 64, z: 8.5 }, hardcore: opts.hardcore ?? true, difficulty: 'easy' });
  server.mobs.spawning = false;
  const messages: ServerMessage[] = [];
  const p: ServerPlayer = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode: opts.mode ?? 'survival', send: (m) => { messages.push(structuredClone(m)); } });
  p.onGround = true;
  p.op = true;
  server.addPlayer(p);
  const send = (m: ClientMessage) => server.handle('p', structuredClone(m));
  return { world, server, p, messages, send };
}
const ticks = (s: GameServer, n: number) => { for (let i = 0; i < n; i++) s.tick(); };
const S = (item: string, count = 1) => ({ item: `blockbound:${item}`, count });

describe('hardcore', () => {
  it('is Hard for good: the difficulty asked for is ignored and cannot be changed', () => {
    const { server, p, send, messages } = setup();
    expect(server.difficulty).toBe('hard');
    expect(server.difficultyLocked).toBe(true);
    expect(p.stats.difficulty).toBe('hard');
    send({ t: 'setDifficulty', difficulty: 'peaceful' });
    expect(server.difficulty).toBe('hard');
    expect(messages.some((m) => m.t === 'difficulty' && m.difficulty === 'hard' && m.locked)).toBe(true);
  });

  it('a death drops everything; "respawning" leaves the player spectating at the spawn', () => {
    const { server, p, send, messages } = setup();
    p.inventory.setSlot(0, S('diamond', 3));
    p.x = 30.5; p.z = 30.5;
    server.gamerules.set('respawn_radius', 0); // (10 blocks about it otherwise)
    server.damage(p, 40, 'generic');
    expect(p.stats.dead).toBe(true);
    expect(p.inventory.slots.every((s) => s === null)).toBe(true);
    expect([...server.entities.items.values()].some((e) => e.stack.item === 'blockbound:diamond')).toBe(true);
    send({ t: 'respawn' });
    expect(p.stats.dead).toBe(false);
    expect(p.gameMode).toBe('spectator');
    expect(p.flying).toBe(true);
    expect(messages.filter((m) => m.t === 'gameMode').pop()).toEqual({ t: 'gameMode', mode: 'spectator' });
    const tp = messages.filter((m) => m.t === 'teleport').pop()!;
    expect(tp.t === 'teleport' && [tp.x, tp.z]).toEqual([8.5, 8.5]);
  });

  it('outside Hardcore a respawn stays in survival', () => {
    const { server, p, send } = setup({ hardcore: false });
    expect(server.difficulty).toBe('easy');
    server.damage(p, 40, 'generic');
    send({ t: 'respawn' });
    expect(p.gameMode).toBe('survival');
  });
});

describe('spectator mode', () => {
  it('cannot break, place, attack, drop, open the inventory or pick anything up', () => {
    const { world, server, p, send, messages } = setup({ mode: 'spectator' });
    p.inventory.setSlot(0, S('dirt', 5));
    send({ t: 'breakBlock', x: 0, y: 63, z: 0 });
    expect(world.getBlock(0, 63, 0)).toBe(B.GRASS_BLOCK);
    send({ t: 'placeBlock', x: 1, y: 63, z: 0, face: FACE_UP });
    expect(world.getBlock(1, 64, 0)).toBe(B.AIR);
    send({ t: 'drop', all: true });
    expect(p.inventory.slots[0]?.count).toBe(5);
    send({ t: 'openInventory' });
    expect(p.menu).toBeNull();
    const pig = server.spawnMob('pig', 0.5, 64, -1.5, 0);
    pig.noAi = true;
    send({ t: 'attack', id: pig.id });
    expect(pig.health).toBe(10);
    expect(messages.filter((m) => m.t === 'actionRejected').length).toBeGreaterThanOrEqual(5);
    // Items on the ground stay there.
    server.entities.spawnItem(0.5, 64.2, 0.5, S('stick'));
    ticks(server, 20);
    expect([...server.entities.items.values()].some((e) => e.stack.item === 'blockbound:stick')).toBe(true);
  });

  it('takes no damage, never gets hungry or burns, and moves freely without fall damage', () => {
    const { server, p, send } = setup({ mode: 'spectator' });
    expect(server.damage(p, 10, 'generic')).toBe(0);
    p.stats.ignite(200);
    p.stats.addExhaustion(40);
    const food = p.stats.food;
    ticks(server, 40);
    expect(p.stats.fire).toBe(0);
    expect(p.stats.food).toBe(food);
    expect(p.stats.health).toBe(20);
    // A long drop through the floor: no fall damage, no suffocation.
    send({ t: 'move', x: 0.5, y: 90, z: 0.5, yaw: 0, pitch: 0, onGround: false, flying: true, tp: 0 });
    send({ t: 'move', x: 0.5, y: 40, z: 0.5, yaw: 0, pitch: 0, onGround: false, flying: true, tp: 0 });
    ticks(server, 40);
    expect(p.y).toBe(40);
    expect(p.stats.health).toBe(20);
  });

  it('is ignored by monsters and arrows', () => {
    const { server, p } = setup({ mode: 'spectator' });
    server.setDayTime(18000);
    const z = server.spawnMob('zombie', 0.5, 64, -4.5, 0);
    z.persistent = true;
    ticks(server, 100);
    expect(z.target).toBeNull();
    expect(p.stats.health).toBe(20);
    // An arrow flies straight through.
    const a = server.entities.spawnArrow(0.5, 65, -2);
    a.vz = 1;
    ticks(server, 10);
    expect(a.z).toBeGreaterThan(1);
    expect(p.stats.health).toBe(20);
  });

  it('does not have to sleep for the night to pass', () => {
    const { server } = setup({ mode: 'spectator' });
    const msgs: ServerMessage[] = [];
    const q = createServerPlayer({ id: 'q', x: 4.5, y: 64, z: 5.5, gameMode: 'survival', send: (m) => { msgs.push(m); } });
    q.onGround = true;
    server.addPlayer(q);
    server.setDayTime(18000);
    q.inventory.setSlot(0, S('white_bed'));
    q.yaw = 0;
    server.handle('q', { t: 'placeBlock', x: 4, y: 63, z: 4, face: FACE_UP });
    server.handle('q', { t: 'placeBlock', x: 4, y: 64, z: 3, face: FACE_UP });
    expect(q.sleeping).not.toBeNull();
    ticks(server, 110);
    expect(q.sleeping).toBeNull();
    expect(server.sim.time.day % 24000).toBeLessThan(200);
  });

  it('a survival player chased by a zombie is dropped as a target on becoming a spectator', () => {
    const { server, p } = setup({ hardcore: false });
    server.setDayTime(18000);
    const z = server.spawnMob('zombie', 0.5, 64, -4.5, 0);
    for (let i = 0; i < 100 && z.target !== 'p'; i++) server.tick();
    expect(z.target).toBe('p');
    server.setGameMode(p, 'spectator');
    expect(z.target).toBeNull();
    ticks(server, 60);
    expect(z.target).toBeNull();
  });

  it('flies through solid blocks on the client (no collision, never lands)', () => {
    const world = flatWorld(1, 64);
    const s = createPhysicsState(0.5, 66, 0.5);
    s.noClip = true;
    for (let i = 0; i < 40; i++) tickPhysics(s, { forward: 0, strafe: 0, jump: false, descend: true, sprint: false, yaw: 0 }, world);
    expect(s.y).toBeLessThan(60);
    expect(s.flying).toBe(true);
    expect(s.onGround).toBe(false);
    for (let i = 0; i < 40; i++) tickPhysics(s, { forward: 1, strafe: 0, jump: false, descend: false, sprint: true, yaw: 0 }, world);
    expect(s.z).toBeLessThan(-3);
  });
});
