import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { MOBS, stretches, type WildType } from '../../src/mobs/defs';
import { BABY_START_AGE, type Mob } from '../../src/server/mobs/Mob';
import { bond } from '../../src/server/mobs/family';
import { wildPlace, wildVariant, wildYoungOf } from '../../src/server/mobs/wild';
import { flightOf } from '../../src/server/mobs/wilder';
import { BIOME_ANIMALS } from '../../src/server/mobs/manager';
import { BIOME_WATER } from '../../src/server/mobs/spawner';
import { flatWorld } from './helpers';

/** The rhino, the jaguar, the anaconda, the orca, the eagle and the blue whale, each in its own way. */
function setup(o: { x?: number; z?: number; seed?: number; time?: number; r?: number; sea?: number } = {}) {
  const world = flatWorld(o.r ?? 4, 64, undefined, o.sea ? 64 + o.sea : 0), server = new GameServer(world, { seed: o.seed ?? 11, spawn: { x: 60, y: 64, z: 60 } });
  server.mobs.spawning = false;
  server.setDayTime(o.time ?? 6000);
  const events: [string, number][] = [];
  const p = createServerPlayer({ id: 'p', x: o.x ?? 60.5, y: 64, z: o.z ?? 60.5, gameMode: 'survival', send: (m) => { if (m.t === 'mobEvent') events.push([m.event, m.id]); } });
  p.onGround = true;
  server.addPlayer(p);
  if (o.sea) p.stats.addEffect('water_breathing', 1e6, 0);
  const add = (type: string, x: number, y = 64, z = 0.5, hungry = false): Mob => { const m = server.mobs.spawn(type as WildType, x, y, z, 0); m.huntWait = hungry ? 0 : 1e6; m.rivalWait = 1e6; m.jumpWait = 1e6; m.persistent = true; return m; };
  const ticks = (n: number, each?: () => void | boolean): number => { for (let i = 0; i < n; i++) { server.tick(); if (each?.()) return i; } return -1; };
  const strike = (m: Mob, n = 1) => server.mobs.hurt(m, n, { cause: 'player', player: { id: 'p', x: p.x, z: p.z } });
  return { world, server, p, add, ticks, strike, events };
}
type S = ReturnType<typeof setup>;
/** The nearest a blow, or an arrow, needs to come: is there a box of it at that spot? */
const covers = (m: Mob, x: number, y: number, z: number): boolean => [{ x: m.x, z: m.z, half: m.width / 2 }, ...m.stretches.map((s) => ({ x: m.x - Math.sin(m.yaw) * s.ahead, z: m.z - Math.cos(m.yaw) * s.ahead, half: s.half }))]
  .some((b) => Math.abs(x - b.x) <= b.half && Math.abs(z - b.z) <= b.half && y >= m.y && y <= m.y + m.height);

