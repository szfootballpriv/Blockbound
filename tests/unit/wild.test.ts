import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import type { Difficulty } from '../../src/game/protocol';
import * as B from '../../src/world/blocks';
import { MOBS, MOB_TYPES, WILD_TYPES, itemActsOnMob, type WildType } from '../../src/mobs/defs';
import { wildPlace } from '../../src/server/mobs/homes';
import { preysOn } from '../../src/server/mobs/wild';
import { SPRINT, type Mob } from '../../src/server/mobs/Mob';
import { flatWorld } from './helpers';

/** The most each may do, in blocks a second. */
const SPRINTS: Record<WildType, number> = { lion: 8, tiger: 7, leopard: 6, cheetah: 10, bear: 5, elephant: 4, giraffe: 6, gorilla: 5, hyena: 7, bison: 6, hippo: 4, crocodile: 5, shark: 8, rhino: 7, jaguar: 7, anaconda: 4, orca: 9, eagle: 3, blue_whale: 5.5, snow_leopard: 7, elephant_seal: 3.2 };

/** The brief's table, and what was asked for since: health and attack damage (from the crocodile on: my own, but for the whale's 300 health). */
const TABLE: Record<WildType, [number, number]> = {
  lion: [52, 15], tiger: [54, 17], leopard: [26, 10], cheetah: [22, 9], bear: [72, 23], elephant: [100, 30],
  giraffe: [30, 16], gorilla: [50, 20], hyena: [12, 3], bison: [85, 10], hippo: [70, 21], crocodile: [65, 18], shark: [60, 20],
  rhino: [90, 28], jaguar: [40, 15], anaconda: [45, 12], orca: [120, 26], eagle: [16, 8], blue_whale: [300, 36],
  snow_leopard: [40, 15], elephant_seal: [80, 22],
};

/** All but those of the sea, which have no business on land. */
const SEA: readonly WildType[] = ['shark', 'orca', 'blue_whale'], LAND = WILD_TYPES.filter((t) => !SEA.includes(t));
/** (An eagle fights from the air, in its own time: see wilder.test.ts, for those of the sea too.) */
const AFOOT = LAND.filter((t) => t !== 'eagle');

function setup(o: { x?: number; z?: number; seed?: number; difficulty?: Difficulty; time?: number; health?: number } = {}) {
  const world = flatWorld(3, 64);
  const server = new GameServer(world, { seed: o.seed ?? 11, spawn: { x: 40, y: 64, z: 40 } });
  server.mobs.spawning = false;
  server.setDifficulty(o.difficulty ?? 'normal');
  server.setDayTime(o.time ?? 6000);
  const p = createServerPlayer({ id: 'p', x: o.x ?? 44.5, y: 64, z: o.z ?? 0.5, gameMode: 'survival', send: () => {} });
  p.onGround = true;
  server.addPlayer(p);
  return { world, server, p };
}
const ticks = (s: GameServer, n: number, each?: () => void) => { for (let i = 0; i < n; i++) { s.tick(); each?.(); } };
const strike = (s: GameServer, m: Mob, p: { x: number; z: number }, n = 1) => s.mobs.hurt(m, n, { cause: 'player', player: { id: 'p', x: p.x, z: p.z } });
/** One of the wildlife, not hungry unless asked for. */
const wild = (s: GameServer, type: WildType, x: number, z = 0.5, hungry = false) => {
  const m = s.mobs.spawn(type, x, 64, z, 0);
  m.huntWait = hungry ? 0 : 1e6;
  m.jumpWait = 1e6;
  return m;
};
const NIGHT = 18000;

