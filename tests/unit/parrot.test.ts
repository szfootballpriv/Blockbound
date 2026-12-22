import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { MOB_FLYING, PARROT_VARIANTS, itemActsOnMob } from '../../src/mobs/defs';
import { spawnsOn } from '../../src/server/mobs/spawner';
import { findPath } from '../../src/server/mobs/pathfinding';
import { buildModel } from '../../src/engine/mobs/model';
import { parrotModel } from '../../src/engine/mobs/parrot';
import { flatWorld } from './helpers';

const SEEDS = 'blockbound:wheat_seeds';
function setup(o: { x?: number; seed?: number } = {}) {
  const world = flatWorld(3, 64);
  const server = new GameServer(world, { seed: o.seed ?? 11, spawn: { x: 40, y: 64, z: 40 } });
  server.mobs.spawning = false;
  server.setDayTime(6000);
  const p = createServerPlayer({ id: 'p', x: o.x ?? 44, y: 64, z: 0.5, gameMode: 'survival', send: () => {} });
  p.onGround = true;
  server.addPlayer(p);
  return { world, server, p };
}
const ticks = (s: GameServer, n: number, each?: () => void) => { for (let i = 0; i < n; i++) { s.tick(); each?.(); } };
const pet = (s: GameServer, x: number, z = 0.5) => { const m = s.mobs.spawn('parrot', x, 64, z); s.mobs.tame(m, 'p'); m.orderedToSit = false; return m; };
const onlyParrot = (s: GameServer) => [...s.mobs.mobs.values()].filter((m) => m.type === 'parrot');

describe('flight', () => {
  it('finds a way through the air: up over a wall, and through a gap in a closed room', () => {
    const { world, server } = setup();
    const m = server.mobs.spawn('parrot', 0.5, 64, 0.5);
    for (let z = -4; z <= 4; z++) for (let y = 64; y < 68; y++) world.setBlock(3, y, z, B.STONE);
    const over = findPath(world, m, 6, 64, 0, 1024)!;
    expect(over.reached).toBe(true);
    expect(Math.max(...over.nodes.map((n) => n.y))).toBeGreaterThanOrEqual(68);
    world.setBlock(3, 65, 0, 0);
    const through = findPath(world, m, 6, 64, 0, 1024)!;
    expect(through.reached).toBe(true);
    expect(through.nodes.some((n) => n.x === 3 && n.y === 65 && n.z === 0)).toBe(true);
    for (const n of through.nodes) expect(world.getBlock(n.x, n.y, n.z)).toBe(0);
  });

  it('flies there and settles on a treetop, up and down', () => {
    const { world, server } = setup();
    for (let x = 5; x <= 7; x++) for (let z = -1; z <= 1; z++) world.setBlock(x, 69, z, B.JUNGLE_LEAVES);
    const m = server.mobs.spawn('parrot', 0.5, 64, 0.5);
    server.mobs.spawning = false;
    m.navigateTo(world, 6.5, 70, 0.5, 1, 1024);
    let flew = 0;
    // Its own goals may take over later, so watch for the arrival.
    let there = false;
    ticks(server, 300, () => { if (m.flags & MOB_FLYING) flew++; if (m.onGround && m.y > 69.9) there = true; });
    expect(flew).toBeGreaterThan(40);
    expect(there).toBe(true);
  });

  it('perches in trees by itself, and falls without harm', () => {
    const { world, server } = setup();
    for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) if (x || z) world.setBlock(x, 67, z, B.JUNGLE_LEAVES);
    let perched = 0;
    for (let i = 0; i < 6; i++) server.mobs.spawn('parrot', 4.5, 64, i - 2.5);
    ticks(server, 900, () => { for (const m of onlyParrot(server)) if (m.onGround && m.y >= 67.9) perched++; });
    expect(perched).toBeGreaterThan(50);
    const f = server.mobs.spawn('parrot', 20.5, 90, 0.5);
    ticks(server, 400);
    expect(f.health).toBe(6);
    expect(f.y).toBeLessThan(80);
  });

  it('keeps company with other mobs', () => {
    const { server } = setup();
    const cow = server.mobs.spawn('cow', 6.5, 64, 0.5);
    cow.noAi = true;
    const m = server.mobs.spawn('parrot', 0.5, 64, 0.5);
    let near = false;
    ticks(server, 200, () => { if (Math.hypot(m.x - cow.x, m.z - cow.z) < 3.3) near = true; });
    expect(near).toBe(true);
  });
});