describe('long bodies', () => {
  it('are there to be struck from nose to tail, with no gaps', () => {
    for (const t of ['blue_whale', 'orca', 'anaconda'] as const) for (const k of [1, 0.5]) {
      const d = MOBS[t], parts = [{ ahead: 0, half: (d.width * k) / 2 }, ...stretches(d, k)].map((s) => [s.ahead - s.half, s.ahead + s.half]).sort((a, b) => a[0] - b[0]);
      expect(parts[0][0], t).toBeCloseTo(-d.tail * k); expect(Math.max(...parts.map((s) => s[1])), t).toBeCloseTo(d.nose * k);
      for (let i = 1; i < parts.length; i++) expect(parts[i][0], t).toBeLessThanOrEqual(Math.max(...parts.slice(0, i).map((s) => s[1])) + 1e-9);
    }
    // The short ones have only their neck, as before.
    expect(stretches(MOBS.lion, 1)).toHaveLength(1); expect(stretches(MOBS.cow, 1)).toEqual([]);
  });
  it('a player beside the tail of a whale strikes it, one well behind does not', () => {
    const s = setup({ x: 3.6, z: 15, sea: 12 }), m = s.add('blue_whale', 0.5, 66); // it looks along -z
    m.noAi = true; s.p.y = 67; s.p.onGround = false;
    const blow = (z: number): number => { s.p.z = z; s.p.attackTicker = 100; const had = m.health; m.invulnerable = 0; s.server.handle('p', { t: 'attack', id: m.id }); return had - m.health; };
    expect(blow(15)).toBeGreaterThan(0);
    expect(blow(-10)).toBeGreaterThan(0);
    expect(blow(25)).toBe(0);
    expect(covers(m, 0.5, 68, 15.5)).toBe(true);
  });
  it('an arrow meets the tail and the head too', () => {
    const s = setup({ sea: 12 }), m = s.add('blue_whale', 0.5, 66); m.noAi = true;
    // Its path is past the tail, far from the box in the middle.
    const met = (z: number) => [...s.server.arrowTargets(6, 68, z, -6, 68, z)].filter((t) => t.kind === 'mob' && Math.abs(t.z - z) <= t.halfWidth && Math.abs(t.x) <= t.halfWidth).map((t) => t.id);
    expect(met(13.5)).toEqual([m.id]);
    expect(met(-9)).toEqual([m.id]);
    expect(met(20)).toEqual([]);
  });
});

describe('the blue whale', () => {
  it('is the greatest of all: 300 health, 28 blocks long; a player\'s blow barely moves it, and it leaves mountains of meat', () => {
    const d = MOBS.blue_whale;
    expect(d.maxHealth).toBe(300); expect(d.nose + d.tail).toBeGreaterThanOrEqual(28);
    for (const t of Object.keys(MOBS) as WildType[]) if (t !== 'blue_whale' && MOBS[t].wild) expect(MOBS[t].maxHealth).toBeLessThan(300);
    const s = setup(), m = s.add('blue_whale', 0.5);
    let meat = 0;
    for (const x of s.server.mobs.loot(m, true)) if (x.item === 'blockbound:blue_whale_meat') meat += x.count;
    expect(meat).toBeGreaterThanOrEqual(12);
  });
  it('goes its way through the deep, turning slowly, keeps off the walls, and comes up to breathe', () => {
    const s = setup({ r: 5, sea: 30, x: 0.5, z: -20.5 }), m = s.add('blue_whale', 0.5, 72);
    let far = 0, turn = 0, yaw = m.yaw, top = 0, way = 0, x = m.x, z = m.z;
    s.ticks(2600, () => { turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(m.yaw - yaw), Math.cos(m.yaw - yaw)))); yaw = m.yaw; way += Math.hypot(m.x - x, m.z - z); x = m.x; z = m.z; far = Math.max(far, Math.hypot(m.x, m.z)); top = Math.max(top, m.y + m.height); expect(m.inWater || m.pouncing || m.vy < 0).toBe(true); });
    expect(way).toBeGreaterThan(100);
    expect(turn).toBeLessThan((MOBS.blue_whale.turn + 0.5) * Math.PI / 180);
    expect(s.events.filter(([e]) => e === 'spout').length).toBeGreaterThan(0);
    expect(top).toBeGreaterThan(93); // its back at the surface (94)
    expect(m.health).toBe(300);
    expect(m.target).toBeNull();
  }, 30_000);
  it('leaves everyone be, until it is struck: then it comes round and brings its tail down, and they fly', () => {
    const s = setup({ x: 8, z: 4, sea: 30, r: 5 }), m = s.add('blue_whale', 0.5, 75);
    s.p.y = 77; s.p.onGround = false; s.p.stats.addEffect('health_boost', 1e6, 40); s.p.stats.health = s.p.stats.maxHealth;
    const all = s.p.stats.health;
    s.ticks(200, () => { s.p.x = m.x + 7; s.p.z = m.z; s.p.y = m.y + 1; });
    expect([m.target, s.p.stats.health]).toEqual([null, all]);
    s.strike(m, 2);
    s.ticks(3);
    expect(m.target).toBe('p');
    s.ticks(300, () => { s.p.x = m.x + 4; s.p.z = m.z; s.p.y = m.y + 1; return s.p.stats.health < all; });
    expect(all - s.p.stats.health).toBeCloseTo(36, 0);
  });
  it('comes only where the sea is deep and wide', () => {
    // Deep all over, not deep enough, or deep in a basin only twelve blocks wide.
    for (const [floor, basin, comes] of [[30, false, true], [50, false, false], [30, true, false]] as const) {
      const w = basin ? flatWorld(4, 63) : flatWorld(4, floor, undefined, 63), server = new GameServer(w, { seed: 5, spawn: { x: 60, y: 64, z: 60 } });
      if (basin) for (let x = -6; x < 6; x++) for (let z = -6; z < 6; z++) for (let y = floor; y <= 62; y++) w.setBlock(x, y, z, B.WATER);
      const spawner = server.mobs.spawner as unknown as { swimmerSpawn(t: string, x: number, y: number, z: number): boolean };
      let ok = 0;
      for (let i = 0; i < 60; i++) if (spawner.swimmerSpawn('blue_whale', 0, 54, 0)) ok++;
      if (comes) { expect(ok).toBeGreaterThan(10); expect(ok).toBeLessThan(40); } else expect(ok).toBe(0);
    }
    expect(BIOME_WATER.deep_ocean!.some(([t]) => t === 'blue_whale')).toBe(true);
    for (const b of ['ocean', 'river', 'warm_ocean', 'cold_ocean'] as const) expect((BIOME_WATER[b] ?? []).some(([t]) => t === 'blue_whale'), b).toBe(false);
  });
});

