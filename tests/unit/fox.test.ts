import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { MOB_SLEEPING, foxVariantFor } from '../../src/mobs/defs';
import { babyInGroup, spawnsOn } from '../../src/server/mobs/spawner';
import { foxMouth } from '../../src/server/mobs/finalize';
import { buildModel } from '../../src/engine/mobs/model';
import { foxModel } from '../../src/engine/mobs/fox';
import type { ServerMessage } from '../../src/game/protocol';
import { flatWorld } from './helpers';

function setup(o: { x?: number; night?: boolean; gameMode?: 'survival' | 'creative' } = {}) {
  const world = flatWorld(3, 64);
  const server = new GameServer(world, { seed: 11, spawn: { x: 40, y: 64, z: 40 } });
  server.mobs.spawning = false;
  server.setDayTime(o.night ? 18000 : 6000);
  const sent: ServerMessage[] = [];
  const p = createServerPlayer({ id: 'p', x: o.x ?? 44, y: 64, z: 0.5, gameMode: o.gameMode ?? 'survival', send: (m) => sent.push(m) });
  p.onGround = true;
  server.addPlayer(p);
  return { world, server, p, sent };
}
const ticks = (s: GameServer, n: number, each?: () => void) => { for (let i = 0; i < n; i++) { s.tick(); each?.(); } };
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const roof = (world: ReturnType<typeof flatWorld>, r = 6) => { for (let x = -r; x <= r; x++) for (let z = -r; z <= r; z++) world.setBlock(x, 67, z, B.STONE); };
const itemsOf = (s: GameServer) => [...s.entities.items.values()].filter((e) => !e.removed).map((e) => e.stack);

describe('hunting', () => {
  it('stalks a chicken, crouches, pounces high and lands on it', () => {
    const { server } = setup({ night: true });
    const m = server.mobs.spawn('fox', 0.5, 64, 0.5);
    const c = server.mobs.spawn('chicken', 14.5, 64, 0.5);
    c.noAi = true;
    let crouched = 0, peak = 0, pounced = false, hurt = false;
    ticks(server, 600, () => {
      if (m.crouching) crouched++;
      if (m.pouncing) { pounced = true; peak = Math.max(peak, m.y - 64); }
      if (c.health < 4 || c.dead) hurt = true;
    });
    expect(crouched).toBeGreaterThanOrEqual(15);
    expect(pounced).toBe(true);
    expect(peak).toBeGreaterThan(2);
    expect(hurt).toBe(true);
    expect(c.dead).toBe(true);
    expect(m.health).toBe(m.maxHealth); // the drop does not hurt it
  });

  it('sticks head first in the snow after a miss, then gets up', () => {
    const { world, server } = setup({ night: true });
    for (let x = -10; x <= 24; x++) for (let z = -10; z <= 10; z++) world.setBlock(x, 64, z, B.SNOW);
    const m = server.mobs.spawn('fox', 0.5, 65, 0.5);
    const c = server.mobs.spawn('rabbit', 14.5, 65, 0.5);
    c.noAi = true;
    let stuck = 0, gotUp = false;
    ticks(server, 700, () => {
      // Snatch the prey away as the fox leaves the ground.
      if (m.pouncing && !m.onGround && dist(m, c) < 8) { c.x = m.x + 14; c.z = 6.5; }
      if (m.faceplanted) stuck++;
      else if (stuck > 30) gotUp = true; // it may well miss again before the time is up
    });
    expect(stuck).toBeGreaterThan(30);
    expect(gotUp).toBe(true);
  });
});

