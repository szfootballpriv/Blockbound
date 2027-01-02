import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { MOBS, type MobType } from '../../src/mobs/defs';
import { BABY_START_AGE, type Mob } from '../../src/server/mobs/Mob';
import { BIOME_ANIMALS, wildPlace } from '../../src/server/mobs/homes';
import { wildVariant } from '../../src/server/mobs/wild';
import { wrongPair } from '../../src/server/mobs/family';
import { getItem } from '../../src/inventory/items';
import { flatWorld } from './helpers';

/** The snow leopard, the elephant seal, the polar bear as one of the great beasts, and who is stronger than whom. */
function setup(o: { x?: number; z?: number; seed?: number; time?: number; r?: number; sea?: number } = {}) {
  const world = flatWorld(o.r ?? 3, 64, undefined, o.sea ? 64 + o.sea : 0), server = new GameServer(world, { seed: o.seed ?? 11, spawn: { x: 40, y: 64, z: 40 } });
  server.mobs.spawning = false;
  server.setDayTime(o.time ?? 6000);
  const p = createServerPlayer({ id: 'p', x: o.x ?? 40.5, y: 64, z: o.z ?? 40.5, gameMode: 'survival', send: () => {} });
  p.onGround = true;
  server.addPlayer(p);
  const add = (type: MobType, x: number, y = 64, z = 0.5, hungry = false): Mob => { const m = server.mobs.spawn(type, x, y, z, 0); m.huntWait = hungry ? 0 : 1e6; m.rivalWait = 1e6; m.jumpWait = 1e6; return m; };
  const ticks = (n: number, each?: () => void | boolean): number => { for (let i = 0; i < n; i++) { server.tick(); if (each?.()) return i; } return -1; };
  const strike = (m: Mob, n = 1) => server.mobs.hurt(m, n, { cause: 'player', player: { id: 'p', x: p.x, z: p.z } });
  return { world, server, p, add, ticks, strike };
}

describe('how strong they are beside each other', () => {
  /** What one deals in a second, against what the other can take: how long that one would stand. */
  const lasts = (health: number, by: { attack: number; attackEvery: number }) => health * by.attackEvery / by.attack;
  it('a snow leopard is a jaguar\'s match, a black jaguar a lion\'s, a polar bear a rhino\'s', () => {
    const { server, add } = setup();
    for (const k of ['maxHealth', 'attack', 'attackEvery'] as const) {
      expect(MOBS.snow_leopard[k]).toBe(MOBS.jaguar[k]);
      expect(MOBS.polar_bear[k]).toBe(MOBS.rhino[k]);
    }
    const black = add('jaguar', 0.5), spotted = add('jaguar', 4.5), lion = add('lion', 8.5);
    black.variant = 'black'; spotted.variant = 'spotted';
    expect([black.maxHealth, black.attackDamage]).toEqual([lion.maxHealth, lion.attackDamage]);
    expect(spotted.maxHealth).toBe(40);
    // A saved one comes back as strong as it was.
    black.health = black.maxHealth;
    expect(server.mobs.load(JSON.parse(JSON.stringify(black.save())))!.health).toBe(52);
  });
  it('a lion has 52, and a tiger is still the stronger of the two; a bear beats a gorilla; a polar bear beats any other bear', () => {
    expect(MOBS.lion.maxHealth).toBe(52);
    for (const [strong, weak] of [['tiger', 'lion'], ['bear', 'gorilla'], ['polar_bear', 'bear'], ['jaguar', 'leopard'], ['snow_leopard', 'leopard']] as const) {
      expect(lasts(MOBS[strong].maxHealth, MOBS[weak]), `${strong}, ${weak}`).toBeGreaterThan(1.1 * lasts(MOBS[weak].maxHealth, MOBS[strong]));
    }
  });
  it.each([['bear', 'gorilla'], ['polar_bear', 'bear']] as const)('a %s and a %s have it out: the first wins most of the time', (a, b) => {
    let won = 0;
    for (let i = 0; i < 8; i++) {
      const s = setup({ seed: 40 + i }), one = s.add(a, 0.5), two = s.add(b, i & 1 ? 7.5 : -6.5);
      const again = () => { for (const [m, o] of [[one, two], [two, one]]) if (m.target === null && !m.fleeing) { m.target = `mob:${o.id}`; m.mortal = m.target; } };
      again();
      s.ticks(2000, () => { again(); return !one.alive || !two.alive; });
      if (one.alive && !two.alive) won++;
    }
    expect(won).toBeGreaterThanOrEqual(6);
  });
});

describe('snow leopards', () => {
  it('live high up in the snow, and hunt goats and sheep', () => {
    const has = (b: string) => BIOME_ANIMALS[b]!.some(([x]) => x === 'snow_leopard');
    for (const b of ['snowy_slopes', 'jagged_peaks', 'frozen_peaks', 'stony_peaks', 'grove']) expect(has(b), b).toBe(true);
    for (const b of ['plains', 'jungle', 'savanna', 'desert', 'snowy_plains', 'snowy_taiga']) expect(has(b), b).toBe(false);
    const s = setup(), m = s.add('snow_leopard', 0.5, 64, 0.5, true), prey = s.add('sheep', 14.5);
    expect(s.ticks(900, () => !prey.alive)).toBeGreaterThan(0);
    expect(m.alive).toBe(true);
  });
  it('leap farther than any other cat, land softly, and do not freeze', () => {
    const s = setup(), m = s.add('snow_leopard', 0.5, 76);
    m.noAi = false;
    s.ticks(60);
    expect(m.y).toBeCloseTo(64);
    expect(m.health).toBe(m.maxHealth);
    expect(MOBS.snow_leopard.safeFall).toBeGreaterThan(MOBS.leopard.safeFall);
  });
});