describe('orcas', () => {
  it('hunt together, and one has had enough when all have', () => {
    const s = setup({ sea: 16 }), pod = [0, 4, 8].map((x) => s.add('orca', x, 70, -12, true)), prey = s.add('dolphin', 4, 70, 14);
    const done = s.ticks(900, () => !prey.alive);
    expect(done).toBeGreaterThan(0);
    expect(pod.filter((m) => m.huntWait > 1000).length).toBeGreaterThanOrEqual(2);
  });
  it('do nothing to a swimmer, but their calf is not to be touched', () => {
    const s = setup({ sea: 16, x: 6, z: 0 }), m = s.add('orca', 0.5, 70, 0.5, true);
    s.p.y = 70; s.p.onGround = false; s.p.stats.addEffect('resistance', 1e6, 3);
    s.ticks(300, () => { s.p.x = m.x + 4; s.p.z = m.z; expect(m.target).not.toBe('p'); });
    const calf = s.add('orca', 4, 70); calf.setGrowAge(BABY_START_AGE); bond(calf, m, null);
    s.p.x = calf.x + 2; s.p.z = calf.z;
    s.strike(calf);
    expect(m.target).toBe('p');
  });
  it('breathe at the surface, and leap right out of the sea', () => {
    const s = setup({ r: 5, sea: 20 }), pod = [0, 6, 12].map((x) => s.add('orca', x, 70));
    let high = 0;
    s.ticks(3000, () => { for (const m of pod) high = Math.max(high, m.y); });
    expect(s.events.filter(([e]) => e === 'spout').length).toBeGreaterThan(2);
    expect(s.events.filter(([e]) => e === 'breach').length).toBeGreaterThan(0);
    expect(high).toBeGreaterThan(86.5); // all of it over the water, which ends at 84
    expect(pod.every((m) => m.alive && m.health === m.maxHealth)).toBe(true);
  }, 30_000);
  it('live in cold and deep seas', () => {
    for (const b of ['cold_ocean', 'deep_cold_ocean', 'deep_ocean', 'frozen_ocean'] as const) expect(BIOME_WATER[b]!.some(([t]) => t === 'orca'), b).toBe(true);
    expect(BIOME_WATER.warm_ocean!.some(([t]) => t === 'orca')).toBe(false);
  });
});