describe('all twenty-one', () => {
  it('have the health and the attack asked for, and are the only new kinds', () => {
    expect([...WILD_TYPES].sort()).toEqual(Object.keys(TABLE).sort());
    for (const t of WILD_TYPES) {
      expect(MOB_TYPES).toContain(t);
      expect([MOBS[t].maxHealth, MOBS[t].attack], t).toEqual(TABLE[t]);
      expect(MOBS[t]).toMatchObject({ wild: true, category: SEA.includes(t) ? 'water_creature' : 'creature' });
    }
    for (const no of ['moose', 'kangaroo']) expect(MOB_TYPES).not.toContain(no);
    // (Java Edition's polar bear is one of them too: as strong as a rhino, and stronger than any other bear.)
    for (const t of MOB_TYPES) if (!(WILD_TYPES as readonly string[]).includes(t)) expect(MOBS[t].wild, t).toBe(t === 'polar_bear');
    for (const k of ['maxHealth', 'attack', 'attackEvery'] as const) expect(MOBS.polar_bear[k], k).toBe(MOBS.rhino[k]);
  });

  it.each(WILD_TYPES)('%s: takes that many points to kill, and deals that many to a player without armor', (type) => {
    const { server, p } = setup({ x: 1.5 });
    const m = wild(server, type, 0.5);
    m.noAi = true;
    expect(m.health).toBe(TABLE[type][0]);
    p.stats.addEffect('health_boost', 1e6, 9); // 60 points, to outlive an elephant
    p.stats.health = 60;
    server.mobs.attack(m, server.mobs.player('p')!);
    expect(60 - p.stats.health).toBeCloseTo(TABLE[type][1], 5);
    let dealt = 0;
    for (let i = 0; i < 400 && m.alive; i++) { m.invulnerable = 0; dealt += strike(server, m, p, 1); }
    expect(dealt).toBe(TABLE[type][0]);
    expect(m.dead).toBe(true);
  });

  it('the big cats strike fastest, elephants, bison and bears slowest', () => {
    const every = (t: WildType) => MOBS[t].attackEvery;
    const cats = ['lion', 'tiger', 'leopard', 'cheetah', 'jaguar', 'snow_leopard'] as const, heavy = ['elephant', 'elephant_seal', 'bison', 'bear', 'rhino', 'blue_whale'] as const, rest = WILD_TYPES.filter((t) => !(cats as readonly string[]).includes(t) && !(heavy as readonly string[]).includes(t));
    expect(every('tiger')).toBe(18); // 0.9 seconds
    expect(Math.max(...cats.map(every))).toBeLessThan(Math.min(...rest.map(every)));
    expect(Math.min(...heavy.map(every))).toBeGreaterThan(Math.max(...rest.map(every)));
  });

  it.each(AFOOT)('%s: strikes again after its own time and no sooner, also when it was interrupted', (type) => {
    const { server, p } = setup({ x: 2.5, time: NIGHT });
    const m = wild(server, type, 0.5), blows: number[] = [], special: boolean[] = [];
    const attack = server.mobs.attack.bind(server.mobs);
    server.mobs.attack = (a, t) => { if (a === m) { blows.push(m.age); special.push(m.special); } return attack(a, t); };
    p.stats.addEffect('health_boost', 1e6, 9);
    for (let i = 0; i < 700; i++) {
      p.stats.health = 60; p.x = m.x + m.def.width / 2 + 0.6; p.z = m.z; p.y = m.y;
      m.health = m.maxHealth;
      if (i % 20 === 0) strike(server, m, p, 0.5);
      // Something comes in between and it has to start over.
      if (i > 350 && i % 7 === 0) { const t = m.target; m.target = null; server.tick(); m.target = t; } else server.tick();
    }
    const gaps = blows.slice(1).map((b, i) => b - blows[i]);
    expect(gaps.length, `blows of a ${type}`).toBeGreaterThan(4);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(MOBS[type].attackEvery);
    if (type !== 'giraffe') expect(Math.min(...gaps)).toBe(MOBS[type].attackEvery);
    // A special one after every five or six.
    const between = special.flatMap((x, i) => (x ? [i] : [])).map((i, n, all) => i - (n ? all[n - 1] : -1) - 1);
    if (type !== 'giraffe') expect(between.length, `specials of a ${type}`).toBeGreaterThan(0);
    // (A giraffe runs as it kicks, and may be too far off when it comes down.)
    for (const n of between) if (type === 'giraffe') expect(n).toBeGreaterThanOrEqual(5); else expect([5, 6]).toContain(n);
  });

  it('a special attack does twice the damage, holds or throws, and misses who steps back in time', () => {
    for (const type of WILD_TYPES) {
      const { server, p } = setup({ x: 1.5 }), m = wild(server, type, 0.5);
      m.noAi = true;
      p.stats.addEffect('health_boost', 1e6, 29);
      p.stats.health = 140;
      m.special = true;
      server.mobs.attack(m, server.mobs.player('p')!);
      expect(140 - p.stats.health, type).toBeCloseTo(TABLE[type][1] * 2, 5);
      expect(p.stats.effects.has('slowness'), type).toBe(['lion', 'tiger', 'cheetah', 'gorilla', 'hyena', 'crocodile', 'jaguar', 'anaconda', 'snow_leopard'].includes(type));
    }
    const { server, p } = setup({ x: 2.3, time: NIGHT }), m = wild(server, 'tiger', 0.5);
    p.stats.addEffect('health_boost', 1e6, 29); p.stats.health = 140;
    strike(server, m, p);
    m.landed = 6;
    let begun = false;
    for (let i = 0; i < 60 && !begun; i++) { p.x = m.x + 1.4; p.z = m.z; server.tick(); begun = m.landed === 0; }
    expect(begun).toBe(true);
    const left = p.stats.health;
    p.x = m.x + 9;
    ticks(server, 7);
    expect(p.stats.health).toBe(left);
  });

  it('hit harder on Hard and softer on Easy, like any other animal', () => {
    for (const [d, want] of [['easy', 8.5], ['normal', 15], ['hard', 22.5]] as const) {
      const { server, p } = setup({ x: 1.5, difficulty: d });
      const m = wild(server, 'lion', 0.5);
      p.stats.addEffect('health_boost', 1e6, 9); p.stats.health = 60;
      server.mobs.attack(m, server.mobs.player('p')!);
      expect(60 - p.stats.health, d).toBeCloseTo(want, 5);
    }
  });

  it.each(LAND)('%s: strikes back when a player strikes it', (type) => {
    const { server, p } = setup({ x: 2.6, seed: 5 });
    const m = wild(server, type, 0.5);
    // Hyenas have courage only in numbers.
    if (type === 'hyena') { wild(server, type, 0.5, 3.5); wild(server, type, 0.5, -3.5); }
    p.stats.addEffect('resistance', 1e6, 1);
    let least = 20, dead = false;
    p.x = m.x + m.width / 2 + 0.6;
    strike(server, m, p);
    ticks(server, 200, () => { least = Math.min(least, p.stats.health); dead ||= p.stats.dead; });
    expect(least < 20 || dead).toBe(true);
  });

  it.each(LAND)('%s: gathers speed to its very own sprint, no faster, and cannot keep it up', (type) => {
    const long = flatWorld(6, 64), server = new GameServer(long, { seed: 3, spawn: { x: 40, y: 64, z: 40 } });
    server.mobs.spawning = false;
    const m = wild(server, type, -90.5), at = SPRINTS[type] / 20;
    const run = (speed: number, n: number) => {
      const steps: number[] = [];
      for (let i = 0; i < n; i++) {
        if (i % 10 === 0) m.navigateTo(server.world, m.x + 14, 64, 0.5, speed, 4000);
        const x = m.x, z = m.z;
        m.tickControls(server.world); m.travel(server.world);
        steps.push(Math.hypot(m.x - x, m.z - z));
        if (m.x > 70) { m.x -= 150; m.stopNavigation(); m.navigateTo(server.world, m.x + 14, 64, 0.5, speed, 4000); }
      }
      return steps;
    };
    const walk = run(0.9, 60), stroll = Math.max(...walk), first = run(SPRINT, MOBS[type].stamina), top = Math.max(...first);
    expect(top * 20, 'top speed').toBeGreaterThan(SPRINTS[type] * 0.97);
    expect(top * 20, 'top speed').toBeLessThanOrEqual(SPRINTS[type] * 1.005);
    expect(stroll, 'a walk').toBeLessThan(at * 0.62);
    // Not at once: a tenth of a second in it is still far from it.
    expect(first[2]).toBeLessThan(at * 0.75);
    // Out of breath it falls back to a trot, and after a rest it can again.
    const tired = run(SPRINT, 100).slice(-20);
    expect(Math.max(...tired), 'winded').toBeLessThan(at * 0.75);
    expect(m.winded).toBe(true);
    for (let i = 0; i < 700; i++) { m.stopNavigation(); m.tickControls(server.world); m.travel(server.world); }
    expect(m.winded).toBe(false);
    expect(Math.max(...run(SPRINT, 60)) * 20).toBeGreaterThan(SPRINTS[type] * 0.97);
  });

  it('nothing goes faster than its sprint in a whole hunt or a whole fight either', () => {
    for (const type of AFOOT) {
      const { server, p } = setup({ x: 14.5, seed: 9 });
      p.stats.addEffect('resistance', 1e6, 4);
      const m = wild(server, type, 0.5, 0.5, true);
      strike(server, m, p);
      m.vx = m.vy = m.vz = 0;
      let x = m.x, z = m.z, top = 0;
      ticks(server, 300, () => { p.x = 14.5 + Math.sin(server.tickCount / 40) * 6; const v = Math.hypot(m.x - x, m.z - z), touching = Math.hypot(m.x - p.x, m.z - p.z) < m.width / 2 + 1.2 /* pushed apart, not running */; if (!touching) top = Math.max(top, v); x = m.x; z = m.z; });
      expect(top * 20, type).toBeLessThanOrEqual(SPRINTS[type] * 1.06);
    }
  }, 30_000); // (fifteen seconds of eleven fights: long on a busy computer)

  it('are saved and loaded with all that is theirs', () => {
    const { server } = setup();
    for (const t of WILD_TYPES) {
      const m = wild(server, t, 0.5);
      m.huntWait = 777; m.health = 5; m.angryAt = 'p'; m.angerTime = 300; m.calm = 90; m.breath = 40; m.fleeing = { from: 'p', ticks: 60 };
      if (t === 'lion') m.variant = 'male';
      if (t === 'gorilla') m.variant = 'silverback';
      const back = server.mobs.load(JSON.parse(JSON.stringify(m.save())))!;
      expect(back, t).toMatchObject({ type: t, huntWait: 777, health: 5, variant: m.variant, angryAt: 'p', angerTime: 300, calm: 90, breath: 40, fleeing: { from: 'p', ticks: 60 }, persistent: !SEA.includes(t) });
      expect(back.extra(), t).toMatchObject({ health: 5, maxHealth: TABLE[t][0] });
      m.setGrowAge(-24000);
      expect(server.mobs.load(JSON.parse(JSON.stringify(m.save())))!.baby, t).toBe(true);
    }
  });

  it('eat from the hand and have young; nobody gets near one that is after them', () => {
    const { server, p } = setup();
    for (const t of WILD_TYPES) {
      const m = wild(server, t, 0.5);
      expect(itemActsOnMob(MOBS[t].food[0], t), t).toBe(true);
      m.target = 'p';
      expect(server.mobs.feed(m, 'p'), t).toBe(false);
      m.target = null;
      expect(server.mobs.feed(m, 'p'), t).toBe(true);
      expect(m.inLove).toBeGreaterThan(0);
      expect(m.calm).toBeGreaterThan(0);
      const o = wild(server, t, 2.5); server.mobs.feed(o, 'p');
      // (Where one can tell them apart it takes a male and a female.)
      const pair = ({ lion: ['male', 'female'], elephant: ['bull', 'cow'], elephant_seal: ['bull', 'cow'], gorilla: ['silverback', 'black'] } as Partial<Record<WildType, [string, string]>>)[t];
      if (pair) [m.variant, o.variant] = pair;
      expect(server.mobs.breed(m, o)?.baby, t).toBe(true);
      for (const x of [...server.mobs.mobs.values()]) server.mobs.remove(x);
    }
    expect(p.stats.dead).toBe(false);
  });

  it('leave sensible things behind', () => {
    const { server } = setup();
    for (const t of WILD_TYPES) {
      const seen = new Set<string>(), m = wild(server, t, 0.5);
      for (let i = 0; i < 60; i++) for (const s of server.mobs.loot(m, true)) { expect(s.count).toBeGreaterThan(0); seen.add(s.item.replace('blockbound:', '')); }
      expect([...seen].every((i) => ['leather', 'bone', 'cod', 'salmon', 'bamboo', ...(t === 'eagle' ? ['feather'] : [`${t}_meat`])].includes(i)), t).toBe(true);
      expect(seen.size, t).toBeGreaterThan(0);
    }
  });
});

