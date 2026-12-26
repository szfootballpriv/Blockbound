import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import { MOBS, MOB_DRAWING, MOB_INVISIBLE, familyOf, type MobType } from '../../src/mobs/defs';
import type { Mob } from '../../src/server/mobs/Mob';
import type { ServerMessage } from '../../src/game/protocol';
import { flatWorld } from './helpers';

const NIGHT = 18000, NOON = 6000;
function setup(o: { time?: number; mode?: 'survival' | 'creative'; difficulty?: 'normal' | 'hard'; x?: number; health?: number } = {}) {
  const world = flatWorld(4, 64);
  const server = new GameServer(world, { seed: 5, spawn: { x: 60, y: 64, z: 60 }, difficulty: o.difficulty ?? 'normal' });
  server.setDayTime(o.time ?? NIGHT);
  server.mobs.spawning = false;
  const got: ServerMessage[] = [];
  const p = createServerPlayer({ id: 'p', x: o.x ?? 12.5, y: 64, z: 0.5, gameMode: o.mode ?? 'survival', send: (m) => { got.push(m); } });
  p.onGround = true;
  server.addPlayer(p);
  const run = (n: number, until?: () => boolean) => { for (let i = 0; i < n; i++) { server.tick(); if (until?.()) return i; } return n; };
  const all = (t: MobType) => [...server.mobs.mobs.values()].filter((m) => m.type === t);
  const heard = (n: string) => got.some((m) => m.t === 'sound' && m.name === n);
  const hold = (item: string | null, count = 1) => { p.inventory.slots[0] = item ? { item: `blockbound:${item}`, count } : null; p.inventory.selected = 0; };
  const natural = (t: MobType, x = 0.5): Mob => server.mobs.spawnFinalized(t, x, 64, 0.5, 0, 'natural');
  return { world, server, p, got, run, all, heard, hold, natural };
}
const drops = (server: GameServer) => [...server.entities.items.values()].map((e) => [e.stack.item.slice(11), e.stack.count] as const);

describe('the zombie horse', () => {
  it('comes with a zombie on its back that holds an iron spear', () => {
    const s = setup();
    const h = s.natural('zombie_horse'), z = s.all('zombie');
    expect(h.maxHealth).toBe(25);
    expect(z).toHaveLength(1);
    expect(z[0].vehicle).toBe(h);
    expect(z[0].held).toBe('blockbound:iron_spear');
    s.server.mobs.spawnFinalized('zombie_horse', 5, 64, 5, 0, 'egg');
    expect(s.all('zombie')).toHaveLength(1);
  });
  it('is ridden at people with the spear lowered, and hurts more than a zombie does', () => {
    const s = setup();
    s.natural('zombie_horse');
    const z = s.all('zombie')[0];
    let lowered = false;
    const before = s.p.stats.health;
    s.run(600, () => { lowered ||= (z.flags & MOB_DRAWING) !== 0; return s.p.stats.health < before; });
    expect(lowered).toBe(true);
    expect(before - s.p.stats.health).toBeGreaterThan(MOBS.zombie.attack);
  });
  it('burns by day, but not in horse armor', () => {
    const s = setup({ time: NOON, mode: 'creative' });
    const bare = s.server.mobs.spawn('zombie_horse', 0.5, 64, 0.5), clad = s.server.mobs.spawn('zombie_horse', 5.5, 64, 5.5);
    clad.owner = 'p';
    clad.steed!.body = { item: 'blockbound:iron_horse_armor', count: 1 };
    s.run(400);
    expect(bare.health).toBeLessThan(25);
    expect(clad.health).toBe(25);
  });
  it('is healed by red mushrooms, has no young, and drops rotten flesh', () => {
    const s = setup();
    const h = s.server.mobs.spawn('zombie_horse', 11.5, 64, 0.5);
    h.noAi = true; h.health = 10;
    s.hold('red_mushroom', 5);
    s.server.handle('p', { t: 'interact', id: h.id });
    expect(h.health).toBeGreaterThan(10);
    expect(h.inLove).toBe(0);
    s.server.mobs.hurt(h, 100, { cause: 'player', player: { id: 'p', x: s.p.x, z: s.p.z } });
    s.run(25);
    const n = drops(s.server).filter(([i]) => i === 'rotten_flesh').reduce((a, [, c]) => a + c, 0);
    expect(n).toBeGreaterThanOrEqual(2);
    expect(n).toBeLessThanOrEqual(3);
  });
  it('goes away again when nobody owns it, and stays with whoever saddled it', () => {
    const s = setup();
    const wild = s.server.mobs.spawn('zombie_horse', 0.5, 64, 0.5), mine = s.server.mobs.spawn('zombie_horse', 3.5, 64, 0.5);
    mine.owner = 'p';
    s.p.x = 400.5; s.p.z = 0.5;
    s.run(3);
    expect(wild.removed).toBe(true);
    expect(mine.removed).toBe(false);
    expect(mine.persistent).toBe(true);
  });
});