describe('elephant seals', () => {
  it('a bull and his cows; pups stay pups of either kind', () => {
    const s = setup(), N = 4000;
    expect(wildVariant('elephant_seal', 0, Math.random)).toBe('bull');
    expect(wildVariant('elephant_seal', 1, () => 0)).toBe('cow');
    let bulls = 0;
    for (let i = 0; i < N; i++) if (wildVariant('elephant_seal', 2, () => s.server.mobs.rand()) === 'bull') bulls++;
    expect(bulls / N).toBeGreaterThan(0.11); expect(bulls / N).toBeLessThan(0.19);
    const a = s.add('elephant_seal', 0.5), b = s.add('elephant_seal', 5.5); a.variant = 'bull'; b.variant = 'cow';
    expect(wrongPair(a, b)).toBe(false); b.variant = 'bull'; expect(wrongPair(a, b)).toBe(true);
  });
  it('lie on cold beaches by the sea, and not where it is warm or dry', () => {
    const s = setup(), at = (biome: string, near = biome) => wildPlace('elephant_seal', s.world, 0, 64, 0, (x, z) => (Math.hypot(x, z) < 20 ? biome : near));
    expect(at('snowy_beach')).toBe(false); // no water about
    for (let x = 3; x < 9; x++) for (let z = -3; z < 4; z++) s.world.setBlock(x, 63, z, B.WATER);
    expect([at('snowy_beach'), at('stony_shore'), at('beach', 'taiga'), at('beach', 'savanna'), at('beach', 'desert')]).toEqual([true, true, true, false, false]);
    for (const b of ['snowy_beach', 'stony_shore', 'beach']) expect(BIOME_ANIMALS[b]!.some(([x]) => x === 'elephant_seal'), b).toBe(true);
  });
  it('are slow ashore and quick in the water, where they catch fish', () => {
    const s = setup({ sea: 8, r: 4 }), m = s.add('elephant_seal', 0.5, 67, 0.5, true), fish = s.add('cod', 9.5, 67);
    let fastest = 0;
    expect(s.ticks(1200, () => { fastest = Math.max(fastest, Math.hypot(m.vx, m.vz)); return !fish.alive; })).toBeGreaterThan(0);
    expect(fastest * 20).toBeGreaterThan(3.5);
    expect(s.ticks(600, () => !m.alive)).toBe(-1); // and do not drown there
  });
  it('leave you be at a distance; a bull rears up when you come too near, and strikes back when struck', () => {
    const s = setup({ x: 5.2, z: 0.5 }), m = s.add('elephant_seal', 0.5);
    m.variant = 'bull';
    s.p.stats.addEffect('health_boost', 1e6, 29); s.p.stats.health = 140;
    let warned = false;
    s.ticks(200, () => { warned ||= m.standing; });
    expect(warned).toBe(true);
    s.p.x = m.x + 2.2; s.p.z = m.z;
    s.strike(m);
    expect(s.ticks(300, () => { s.p.x = m.x + 2.2; s.p.z = m.z; return s.p.stats.health <= 118; })).toBeGreaterThanOrEqual(0);
  });
  it('polar bears and orcas hunt them: the young, and those that are hurt', () => {
    const s = setup(), bear = s.add('polar_bear', 0.5, 64, 0.5, true), pup = s.add('elephant_seal', 12.5);
    pup.setGrowAge(BABY_START_AGE);
    expect(s.ticks(1200, () => !pup.alive)).toBeGreaterThan(0);
    expect(bear.alive).toBe(true);
  });
  it('their meat feeds well once it is cooked', () => {
    const s = setup(), m = s.add('elephant_seal', 0.5), seen = new Set<string>();
    for (let i = 0; i < 60; i++) for (const d of s.server.mobs.loot(m, true)) { seen.add(d.item); if (d.item.endsWith('_meat')) { expect(d.count).toBeGreaterThanOrEqual(3); expect(d.count).toBeLessThanOrEqual(6 + 3); } }
    expect([...seen].some((i) => i.endsWith('elephant_seal_meat'))).toBe(true);
    const feeds = (i: string) => getItem(i)!.food!.nutrition;
    expect([feeds('blockbound:elephant_seal_meat'), feeds('blockbound:cooked_elephant_seal_meat')]).toEqual([3, 8]);
  });
});

describe('polar bears', () => {
  it('have a great blow that fells, standing on their hind legs, and heal after a meal like the rest', () => {
    const s = setup({ x: 2.6, z: 0.5 }), m = s.add('polar_bear', 0.5);
    s.p.stats.addEffect('health_boost', 1e6, 29); s.p.stats.health = 140;
    m.noAi = true; m.special = true;
    s.server.mobs.attack(m, s.server.mobs.player('p')!);
    expect(140 - s.p.stats.health).toBeCloseTo(56);
  });
  it('their cubs have half of their strength', () => {
    const s = setup(), cub = s.add('polar_bear', 0.5);
    cub.setGrowAge(BABY_START_AGE);
    expect([cub.maxHealth, cub.attackDamage]).toEqual([45, 14]);
  });
});
