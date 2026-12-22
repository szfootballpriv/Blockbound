import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { RABBIT_VARIANTS, rabbitVariantFor } from '../../src/mobs/defs';
import { spawnsOn } from '../../src/server/mobs/spawner';
import { buildModel } from '../../src/engine/mobs/model';
import { rabbitModel } from '../../src/engine/mobs/rabbit';
import type { ServerMessage } from '../../src/game/protocol';
import { flatWorld } from './helpers';

function setup(x = 40, gameMode: 'survival' | 'creative' = 'survival') {
  const world = flatWorld(3, 64);
  const server = new GameServer(world, { seed: 11, spawn: { x: 40, y: 64, z: 40 } });
  server.mobs.spawning = false;
  const sent: ServerMessage[] = [];
  const p = createServerPlayer({ id: 'p', x, y: 64, z: 0.5, gameMode, send: (m) => sent.push(m) });
  p.onGround = true;
  server.addPlayer(p);
  return { world, server, p, sent };
}
const ticks = (s: GameServer, n: number, each?: () => void) => { for (let i = 0; i < n; i++) { s.tick(); each?.(); } };
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const rand = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();

describe('hopping', () => {
  it('only gains ground in the air, with half a second between easy hops', () => {
    const { world, server, sent } = setup();
    const m = server.mobs.spawn('rabbit', 0.5, 64, 0.5);
    m.noAi = true;
    ticks(server, 20);
    m.noAi = false;
    m.navigateTo(world, 8.5, 64, 0.5, 0.6);
    let grounded = 0, moved = 0, peak = 0, px = m.x, was = true;
    ticks(server, 200, () => {
      if (was && m.onGround) { grounded++; moved = Math.max(moved, Math.abs(m.x - px)); }
      peak = Math.max(peak, m.y - 64);
      was = m.onGround; px = m.x;
    });
    expect(grounded).toBeGreaterThan(60);
    expect(moved).toBeLessThan(0.12); // sliding out of a landing, never walking
    expect(peak).toBeGreaterThan(0.15);
    expect(sent.filter((x) => x.t === 'mobEvent' && x.id === m.id && x.event === 'hop').length).toBeGreaterThan(5);
  });

  it('hops up a block and gets where it is going', () => {
    const { world, server } = setup();
    for (let z = -4; z <= 4; z++) for (let x = 4; x <= 8; x++) world.setBlock(x, 64, z, B.STONE);
    const m = server.mobs.spawn('rabbit', 0.5, 64, 0.5);
    let best = 99, high = 0;
    ticks(server, 400, () => { if (!m.navigating) m.navigateTo(world, 6.5, 65, 0.5, 1); best = Math.min(best, dist(m, { x: 6.5, z: 0.5 })); if (m.onGround) high = Math.max(high, m.y); });
    expect(best).toBeLessThan(1);
    expect(high).toBe(65);
  });

  it('runs for its life much faster than it strolls', () => {
    const run = (speed: number) => {
      const { world, server } = setup();
      const m = server.mobs.spawn('rabbit', -20.5, 64, 0.5);
      m.navigateTo(world, 20.5, 64, 0.5, speed, 4000);
      ticks(server, 60, () => { m.pathSpeed = speed; });
      return m.x + 20.5;
    };
    expect(run(2.2)).toBeGreaterThan(run(0.6) * 2.5);
  });
});