describe('the camel husk', () => {
  it('comes with one group of husks in ten: a husk with a spear and a parched behind it', () => {
    const s = setup();
    let found: Mob | undefined;
    for (let i = 0; i < 200 && !found; i++) { s.server.tick(); for (const m of s.all('husk')) if (!m.vehicle) s.server.mobs.remove(m); s.natural('husk'); found = s.all('camel_husk')[0]; }
    expect(found).toBeTruthy();
    const [a, b] = found!.passengers;
    expect([a.type, a.held, b.type, b.held]).toEqual(['husk', 'blockbound:iron_spear', 'parched', 'blockbound:bow']);
    // One before the other, not in one another.
    s.server.tick();
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.8);
  });
  it('carries a player with a saddle, eats rabbit feet, and kneels', () => {
    const s = setup();
    const c = s.server.mobs.spawn('camel_husk', 11.5, 64, 0.5);
    c.noAi = true;
    expect(c.maxHealth).toBe(32);
    expect(familyOf(c.type)).toBe('camel');
    expect(MOBS.camel_husk.mount!.seats).toBe(2);
    c.health = 20;
    s.hold('rabbit_foot');
    s.server.handle('p', { t: 'interact', id: c.id });
    expect(c.health).toBe(22);
    s.hold(null);
    s.server.handle('p', { t: 'interact', id: c.id });
    expect(s.p.riding).toBe(c.id);
  });
});

describe('the illusioner', () => {
  it('vanishes, blinds where it is dangerous, and shoots arrows', () => {
    const s = setup({ mode: 'survival', difficulty: 'hard' });
    const m = s.natural('illusioner');
    expect(m.held).toBe('blockbound:bow');
    let gone = false, shot = false;
    s.run(500, () => { gone ||= (m.flags & MOB_INVISIBLE) !== 0; shot ||= s.got.some((g) => JSON.stringify(g).includes('"arrow')); s.p.stats.health = 20; return gone && shot; });
    expect([gone, shot]).toEqual([true, true]);
    expect(s.heard('entity.illusioner.prepare_mirror')).toBe(true);
    expect(s.heard('entity.illusioner.cast_spell')).toBe(true);
  });
  it('drops nothing', () => {
    const s = setup();
    const m = s.server.mobs.spawn('illusioner', 0.5, 64, 0.5);
    s.server.mobs.hurt(m, 100, { cause: 'player', player: { id: 'p', x: s.p.x, z: s.p.z } });
    s.run(25);
    expect(drops(s.server)).toEqual([]);
  });
});

describe('the giant', () => {
  it('is twelve blocks high and does nothing at all', () => {
    const s = setup({ x: 3.5 });
    const g = s.server.mobs.spawn('giant', 0.5, 64, 0.5);
    expect([g.height, g.maxHealth, g.attackDamage]).toEqual([12, 100, 50]);
    s.run(200);
    expect([g.x, g.z, s.p.stats.health]).toEqual([0.5, 0.5, 20]);
  });
});