describe('days', () => {
  it('sleeps by day under a roof and wakes at night', () => {
    const { world, server } = setup();
    roof(world);
    ticks(server, 5);
    const m = server.mobs.spawn('fox', 0.5, 64, 0.5);
    let slept = 0;
    ticks(server, 900, () => { if (m.sleeping) slept++; });
    expect(slept).toBeGreaterThan(200);
    server.setDayTime(18000);
    ticks(server, 20);
    expect(m.sleeping).toBe(false);
  });

  it('wakes when a stranger walks up, but not for a sneaking one or one it trusts', () => {
    for (const [how, wakes] of [['walk', true], ['sneak', false], ['trusted', false]] as const) {
      const { world, server, p } = setup();
      roof(world);
      const m = server.mobs.spawn('fox', 0.5, 64, 0.5);
      if (how === 'trusted') m.trusted = ['p'];
      for (let i = 0; i < 2000 && !m.sleeping; i++) server.tick();
      expect(m.sleeping).toBe(true);
      expect(m.flags & MOB_SLEEPING).toBeTruthy();
      p.x = m.x + 5; p.z = m.z;
      p.sneaking = how === 'sneak';
      ticks(server, 10);
      expect(m.sleeping).toBe(!wakes);
    }
  });

  it('goes to look for shelter when the sun is up', () => {
    const { world, server } = setup();
    for (let x = 3; x <= 9; x++) for (let z = -3; z <= 3; z++) world.setBlock(x, 67, z, B.STONE);
    const m = server.mobs.spawn('fox', 0.5, 64, 0.5);
    let covered = false;
    ticks(server, 1500, () => { if (m.x > 3 && m.x < 10 && Math.abs(m.z - 0.5) < 3.5) covered = true; });
    expect(covered).toBe(true);
  });
});

describe('its mouth', () => {
  it('picks one thing up, swaps it for food, and eats that after half a minute without losing or copying anything', () => {
    const { server, sent } = setup({ night: true });
    const m = server.mobs.spawn('fox', 0.5, 64, 0.5);
    server.entities.spawnItem(2.5, 64, 0.5, { item: 'blockbound:feather', count: 3 }, [0, 0, 0]);
    for (let i = 0; i < 600 && !m.held; i++) server.tick();
    expect(m.held).toBe('blockbound:feather');
    const feathers = () => itemsOf(server).filter((s) => s.item === 'blockbound:feather').reduce((a, s) => a + s.count, 0) + (m.held === 'blockbound:feather' ? 1 : 0);
    expect(feathers()).toBe(3);
    server.entities.spawnItem(m.x, m.y, m.z, { item: 'blockbound:beef', count: 1 }, [0, 0, 0]);
    for (let i = 0; i < 200 && m.held !== 'blockbound:beef'; i++) server.tick();
    expect(m.held).toBe('blockbound:beef');
    expect(feathers()).toBe(3);
    // Take the feathers away, so its mouth stays empty after the meal.
    for (const e of server.entities.items.values()) if (e.stack.item === 'blockbound:feather') server.entities.remove(e);
    ticks(server, 550);
    expect(m.held).toBe('blockbound:beef');
    ticks(server, 100);
    expect(m.held).toBeNull();
    expect(sent.some((x) => x.t === 'mobEvent' && x.id === m.id && x.event === 'eatItem')).toBe(true);
  });

  it('always drops what it carries', () => {
    const { server } = setup();
    const m = server.mobs.spawn('fox', 0.5, 64, 0.5);
    m.setEquip('mainhand', { item: 'blockbound:emerald', count: 1 });
    m.dropChances.mainhand = 2;
    server.mobs.hurt(m, 100, { cause: 'fall' });
    ticks(server, 30);
    expect(itemsOf(server).filter((s) => s.item === 'blockbound:emerald')).toHaveLength(1);
  });

  it('is born with something one time in five', () => {
    const { server } = setup();
    let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    let n = 0;
    for (let i = 0; i < 1000; i++) { const m = server.mobs.spawn('fox', 0.5, 64, 0.5); foxMouth(m, r); if (m.held) n++; server.mobs.remove(m); }
    expect(n).toBeGreaterThan(150);
    expect(n).toBeLessThan(250);
  });

  it('strips ripe berries off a bush, one in the mouth and the rest on the ground, unhurt', () => {
    const { world, server } = setup({ night: true });
    world.setBlock(4, 64, 0, B.SWEET_BERRY_BUSH[3]);
    const m = server.mobs.spawn('fox', 0.5, 64, 0.5);
    for (let i = 0; i < 2500 && B.BERRY_AGE[world.getBlock(4, 64, 0)] === 3; i++) server.tick();
    expect(B.BERRY_AGE[world.getBlock(4, 64, 0)]).toBe(1);
    expect(m.held).toBe('blockbound:sweet_berries');
    const left = itemsOf(server).filter((s) => s.item === 'blockbound:sweet_berries').reduce((a, s) => a + s.count, 0);
    expect(left).toBeGreaterThanOrEqual(1);
    expect(left).toBeLessThanOrEqual(2);
    expect(m.health).toBe(m.maxHealth);
  });
});