describe('on Peaceful', () => {
  it.each(WILD_TYPES)('%s: never turns on a player, whatever they do to it, by day or night', (type) => {
    for (const time of [6000, NIGHT]) {
      const { server, p } = setup({ x: 3.5, difficulty: 'peaceful', time });
      const ms = [0, 3, -3].map((z) => wild(server, type, 0.5, z + 0.5, true));
      const calf = wild(server, type, -1.5); calf.setGrowAge(-24000);
      ticks(server, 700, () => {
        if (server.tickCount % 60 === 0) for (const m of [...ms, calf]) { strike(server, m, p, 0.1); m.health = m.maxHealth; }
        // Right beside it, too.
        if (server.tickCount % 100 === 0) { p.x = ms[0].x + ms[0].width / 2 + 0.5; p.z = ms[0].z; }
        for (const m of [...ms, calf]) if (m.target === 'p' || m.angryAt === 'p') throw new Error(`${type} is after the player`);
        expect(p.stats.health).toBe(20);
      });
      // They are all still there, too.
      expect(ms.every((m) => m.alive)).toBe(true);
    }
  });

  it('a blow that is somehow struck does nothing', () => {
    const { server, p } = setup({ x: 1.5, difficulty: 'peaceful' });
    for (const t of WILD_TYPES) expect(server.mobs.attack(wild(server, t, 0.5), server.mobs.player('p')!), t).toBe(false);
    expect(p.stats.health).toBe(20);
  });

  it('they go on hunting, and roaming, and nothing makes them vanish', () => {
    const { server } = setup({ x: 20.5, difficulty: 'peaceful' });
    const t = wild(server, 'tiger', 0.5, 0.5, true), s = server.mobs.spawn('sheep', 9.5, 64, 0.5);
    ticks(server, 600);
    expect(s.dead || s.removed).toBe(true);
    expect(t.alive).toBe(true);
    expect(t.huntWait).toBeGreaterThan(4000);
  });

  it('changing the difficulty changes them at once: a charge breaks off, and comes back', () => {
    const { server, p } = setup({ x: 14.5, time: NIGHT });
    p.stats.addEffect('resistance', 1e6, 4);
    const ms = (['lion', 'tiger', 'leopard'] as const).map((t, i) => wild(server, t, 0.5, i * 4 + 0.5, true));
    ticks(server, 120);
    expect(ms.some((m) => m.target === 'p')).toBe(true);
    server.setDifficulty('peaceful');
    ticks(server, 1);
    for (const m of ms) expect(m).toMatchObject({ target: null, angryAt: null });
    let hits = 0;
    ticks(server, 300, () => { for (const m of ms) if (m.target === 'p') hits++; });
    expect(hits).toBe(0);
    for (const m of ms) { m.calm = 0; m.x = 6.5; }
    server.setDifficulty('normal');
    ticks(server, 200);
    expect(ms.some((m) => m.target === 'p')).toBe(true);
  });
});