describe('taming', () => {
  it('seeds tame one time in ten; then it sits and stands on the ground, for its owner only', () => {
    const { server } = setup();
    let tries = 0;
    for (let i = 0; i < 80; i++) {
      const m = server.mobs.spawn('parrot', 0.5, 64, 0.5);
      while (!m.tame) { tries++; expect(server.mobs.interactPet(m, 'p', SEEDS)).toBe('used'); }
      expect(m.orderedToSit).toBe(false);
      server.mobs.remove(m);
    }
    expect(80 / tries).toBeGreaterThan(0.07);
    expect(80 / tries).toBeLessThan(0.14);
    const m = pet(server, 0.5);
    m.noAi = true;
    ticks(server, 3); // onto its feet
    m.noAi = false;
    expect(server.mobs.interactPet(m, 'q', null)).toBe(false);
    expect(server.mobs.interactPet(m, 'p', 'blockbound:blue_dye')).toBe('done'); // no collar to dye
    expect(m.collar).toBe('red');
    ticks(server, 5);
    expect(m.sitting).toBe(true);
    expect(server.mobs.interactPet(m, 'p', SEEDS)).toBe('done'); // seeds neither heal nor breed it
    m.onGround = false;
    expect(server.mobs.interactPet(m, 'p', null)).toBe(false);
    expect(itemActsOnMob(SEEDS, 'parrot')).toBe(true);
    expect(itemActsOnMob('blockbound:bone', 'parrot')).toBe(false);
  });

  it('a cookie kills it, tame or wild', () => {
    const { server } = setup({ x: 9.5 });
    for (const m of [pet(server, 0.5), server.mobs.spawn('parrot', 4.5, 64, 4.5)]) {
      expect(itemActsOnMob('blockbound:cookie', 'parrot', { tame: m.tame })).toBe(true);
      expect(server.mobs.interactPet(m, 'p', 'blockbound:cookie')).toBe('used');
      expect(m.alive).toBe(false);
    }
  });

  it('follows its owner through the air, or appears beside them when left behind', () => {
    const { server, p } = setup({ x: 9.5 });
    const m = pet(server, 0.5);
    ticks(server, 300);
    expect(p.shoulders.length === 1 || Math.hypot(m.x - p.x, m.z - p.z) < 5).toBe(true);
    const far = setup({ x: 30.5 });
    const n = pet(far.server, 0.5);
    let near = false;
    ticks(far.server, 60, () => { if (Math.hypot(n.x - far.p.x, n.z - far.p.z) < 6) near = true; });
    expect(near).toBe(true);
  });
});