describe('eagles', () => {
  /** On its way from the start, not after half a minute on its perch. */
  const up = (s: S, m: Mob) => { m.y += 6; m.onGround = false; s.ticks(4); };
  it('circle high up, come down to perch, and go up again', () => {
    const s = setup({ r: 6 }), m = s.add('eagle', 0.5); up(s, m);
    let high = 0, perched = 0, again = false, bump = 0;
    s.ticks(9000, () => { high = Math.max(high, m.y); if (flightOf(m, s.server.mobs) === 'perch' && m.onGround) perched++; else if (perched > 200 && m.y > 74) again = true; if (m.health < m.maxHealth) bump++; return again && high > 74; });
    expect(high).toBeGreaterThan(74);
    expect(perched).toBeGreaterThan(200);
    expect(again).toBe(true);
    expect(bump, 'never hurt by the ground').toBe(0);
  }, 30_000);
  it('drop out of the sky on a rabbit, faster than anything runs, and eat it on the ground', () => {
    let caught = 0, fastest = 0, ate = 0;
    for (const seed of [1, 2, 3, 4]) {
      const s = setup({ seed }), m = s.add('eagle', 0.5, 64, 0.5, true); up(s, m);
      s.ticks(200);
      const prey = s.add('rabbit', m.x + 6, 64, m.z + 6);
      let x = m.x, y = m.y, z = m.z;
      if (s.ticks(1200, () => { fastest = Math.max(fastest, Math.hypot(m.x - x, m.y - y, m.z - z)); x = m.x; y = m.y; z = m.z; return !prey.alive; }) >= 0) caught++;
      if (s.ticks(200, () => m.eating !== null && m.eating !== undefined && !!m.eating && m.onGround) >= 0 || m.huntWait > 1000) ate++;
    }
    expect(caught).toBeGreaterThanOrEqual(3);
    expect(ate).toBeGreaterThanOrEqual(3);
    expect(fastest * 20).toBeGreaterThan(11);
  }, 30_000);
  it('take wing when somebody comes close, and strike whoever hurts them from above, with a rest between', () => {
    const s = setup({ x: 9.5, z: 0.5 }), m = s.add('eagle', 0.5);
    s.ticks(20);
    expect(m.aloft).toBe(false);
    s.p.x = 3.5;
    expect(s.ticks(60, () => m.aloft)).toBeGreaterThanOrEqual(0);
    expect(m.target).toBeNull();
    s.p.stats.addEffect('resistance', 1e6, 3);
    s.strike(m, 2);
    const blows: number[] = [], attack = s.server.mobs.attack.bind(s.server.mobs);
    s.server.mobs.attack = (a, t) => { if (a === m) blows.push(m.age); return attack(a, t); };
    s.ticks(600, () => { m.health = Math.max(m.health, 12); });
    expect(blows.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < blows.length; i++) expect(blows[i] - blows[i - 1]).toBeGreaterThanOrEqual(MOBS.eagle.attackEvery);
    // Badly hurt it has had enough.
    m.invulnerable = 0; m.health = 6; s.strike(m, 1);
    s.ticks(20);
    expect(m.target).toBeNull();
    expect(s.ticks(400, () => Math.hypot(m.x - s.p.x, m.y - s.p.y, m.z - s.p.z) > 12)).toBeGreaterThanOrEqual(0);
  });
  it('the chicks cannot fly yet, and players are told when one is on the wing', () => {
    const s = setup(), chick = s.add('eagle', 0.5), m = s.add('eagle', 5.5); chick.setGrowAge(BABY_START_AGE); up(s, m);
    s.ticks(100, () => { expect(chick.aloft).toBe(false); });
    expect(m.flags & 4096 || m.aloft).toBeTruthy();
    expect(m.y).toBeGreaterThan(66);
  });
  it('nothing pushes one through a roof or a wall', () => {
    const s = setup(), m = s.add('eagle', 0.5);
    for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) for (let y = 64; y < 72; y++) if (Math.abs(x) === 6 || Math.abs(z) === 6 || y === 71) s.world.setBlock(x, y, z, B.STONE);
    up(s, m);
    s.ticks(1500, () => { expect(Math.max(Math.abs(m.x - 0.5), Math.abs(m.z - 0.5))).toBeLessThan(6); expect(m.y).toBeLessThan(71); });
    expect(m.alive).toBe(true);
  });
});