describe('each in its own way', () => {
  it('lions hunt at night as a pride, creeping up first, and eat together', () => {
    const { server } = setup({ x: 44.5, time: NIGHT });
    const pride = [0, 2, 4].map((z) => wild(server, 'lion', 0.5, z, true)), cow = server.mobs.spawn('cow', 16.5, 64, 2);
    cow.persistent = true;
    let crept = false, together = 0;
    ticks(server, 900, () => {
      if (pride.some((m) => m.crouching)) crept = true;
      if (cow.alive) together = Math.max(together, pride.filter((m) => m.target === `mob:${cow.id}`).length);
    });
    expect(crept).toBe(true);
    expect(together).toBe(3);
    expect(cow.dead || cow.removed).toBe(true);
    for (const m of pride) expect(m.huntWait).toBeGreaterThan(4000);
    // The meat is theirs; only the hide is left.
    const left = [...server.entities.items.values()].map((e) => e.stack.item);
    expect(left).not.toContain('blockbound:beef');
  });

  it('lions doze by day and leave a player at a distance alone', () => {
    const { server, p } = setup({ x: 16.5 });
    const m = wild(server, 'lion', 0.5, 0.5, true);
    let lay = false;
    ticks(server, 1500, () => { if (m.lying) lay = true; if (Math.hypot(m.x - p.x, m.z - p.z) < 12) { m.x = 0.5; m.z = 0.5; m.stopNavigation(); } });
    expect(lay).toBe(true);
    expect(m.target).toBeNull();
    expect(p.stats.health).toBe(20);
  });

  it('tigers pounce', () => {
    let sprang = 0;
    for (const seed of [3, 11, 21, 31, 41]) {
      const { server, p } = setup({ x: 12.5, seed });
      p.stats.addEffect('resistance', 1e6, 4);
      const m = wild(server, 'tiger', 0.5, 0.5, true);
      let n = 0;
      ticks(server, 400, () => { if (m.pouncing) n++; });
      if (n > 3) sprang++;
    }
    expect(sprang).toBeGreaterThanOrEqual(3);
  });

  it('leopards and cheetahs back away from nobody: they warn, and fight whoever strikes them', () => {
    for (const type of ['leopard', 'cheetah'] as const) {
      const a = setup({ x: 3.2 });
      const m = wild(a.server, type, 0.5);
      let warned = false, ran = false;
      ticks(a.server, 60, () => { a.p.x = m.x + 2.7; a.p.z = m.z; warned ||= m.standing; ran ||= m.fleeing !== null || m.sprinting; });
      expect([type, warned, ran, a.p.stats.health]).toEqual([type, true, false, 20]);
      a.p.stats.addEffect('resistance', 1e6, 3);
      let hits = 0;
      const attack = a.server.mobs.attack.bind(a.server.mobs);
      a.server.mobs.attack = (o, t) => { if (o === m && t.id === 'p') hits++; return attack(o, t); };
      strike(a.server, m, a.p, 4);
      ticks(a.server, 200, () => { ran ||= m.fleeing !== null; });
      expect(hits, `${type} strikes back`).toBeGreaterThan(4);
      expect(ran, `${type} runs`).toBe(false);
    }
  });

  it('leopards climb a trunk after what is up there (but no wall)', () => {
    for (const [block, up] of [[B.JUNGLE_LOG, true], [B.STONE, false]] as const) {
      const { world, server, p } = setup({ x: 4.5 });
      for (let y = 64; y < 70; y++) for (const [x, z] of [[4, 0], [5, 0]]) world.setBlock(x, y, z, block);
      p.x = 5; p.y = 70; p.z = 0.5;
      p.stats.addEffect('resistance', 1e6, 4);
      const m = wild(server, 'leopard', 2.5);
      strike(server, m, p);
      let top = 64;
      ticks(server, 200, () => { p.y = 70; p.x = 5; top = Math.max(top, m.y); });
      if (up) expect(top).toBeGreaterThan(68); else expect(top).toBeLessThan(67);
    }
  });

  it('cheetahs outrun anything, but not for long', () => {
    const b = setup({ x: 44.5 });
    const c = wild(b.server, 'cheetah', -30.5, 0.5, true), r = b.server.mobs.spawn('sheep', -12.5, 64, 0.5);
    r.persistent = true; r.health = 1000;
    let fastest = 0, x = c.x, z = c.z;
    ticks(b.server, 600, () => { fastest = Math.max(fastest, Math.hypot(c.x - x, c.z - z)); x = c.x; z = c.z; });
    expect(fastest).toBeGreaterThan(0.48); // ten blocks a second
  });

  it('bears warn first, rearing up; keep away and they let it be, come closer and they do not', () => {
    const a = setup({ x: 6.2 });
    const m = wild(a.server, 'bear', 0.5);
    let warned = 0;
    ticks(a.server, 60, () => { if (m.standing) warned++; });
    expect(warned).toBeGreaterThan(20);
    expect(m.target).toBeNull();
    a.p.x = 16.5;
    ticks(a.server, 100);
    expect(m.target).toBeNull();
    expect(a.p.stats.health).toBe(20);

    const b = setup({ x: 3.2 });
    b.p.stats.addEffect('resistance', 1e6, 4);
    const n = wild(b.server, 'bear', 0.5);
    ticks(b.server, 60);
    expect(n.target).toBe('p');
  });

  it('bears strip berry bushes and eat fish off the ground', () => {
    const { world, server } = setup();
    const m = wild(server, 'bear', 0.5, 0.5, true);
    world.setBlock(4, 64, 0, B.SWEET_BERRY_BUSH[3]);
    ticks(server, 900);
    expect(B.BERRY_AGE[world.getBlock(4, 64, 0)]).toBe(1);
    m.eating = false; m.health = 40;
    server.entities.spawnItem(m.x + 3, 64.2, m.z, { item: 'blockbound:salmon', count: 1 });
    ticks(server, 200);
    expect([...server.entities.items.values()].some((e) => e.stack.item === 'blockbound:salmon')).toBe(false);
    expect(m.health).toBeGreaterThan(40);
  });

  it('elephants guard their calves, throw what they hit and break through leaves; a herd keeps together', () => {
    const { server, p, world } = setup({ x: 9 });
    p.stats.addEffect('resistance', 1e6, 4);
    const cow = wild(server, 'elephant', 0.5), calf = wild(server, 'elephant', -2.5, 3.5);
    calf.setGrowAge(-24000);
    let warned = false;
    ticks(server, 160, () => { if (cow.standing) warned = true; });
    expect(warned).toBe(true);
    expect(cow.target).toBe('p');

    const hedge = setup({ x: 44.5 });
    for (let y = 64; y < 68; y++) for (let z = -8; z <= 8; z++) hedge.world.setBlock(4, y, z, B.ACACIA_LEAVES);
    const e = wild(hedge.server, 'elephant', 0.5);
    for (let i = 0; i < 300 && e.x < 7; i++) { if (i % 20 === 0) { e.stopNavigation(); e.moveTo(9, 64, 0.5, 1); } e.path = [{ x: 8, y: 64, z: -1 } as never]; e.pathIndex = 0; hedge.server.tick(); }
    expect(e.x).toBeGreaterThan(5);
    void world;
  });

  it('giraffes kick what hurt them and run', () => {
    const { server, p } = setup({ x: 2.2 });
    p.stats.addEffect('resistance', 1e6, 1);
    const m = wild(server, 'giraffe', 0.5);
    strike(server, m, p);
    ticks(server, 10);
    expect(p.stats.health).toBeLessThan(20);
    p.x = 2.2; p.z = 0.5;
    ticks(server, 90);
    expect(m.target).toBeNull();
    expect(Math.hypot(m.x - p.x, m.z - p.z)).toBeGreaterThan(8);
  });

  it('a silverback beats his chest at a player, the troop does not', () => {
    const { server } = setup({ x: 6.5 });
    const s = wild(server, 'gorilla', 0.5), g = wild(server, 'gorilla', 0.5, -3.5);
    s.variant = 'silverback'; g.variant = 'black';
    let drums = 0, others = 0;
    ticks(server, 90, () => { if (s.standing) drums++; if (g.standing) others++; });
    expect(drums).toBeGreaterThan(20);
    expect(others).toBe(0);
    expect(s.target).toBeNull();
  });

  it('a hyena alone runs from a player; a pack minds its own business until one is hurt', () => {
    const a = setup({ x: 5.5 });
    const h = wild(a.server, 'hyena', 0.5);
    ticks(a.server, 120);
    expect(h.target).toBeNull();
    expect(Math.hypot(h.x - a.p.x, h.z - a.p.z)).toBeGreaterThan(7);
    const b = setup({ x: 9.5, time: NIGHT });
    b.p.stats.addEffect('resistance', 1e6, 4);
    const pack = [0, 2, 4, 6].map((z) => wild(b.server, 'hyena', 0.5, z - 2.5));
    ticks(b.server, 200, () => { b.p.x = Math.max(...pack.map((m) => m.x)) + 9; expect(pack.some((m) => m.target === 'p')).toBe(false); });
    strike(b.server, pack[1], b.p);
    let most = 0;
    ticks(b.server, 100, () => { most = Math.max(most, pack.filter((m) => m.target === 'p').length); });
    expect(most).toBe(4);
  });

  it('bison answer for each other, or run together on Peaceful', () => {
    for (const d of ['normal', 'peaceful'] as const) {
      const { server, p } = setup({ x: 6.5, difficulty: d });
      p.stats.addEffect('resistance', 1e6, 4);
      const herd = [0, 4, 8].map((z) => wild(server, 'bison', 0.5, z - 3.5));
      strike(server, herd[0], p);
      let running = 0;
      ticks(server, 30, () => { running = Math.max(running, herd.filter((m) => m.sprinting).length); });
      if (d === 'normal') expect(herd.every((m) => m.target === 'p')).toBe(true);
      else { expect(herd.every((m) => m.target === null)).toBe(true); expect(running).toBe(3); }
    }
  });

  it('bison find their way back to a herd they strayed from', () => {
    const { server } = setup({ x: 20.5, z: 20.5 });
    const head = wild(server, 'bison', 0.5), stray = wild(server, 'bison', 30.5);
    head.noAi = true;
    let near = Infinity;
    ticks(server, 700, () => { near = Math.min(near, Math.hypot(stray.x - head.x, stray.z - head.z)); });
    expect(near).toBeLessThan(11);
  });

  it('hippos go into the water by day, float with their backs out, do not drown, and defend it', () => {
    const { world, server, p } = setup({ x: 44.5 });
    for (let x = 4; x < 16; x++) for (let z = -6; z < 7; z++) for (let y = 60; y < 64; y++) world.setBlock(x, y, z, B.WATER);
    const m = wild(server, 'hippo', 0.5);
    ticks(server, 500);
    expect(m.inWater).toBe(true);
    let wet = 0, eyesUnder = 0;
    ticks(server, 1200, () => { if (m.inWater) wet++; if (m.underWater) eyesUnder++; });
    expect(wet).toBeGreaterThan(1000);
    expect(eyesUnder).toBeLessThan(900);
    expect(m.health).toBe(70);
    p.stats.addEffect('resistance', 1e6, 4);
    p.x = m.x + 5; p.z = m.z; p.y = 64;
    let yawned = false;
    ticks(server, 160, () => { if (m.standing) yawned = true; });
    expect(yawned).toBe(true);
    expect(m.target).toBe('p');
  });

  it('leave pets, named animals and those on a lead alone', () => {
    const { server } = setup();
    const m = wild(server, 'lion', 0.5), cow = server.mobs.spawn('cow', 5.5, 64, 0.5);
    expect(preysOn(m, cow)).toBe(true);
    cow.customName = 'Betsy';
    expect(preysOn(m, cow)).toBe(false);
  });
});