describe('the shoulder', () => {
  it('two may ride, a third may not; a fall sets them down whole', () => {
    const { server, p } = setup({ x: 0.5 });
    for (let i = 0; i < 3; i++) { const m = pet(server, 0.5); m.variant = PARROT_VARIANTS[i]; m.shoulderWait = 200; }
    ticks(server, 10);
    expect(p.shoulders).toHaveLength(2);
    expect(onlyParrot(server)).toHaveLength(1);
    ticks(server, 30);
    onlyParrot(server).forEach((m) => { m.noAi = true; });
    p.stats.fallDistance = 1;
    server.tick();
    expect(p.shoulders).toHaveLength(0);
    const back = onlyParrot(server);
    expect(back).toHaveLength(3);
    expect(back.every((m) => m.owner === 'p')).toBe(true);
    expect(new Set(back.map((m) => m.variant)).size).toBe(3);
    expect(back.filter((m) => m.y > 64.3)).toHaveLength(2);
    // Not straight back up again.
    p.stats.fallDistance = 0;
    ticks(server, 80);
    expect(p.shoulders).toHaveLength(0);
  });

  it('not while sitting, soon after spawning or on a flying player; being hurt shakes them off', () => {
    const { server, p } = setup({ x: 0.5 });
    const m = pet(server, 0.5);
    ticks(server, 50);
    expect(p.shoulders).toHaveLength(0);
    m.orderedToSit = true; m.x = 0.5; m.z = 0.5; m.shoulderWait = 200;
    ticks(server, 20);
    expect(p.shoulders).toHaveLength(0);
    m.orderedToSit = false; p.flying = true;
    ticks(server, 20, () => { m.x = 0.5; m.y = 64; m.z = 0.5; p.flying = true; });
    expect(p.shoulders).toHaveLength(0);
    p.flying = false;
    ticks(server, 20, () => { if (!m.removed) { m.x = 0.5; m.y = 64; m.z = 0.5; } });
    expect(p.shoulders).toHaveLength(1);
    ticks(server, 25);
    server.damage(p, 1, 'generic');
    expect(p.shoulders).toHaveLength(0);
    expect(onlyParrot(server)).toHaveLength(1);
  });

  it('riders are saved with the player and come back', () => {
    const { server, p } = setup({ x: 0.5 });
    const m = pet(server, 0.5);
    m.variant = 'gray'; m.shoulderWait = 200;
    ticks(server, 5);
    const saved = JSON.parse(JSON.stringify(p.shoulders));
    const next = setup();
    const q = createServerPlayer({ id: 'p2', x: 0.5, y: 64, z: 0.5, gameMode: 'survival', send: () => {}, shoulders: saved });
    next.server.addPlayer(q);
    next.server.setGameMode(q, 'spectator');
    expect(q.shoulders).toHaveLength(0);
    expect(onlyParrot(next.server).map((b) => [b.variant, b.owner])).toEqual([['gray', 'p2']]);
  });
});

describe('kinds, spawning and drops', () => {
  it('five plumages with one texture layout, kept in saves', () => {
    const { server } = setup();
    expect(new Set(Array.from({ length: 80 }, () => server.mobs.spawn('parrot', 0.5, 64, 0.5).variant)).size).toBe(5);
    const uv = (k: (typeof PARROT_VARIANTS)[number]) => [...buildModel(parrotModel(k)).geometry.getAttribute('uv').array];
    for (const k of PARROT_VARIANTS) expect(uv(k)).toEqual(uv('red_blue'));
    const m = server.mobs.spawn('parrot', 0.5, 64, 0.5);
    m.variant = 'yellow_blue';
    expect(server.mobs.load(JSON.parse(JSON.stringify(m.save())))!.variant).toBe('yellow_blue');
  });

  it('lives on grass, leaves and logs, and drops one or two feathers; cats drop string', () => {
    const { server } = setup();
    expect([B.GRASS_BLOCK, B.JUNGLE_LEAVES, B.JUNGLE_LOG].every((id) => spawnsOn('parrot', id))).toBe(true);
    expect(spawnsOn('parrot', B.STONE)).toBe(false);
    const m = server.mobs.spawn('parrot', 0.5, 64, 0.5), c = server.mobs.spawn('cat', 0.5, 64, 0.5);
    const n = new Set<number>(), s = new Set<number>();
    for (let i = 0; i < 100; i++) {
      const d = server.mobs.loot(m, true);
      expect(d.map((x) => x.item)).toEqual(['blockbound:feather']);
      n.add(d[0].count);
      s.add(server.mobs.loot(c, true)[0]?.count ?? 0);
    }
    expect([...n].sort()).toEqual([1, 2]);
    expect([...s].sort()).toEqual([0, 1, 2]);
  });
});