describe('trust', () => {
  it('flees strangers, but not sneaking, creative or trusted players', () => {
    for (const [how, flees] of [['walk', true], ['sneak', false], ['trusted', false], ['creative', false]] as const) {
      const { server, p } = setup({ x: 6.5, night: true, gameMode: how === 'creative' ? 'creative' : 'survival' });
      p.sneaking = how === 'sneak';
      const m = server.mobs.spawn('fox', 0.5, 64, 0.5);
      if (how === 'trusted') m.trusted = ['p'];
      ticks(server, 80);
      if (flees) expect(dist(m, p)).toBeGreaterThan(12);
      else expect(dist(m, p)).toBeLessThan(12);
    }
  });

  it('breeds on sweet berries, and the cub trusts the one who fed its parents', () => {
    const { server } = setup({ night: true });
    const a = server.mobs.spawn('fox', 0.5, 64, 0.5), b = server.mobs.spawn('fox', 2.5, 64, 0.5);
    expect(a.def.food).toEqual(['blockbound:sweet_berries']);
    expect(server.mobs.feed(a, 'p') && server.mobs.feed(b, 'p')).toBe(true);
    for (let i = 0; i < 300 && server.mobs.mobs.size < 3; i++) server.tick();
    const cub = [...server.mobs.mobs.values()].find((m) => m.baby)!;
    expect(cub.trusted).toEqual(['p']);
    expect(a.trusted).toEqual([]);
    const back = server.mobs.load(JSON.parse(JSON.stringify(cub.save())))!;
    expect(back.trusted).toEqual(['p']);
    expect(back.variant).toBe(cub.variant);
    expect(back.canPickUpLoot).toBe(true);
  });

  it('defends a player it trusts', () => {
    const { server, p } = setup({ x: 4.5, night: true });
    const m = server.mobs.spawn('fox', 0.5, 64, 0.5);
    m.trusted = ['p'];
    const z = server.mobs.spawn('zombie', 7.5, 64, 0.5);
    z.noAi = true;
    server.mobs.noteFight(p.id, 'hurtBy', z);
    let defended = false;
    ticks(server, 160, () => { if (m.defending && m.target === `mob:${z.id}`) defended = true; });
    expect(defended).toBe(true);
    expect(z.health).toBeLessThan(20);
  });

  it('is hunted by wild wolves and runs from them', () => {
    const { server } = setup({ night: true });
    const m = server.mobs.spawn('fox', 0.5, 64, 0.5);
    const w = server.mobs.spawn('wolf', 5.5, 64, 0.5);
    let hunted = false, fled = false;
    ticks(server, 200, () => { if (w.target === `mob:${m.id}`) hunted = true; if (m.navigating && m.pathSpeed > 1.3) fled = true; });
    expect(hunted).toBe(true);
    expect(fled).toBe(true);
  });
});

describe('kinds', () => {
  it('snow foxes live in the cold; both spawn on forest and snowy ground; cubs come after the second of a group', () => {
    expect(foxVariantFor('taiga')).toBe('red');
    expect(foxVariantFor('snowy_taiga')).toBe('snow');
    for (const id of [B.GRASS_BLOCK, B.SNOW, B.SNOW_BLOCK]) expect(spawnsOn('fox', id)).toBe(true);
    expect(spawnsOn('fox', B.STONE)).toBe(false);
    expect([0, 1, 2, 3].map((n) => babyInGroup('fox', n, () => 0.5))).toEqual([false, false, true, true]);
    expect([0, 1].map((n) => babyInGroup('cow', n, () => 0.01))).toEqual([false, true]);
  });

  it('shares one texture layout between its coats, awake and asleep', () => {
    const uv = (v: 'red' | 'snow', s: boolean) => [...buildModel(foxModel(v, s)).geometry.getAttribute('uv').array];
    const base = uv('red', false);
    for (const [v, s] of [['red', true], ['snow', false], ['snow', true]] as const) expect(uv(v, s)).toEqual(base);
  });
});