/** Whom each goes for of its own accord, untouched. */
describe('who is hostile and who is not', () => {
  const near = (type: WildType, o: { x: number; time?: number; difficulty?: Difficulty; n?: number }) => {
    const { server, p } = setup({ x: o.x, time: o.time ?? NIGHT, difficulty: o.difficulty, seed: 21 });
    p.stats.addEffect('resistance', 1e6, 4);
    const ms = Array.from({ length: o.n ?? 1 }, (_, i) => wild(server, type, 0.5, 0.5 + i * 2.5, true));
    let after = 0;
    ticks(server, 400, () => { if (ms.some((m) => m.target === 'p')) after++; });
    return { after, health: p.stats.health };
  };
  it.each(['lion', 'tiger', 'jaguar'] as const)('%s: hungry, it hunts people on Easy, Normal and Hard, and never on Peaceful', (type) => {
    for (const difficulty of ['easy', 'normal', 'hard'] as const) expect(near(type, { x: 8.5, difficulty }).after, difficulty).toBeGreaterThan(20);
    expect(near(type, { x: 8.5, difficulty: 'peaceful' })).toEqual({ after: 0, health: 20 });
  });
  it.each(['cheetah', 'bear', 'elephant', 'giraffe', 'gorilla', 'hyena', 'bison', 'hippo', 'rhino', 'anaconda', 'eagle'] as const)('%s: leaves people alone who keep a little away, hungry or not, day and night', (type) => {
    for (const time of [6000, NIGHT]) expect(near(type, { x: 8.5, time, n: type === 'hyena' ? 4 : 1, difficulty: 'hard' })).toEqual({ after: 0, health: 20 });
  });
  it.each(['cheetah', 'giraffe', 'hippo'] as const)('%s: even close by, away from water', (type) => {
    expect(near(type, { x: 3.5 })).toEqual({ after: 0, health: 20 });
  });
  it.each(['lion', 'tiger', 'leopard', 'jaguar', 'cheetah'] as const)('%s: badly hurt it gives up and runs', (type) => {
    const { server, p } = setup({ x: 6.5 });
    p.stats.addEffect('resistance', 1e6, 4);
    const m = wild(server, type, 0.5, 0.5, true);
    strike(server, m, p);
    ticks(server, 30);
    expect(m.target).toBe('p');
    m.invulnerable = 0;
    strike(server, m, p, m.maxHealth * 0.8);
    ticks(server, 120);
    expect(m.target).toBeNull();
    expect(Math.hypot(m.x - p.x, m.z - p.z)).toBeGreaterThan(8);
  });
  it('nobody is noticed, hunted or struck through a wall', () => {
    for (const type of ['lion', 'tiger', 'bear', 'gorilla', 'elephant'] as const) {
      const { world, server, p } = setup({ x: 4.5, time: NIGHT, difficulty: 'hard' });
      for (let y = 64; y < 71; y++) for (let k = -2; k <= 3; k++) for (const [x, z] of [[2 + (k + 2), -2], [2 + (k + 2), 3], [2, k], [7, k]]) world.setBlock(x, y, z, B.STONE);
      const m = wild(server, type, type === 'elephant' ? -0.5 : 0.5, 0.5, true);
      let after = 0;
      ticks(server, 300, () => { if (m.target === 'p') after++; });
      expect([type, after, p.stats.health]).toEqual([type, 0, 20]);
      // Struck (an arrow over the wall), it loses the one it cannot see before long, and does it no harm.
      strike(server, m, p);
      ticks(server, 400);
      expect([type, m.target, p.stats.health]).toEqual([type, null, 20]);
    }
  });
  it('those that stand by each other take on a hunter that is after one of them; giraffes do not', () => {
    for (const [type, guards] of [['bison', true], ['elephant', true], ['gorilla', true], ['giraffe', false]] as const) {
      const { server } = setup();
      const herd = [0, 5].map((z) => wild(server, type, 0.5, z)), lion = wild(server, 'lion', 7.5);
      lion.noAi = true; lion.target = `mob:${herd[1].id}`;
      let helped = false;
      ticks(server, 100, () => { lion.target = `mob:${herd[1].id}`; if (herd[0].target === `mob:${lion.id}`) helped = true; });
      expect(helped, type).toBe(guards);
    }
  });
  it('elephants and bison charge: past where you stood, and sidestepped they miss', () => {
    for (const type of ['elephant', 'bison'] as const) {
      const { server, p } = setup({ x: 10.5 });
      p.stats.addEffect('resistance', 1e6, 4);
      const m = wild(server, type, 0.5);
      strike(server, m, p);
      m.vx = m.vz = 0;
      let ran = 0, top = 0;
      ticks(server, 160, () => { if (m.sprinting && m.x > 3) { ran++; p.z = 6.5; } top = Math.max(top, m.x); });
      expect(ran, type).toBeGreaterThan(5);
      expect(top, type).toBeGreaterThan(9);
    }
  });
  it('a hippo in its water drives off animals that come too close, and nobody on dry land', () => {
    for (const wet of [true, false]) {
      const { world, server } = setup();
      if (wet) for (let x = -4; x < 5; x++) for (let z = -4; z < 5; z++) for (let y = 61; y < 64; y++) world.setBlock(x, y, z, B.WATER);
      const m = wild(server, 'hippo', wet ? 3.5 : 3), cow = server.mobs.spawn('cow', 6.5, 64, 0.5);
      cow.persistent = true;
      let after = 0;
      ticks(server, 200, () => { if (m.target === `mob:${cow.id}`) after++; });
      if (wet) expect(after).toBeGreaterThan(5); else expect(after).toBe(0);
    }
  });
  it('hyenas keep out of the way of a lion; leopards and cheetahs only with their wounds to lick', () => {
    for (const [type, part, away] of [['hyena', 1, true], ['leopard', 1, false], ['cheetah', 1, false], ['leopard', 0.4, true], ['cheetah', 0.4, true]] as const) {
      const { server } = setup();
      const m = wild(server, type, 0.5), lion = wild(server, 'lion', 5.5);
      m.health = m.maxHealth * part; m.rivalWait = 1e6; lion.noAi = true;
      let ran = false;
      ticks(server, 160, () => { ran ||= m.sprinting; if (part < 1) m.health = m.maxHealth * part; });
      if (away) expect(Math.hypot(m.x - lion.x, m.z - lion.z), type).toBeGreaterThan(8); else expect(ran, type).toBe(false);
    }
  });

});