describe('jaguars', () => {
  it('one in fifty is black', () => {
    let n = 0; const s = setup(), N = 20000;
    for (let i = 0; i < N; i++) if (wildVariant('jaguar', i % 3, () => s.server.mobs.rand()) === 'black') n++;
    expect(n / N).toBeGreaterThan(0.017); expect(n / N).toBeLessThan(0.023);
  });
  it('with a black one for a parent, half of the cubs are; and it stays so when saved', () => {
    const s = setup(), a = s.add('jaguar', 0.5), b = s.add('jaguar', 3.5); a.variant = 'black'; b.variant = 'spotted';
    let n = 0; for (let i = 0; i < 2000; i++) if (wildYoungOf(a, b, () => s.server.mobs.rand()) === 'black') n++;
    expect(n / 2000).toBeGreaterThan(0.45); expect(n / 2000).toBeLessThan(0.57);
    expect(s.server.mobs.load(JSON.parse(JSON.stringify(a.save())))!.variant).toBe('black');
    expect(a.extra()!.variant).toBe('black');
  });
  it('hunt through the water as well as on land, crocodiles too', () => {
    const s = setup(); for (let x = 4; x < 14; x++) for (let z = -6; z < 7; z++) for (let y = 61; y < 64; y++) s.world.setBlock(x, y, z, B.WATER);
    const m = s.add('jaguar', 0.5, 64, 0.5, true), prey = s.add('cow', 18.5);
    expect(s.ticks(900, () => !prey.alive)).toBeGreaterThan(0);
    expect(m.alive).toBe(true);
  });
});

describe('rhinos and anacondas', () => {
  it('a rhino snorts at whoever comes near, then charges, and the horn sends them flying', () => {
    const s = setup({ x: 5.5, z: 0.5 }), m = s.add('rhino', 0.5);
    s.p.stats.addEffect('health_boost', 1e6, 29); s.p.stats.health = 140;
    let warned = false;
    s.ticks(400, () => { warned ||= m.standing; s.p.x = Math.min(s.p.x, m.x + 4.5); return s.p.stats.health < 140; });
    expect(warned).toBe(true);
    expect(140 - s.p.stats.health).toBeGreaterThanOrEqual(28);
  });
  it('an anaconda winds itself round what it catches, and holds it', () => {
    const s = setup({ x: 1.8 }), m = s.add('anaconda', 0.5), prey = s.add('pig', 2);
    m.noAi = true; prey.health = 10; prey.noAi = true;
    s.p.x = 1.8; s.p.z = 0.5; s.p.stats.addEffect('health_boost', 1e6, 10); s.p.stats.health = 60;
    m.special = true; s.server.mobs.attack(m, s.server.mobs.player('p')!);
    expect(60 - s.p.stats.health).toBeCloseTo(24);
    expect(s.p.stats.effects.get('slowness')!.duration).toBeGreaterThanOrEqual(60);
  });
  it('an anaconda lives where there is water, a rhino in the savanna', () => {
    const s = setup();
    expect(wildPlace('anaconda', s.world, 0, 64, 0, () => 'swamp')).toBe(false);
    for (let x = 3; x < 9; x++) for (let z = -3; z < 4; z++) s.world.setBlock(x, 63, z, B.WATER);
    expect(wildPlace('anaconda', s.world, 0, 64, 0, () => 'swamp')).toBe(true);
    const has = (b: keyof typeof BIOME_ANIMALS, t: string) => BIOME_ANIMALS[b]!.some(([x]) => x === t);
    expect([has('savanna', 'rhino'), has('jungle', 'jaguar'), has('jungle', 'anaconda'), has('swamp', 'anaconda'), has('taiga', 'eagle'), has('jagged_peaks', 'eagle'), has('plains', 'rhino')]).toEqual([true, true, true, true, true, true, false]);
  });
});