describe('a rabbit’s life', () => {
  it('bolts from a player who comes near, but not from creative players', () => {
    for (const [mode, flees] of [['survival', true], ['creative', false]] as const) {
      const { server, p } = setup(4.5, mode);
      const m = server.mobs.spawn('rabbit', 0.5, 64, 0.5);
      ticks(server, 60);
      if (flees) expect(dist(m, p)).toBeGreaterThan(7);
      else expect(dist(m, p)).toBeLessThan(7);
    }
  });

  it('comes to a carrot or dandelion all the same, and breeds on them', () => {
    const { server, p } = setup(6.5);
    p.inventory.setSlot(0, { item: 'blockbound:dandelion', count: 2 });
    p.inventory.select(0);
    const a = server.mobs.spawn('rabbit', 0.5, 64, 0.5), b = server.mobs.spawn('rabbit', 0.5, 64, 2.5);
    ticks(server, 160);
    expect(dist(a, p)).toBeLessThan(4);
    a.variant = b.variant = 'gold';
    expect(server.interactEntity(p, a.id)).toBe(true);
    server.interactEntity(p, b.id);
    expect(a.inLove).toBeGreaterThan(0);
    ticks(server, 400);
    expect([...server.mobs.mobs.values()].filter((m) => m.type === 'rabbit' && m.baby)).toHaveLength(1);
  });

  it('flees wolves, which hunt it, and monsters close by', () => {
    const { server } = setup();
    const m = server.mobs.spawn('rabbit', 0.5, 64, 0.5);
    const w = server.mobs.spawn('wolf', 6.5, 64, 0.5);
    let hunted = false, far = 0;
    ticks(server, 200, () => { if (w.target === `mob:${m.id}`) hunted = true; far = Math.max(far, dist(m, { x: 0.5, z: 0.5 })); });
    expect(hunted).toBe(true);
    expect(far).toBeGreaterThan(5);
  });

  it('eats a grown carrot crop down a stage, and leaves young ones and other crops alone', () => {
    const { world, server } = setup();
    const ripe = B.CARROTS.length - 1;
    world.setBlock(4, 63, 0, B.FARMLAND[7]); world.setBlock(4, 64, 0, B.CARROTS[ripe]);
    world.setBlock(-4, 63, 0, B.FARMLAND[7]); world.setBlock(-4, 64, 0, B.POTATOES[B.POTATOES.length - 1]);
    server.mobs.spawn('rabbit', 0.5, 64, 0.5);
    let eaten = -1;
    ticks(server, 1500, () => { const a = B.CARROTS.indexOf(world.getBlock(4, 64, 0)); if (eaten < 0 && a !== ripe) eaten = a; });
    expect(eaten).toBe(ripe - 1);
    expect(B.POTATOES.indexOf(world.getBlock(-4, 64, 0))).toBe(B.POTATOES.length - 1);
  });

  it('drops one rabbit, sometimes hide, and a foot from one player kill in ten', () => {
    const { server } = setup();
    const m = server.mobs.spawn('rabbit', 0.5, 64, 0.5);
    let hide = 0, foot = 0, footless = 0;
    for (let i = 0; i < 2000; i++) {
      const d = server.mobs.loot(m, true);
      expect(d.find((s) => s.item === 'blockbound:rabbit')?.count).toBe(1);
      if (d.some((s) => s.item === 'blockbound:rabbit_hide')) hide++;
      if (d.some((s) => s.item === 'blockbound:rabbit_foot')) foot++;
      if (server.mobs.loot(m, false).some((s) => s.item === 'blockbound:rabbit_foot')) footless++;
    }
    expect(hide / 2000).toBeCloseTo(0.5, 1);
    expect(foot / 2000).toBeGreaterThan(0.07);
    expect(foot / 2000).toBeLessThan(0.13);
    expect(footless).toBe(0);
    m.fire = 20;
    expect(server.mobs.loot(m, false).some((s) => s.item === 'blockbound:cooked_rabbit')).toBe(true);
  });
});

describe('rabbit coats', () => {
  it('follow the biome, and survive a save', () => {
    const seen = (biome: string) => new Set(Array.from({ length: 400 }, () => rabbitVariantFor(biome, rand)));
    expect(seen('desert')).toEqual(new Set(['gold']));
    expect(seen('snowy_plains')).toEqual(new Set(['white', 'white_splotched']));
    expect(seen('taiga')).toEqual(new Set(['brown', 'salt', 'black']));
    const { server } = setup();
    const m = server.mobs.spawn('rabbit', 0.5, 64, 0.5);
    m.variant = 'white_splotched';
    expect(server.mobs.load(JSON.parse(JSON.stringify(m.save())))!.variant).toBe('white_splotched');
    expect(spawnsOn('rabbit', B.SAND)).toBe(true);
    expect(spawnsOn('rabbit', B.STONE)).toBe(false);
  });

  it('all share one texture layout', () => {
    const uv = [...buildModel(rabbitModel('brown')).geometry.getAttribute('uv').array];
    const seen = new Set<string>();
    for (const v of RABBIT_VARIANTS) {
      const m = buildModel(rabbitModel(v));
      expect([...m.geometry.getAttribute('uv').array]).toEqual(uv);
      seen.add(Array.from(m.texture.image.data as Uint8Array).join());
    }
    expect(seen.size).toBe(6);
  });
});