describe('where they come up', () => {
  it('hippos only beside water, and in rivers only through warm country', () => {
    const w = flatWorld(2, 64);
    const at = (b: string) => () => b;
    expect(wildPlace('hippo', w, 0, 64, 0, at('swamp'))).toBe(false);
    w.setBlock(4, 63, 0, B.WATER);
    expect(wildPlace('hippo', w, 0, 64, 0, at('swamp'))).toBe(true);
    expect(wildPlace('hippo', w, 0, 64, 0, at('river'))).toBe(false);
    expect(wildPlace('hippo', w, 0, 64, 0, (x) => (x > 20 ? 'savanna' : 'river'))).toBe(true);
    expect(wildPlace('lion', w, 0, 64, 0, at('savanna'))).toBe(true);
  });
});

describe('in the water', () => {
  /** A sea of 30 by 30, seven deep, with its surface at 64, and a player in it. */
  function sea(o: { type: WildType; at?: [number, number, number]; player?: [number, number, number]; difficulty?: Difficulty; hungry?: boolean; seed?: number; half?: number }) {
    const { world, server, p } = setup({ seed: o.seed ?? 11, difficulty: o.difficulty }), h = o.half ?? 15;
    for (let x = -h; x <= h; x++) for (let z = -h; z <= h; z++) for (let y = 57; y < 64; y++) world.setBlock(x, y, z, B.WATER);
    const m = wild(server, o.type, 0.5, 0.5, o.hungry);
    [m.x, m.y, m.z] = o.at ?? [0.5, 60, 0.5];
    m.persistent = true;
    const put = o.player ?? [8.5, 61.5, 0.5];
    const stay = (): void => { [p.x, p.y, p.z] = put; p.onGround = false; };
    stay();
    p.stats.addEffect('water_breathing', 1e6, 0);
    return { world, server, p, m, stay, put };
  }

  it('a shark swims, no faster than its sprint, stays in the water, and does not drown', () => {
    const { server, m, p } = sea({ type: 'shark' });
    p.x = 44.5; p.y = 64; p.z = 44.5;
    let far = 0, top = 0, x = m.x, y = m.y, z = m.z, out = 0;
    ticks(server, 1600, () => {
      far = Math.max(far, Math.hypot(m.x, m.z)); top = Math.max(top, Math.hypot(m.x - x, m.y - y, m.z - z)); [x, y, z] = [m.x, m.y, m.z];
      if (!m.inWater) out++;
    });
    expect(far).toBeGreaterThan(5);
    expect(top * 20).toBeLessThanOrEqual(SPRINTS.shark * 1.06);
    expect(out).toBeLessThan(40);
    expect(m.health).toBe(60);
    expect(m.alive).toBe(true);
  });

  it('hungry it circles a swimmer first and then bites; not whoever stands on the shore', () => {
    const { server, m, p, stay } = sea({ type: 'shark', hungry: true });
    p.stats.addEffect('health_boost', 1e6, 29); p.stats.health = 140;
    let round = 0, last = NaN, bitten = 0, circling = 0;
    ticks(server, 900, () => {
      stay();
      if (m.target === null && !bitten) { const a = Math.atan2(m.z - p.z, m.x - p.x); if (!Number.isNaN(last)) round += Math.abs(Math.atan2(Math.sin(a - last), Math.cos(a - last))); last = a; circling++; }
      if (p.stats.health < 125) bitten ||= server.tickCount;
    });
    expect(bitten).toBeGreaterThan(100);
    expect(round, 'about it').toBeGreaterThan(1.5);
    const dry = sea({ type: 'shark', hungry: true, player: [16.8, 64, 0.5] });
    ticks(dry.server, 700, dry.stay);
    expect(dry.p.stats.health).toBe(20);
  });

  it('smells blood: a hurt swimmer is gone for at once, from far off', () => {
    const { server, m, p, stay } = sea({ type: 'shark', at: [-12.5, 60, 0.5], player: [6.5, 61.5, 0.5] });
    p.stats.addEffect('resistance', 1e6, 3); p.stats.health = 9;
    let at = 0;
    ticks(server, 60, () => { stay(); p.stats.health = 9; if (m.target === 'p') at ||= server.tickCount; });
    expect(at).toBeGreaterThan(0);
  });

  it('lets go of whoever gets out of the water, and harms nobody on Peaceful', () => {
    const { server, m, p, stay, put } = sea({ type: 'shark', hungry: true });
    p.stats.addEffect('health_boost', 1e6, 29); p.stats.health = 140;
    m.target = 'p';
    ticks(server, 60, stay);
    expect(p.stats.health).toBeLessThan(140);
    [put[0], put[1], put[2]] = [20.5, 64, 0.5];
    ticks(server, 60, stay);
    expect(m.target).toBeNull();
    const calm = sea({ type: 'shark', hungry: true, difficulty: 'peaceful' });
    strike(calm.server, calm.m, calm.p);
    ticks(calm.server, 600, calm.stay);
    expect(calm.p.stats.health).toBe(20);
  });

  it.each(['shark', 'crocodile'] as const)('%s: in the water too it strikes after its own time, its special after five or six', (type) => {
    const { server, m, p } = sea({ type }), blows: number[] = [], special: boolean[] = [], attack = server.mobs.attack.bind(server.mobs);
    server.mobs.attack = (a, t) => { if (a === m) { blows.push(m.age); special.push(m.special); } return attack(a, t); };
    p.stats.addEffect('health_boost', 1e6, 29);
    ticks(server, 700, () => { p.stats.health = 140; p.x = m.x + 1.1; p.y = m.y; p.z = m.z; if (server.tickCount % 60 === 1) strike(server, m, p, 0.1); });
    const gaps = blows.slice(1).map((b, i) => b - blows[i]), at = special.flatMap((x, i) => (x ? [i] : []));
    expect(gaps.length).toBeGreaterThan(10);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(MOBS[type].attackEvery);
    expect(at.length).toBeGreaterThan(1);
    for (const [n, i] of at.entries()) expect(i - (n ? at[n - 1] : -1) - 1).toBeGreaterThanOrEqual(5);
  });

  it('sharks hunt fish, and have pups in the water', () => {
    const { server, m, p } = sea({ type: 'shark', hungry: true });
    p.x = 44.5; p.y = 64; p.z = 44.5;
    const fish = Array.from({ length: 6 }, (_, i) => server.mobs.spawn('cod', -5 + i * 2, 60, 5));
    ticks(server, 900);
    expect(fish.some((f) => !f.alive)).toBe(true);
    expect(m.huntWait).toBeGreaterThan(0);
    const o = server.mobs.spawn('shark', m.x + 3, m.y, m.z);
    m.eating = false; m.target = o.target = null;
    expect(server.mobs.feed(m, 'p')).toBe(true); expect(server.mobs.feed(o, 'p')).toBe(true);
    ticks(server, 400);
    expect([...server.mobs.mobs.values()].filter((x) => x.type === 'shark' && x.baby).length).toBeGreaterThan(0);
  });

  it('stranded, a shark flops about and dries out', () => {
    const { server } = setup(), m = wild(server, 'shark', 0.5);
    ticks(server, 700);
    expect(m.health).toBeLessThan(60);
  });

  it('a crocodile lies in wait in its water, lunges at whoever comes to the edge, and does not follow far', () => {
    const { server, m, p, stay, put } = sea({ type: 'crocodile', hungry: true, half: 6, at: [0.5, 63, 0.5], player: [7.6, 64, 0.5] });
    p.stats.addEffect('health_boost', 1e6, 29); p.stats.health = 140;
    let bitten = false;
    ticks(server, 500, () => { stay(); bitten ||= p.stats.health < 130; });
    expect(bitten).toBe(true);
    [put[0], put[1], put[2]] = [40.5, 64, 40.5];
    ticks(server, 400, stay);
    expect(m.target).toBeNull();
    expect(Math.hypot(m.x, m.z)).toBeLessThan(25);
  });

  it('on dry land by itself a crocodile leaves people alone but for a warning', () => {
    const { server, p } = setup({ x: 5.5 }), m = wild(server, 'crocodile', 0.5);
    ticks(server, 300, () => { p.x = 5.5; p.z = 0.5; m.x = 0.5; m.z = 0.5; });
    expect(p.stats.health).toBe(20);
  });
});
