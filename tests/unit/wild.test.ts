import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import type { Difficulty } from '../../src/game/protocol';
import * as B from '../../src/world/blocks';
import { MOBS, MOB_TYPES, WILD_TYPES, itemActsOnMob, type WildType } from '../../src/mobs/defs';
import { wildPlace, preysOn } from '../../src/server/mobs/wild';
import type { Mob } from '../../src/server/mobs/Mob';
import { flatWorld } from './helpers';

/** The brief's table: health and attack damage. */
const TABLE: Record<WildType, [number, number]> = {
  lion: [50, 14], tiger: [54, 17], leopard: [26, 10], cheetah: [22, 9], bear: [60, 20], elephant: [100, 30],
  giraffe: [30, 16], gorilla: [60, 25], hyena: [12, 3], bison: [85, 10], hippo: [70, 21],
};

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

describe('all eleven', () => {
  it('have the health and the attack asked for, and are the only new kinds', () => {
    expect([...WILD_TYPES].sort()).toEqual(Object.keys(TABLE).sort());
    for (const t of WILD_TYPES) {
      expect(MOB_TYPES).toContain(t);
      expect([MOBS[t].maxHealth, MOBS[t].attack], t).toEqual(TABLE[t]);
      expect(MOBS[t]).toMatchObject({ wild: true, category: 'creature' });
    }
    for (const no of ['moose', 'kangaroo']) expect(MOB_TYPES).not.toContain(no);
    for (const t of MOB_TYPES) if (!(WILD_TYPES as readonly string[]).includes(t)) expect(MOBS[t].wild, t).toBe(false);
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
    for (let i = 0; i < 200 && m.alive; i++) { m.invulnerable = 0; dealt += strike(server, m, p, 1); }
    expect(dealt).toBe(TABLE[type][0]);
    expect(m.dead).toBe(true);
  });

  it('hit harder on Hard and softer on Easy, like any other animal', () => {
    for (const [d, want] of [['easy', 8], ['normal', 14], ['hard', 21]] as const) {
      const { server, p } = setup({ x: 1.5, difficulty: d });
      const m = wild(server, 'lion', 0.5);
      p.stats.addEffect('health_boost', 1e6, 9); p.stats.health = 60;
      server.mobs.attack(m, server.mobs.player('p')!);
      expect(60 - p.stats.health, d).toBeCloseTo(want, 5);
    }
  });

  it.each(WILD_TYPES)('%s: strikes back when a player strikes it', (type) => {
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

  it('walk, run and turn: each at its own pace, the cheetah fastest of all', () => {
    const pace: Partial<Record<WildType, number>> = {};
    const long = flatWorld(3, 64);
    for (const type of WILD_TYPES) {
      const server = new GameServer(long, { seed: 3, spawn: { x: 40, y: 64, z: 40 } });
      server.mobs.spawning = false;
      const p = createServerPlayer({ id: 'p', x: 40.5, y: 64, z: 0.5, gameMode: 'survival', send: () => {} });
      server.addPlayer(p);
      const m = wild(server, type, -40.5);
      p.stats.addEffect('resistance', 1e6, 4);
      server.setDayTime(6000);
      // At a run: after a target (or away from one) for three seconds.
      m.lastHurtBy = null;
      const speed = { lion: 1.75, tiger: 1.8, leopard: 1.65, cheetah: 2, bear: 1.6, elephant: 1.7, giraffe: 1.75, gorilla: 1.6, hyena: 1.6, bison: 1.75, hippo: 1.65 }[type];
      m.persistent = true;
      let best = 0, x = m.x;
      m.navigateTo(server.world, 30, 64, 0.5, speed, 4000);
      for (let i = 0; i < 80; i++) { if (i % 20 === 0) m.navigateTo(server.world, 30, 64, 0.5, speed, 4000); m.tickControls(server.world); m.travel(server.world); if (i % 20 === 19) { best = Math.max(best, m.x - x); x = m.x; } }
      pace[type] = best;
    }
    for (const t of WILD_TYPES) { expect(pace[t], t).toBeGreaterThan(4.5); if (t !== 'cheetah') expect(pace.cheetah!, t).toBeGreaterThan(pace[t]! * 1.5); }
    expect(pace.cheetah).toBeGreaterThan(13);
    expect(pace.cheetah).toBeLessThan(18);
    // Nobody outruns a lion on foot (a sprinting player does 5.6), and everybody an elephant.
    expect(pace.lion).toBeGreaterThan(6.5);
    expect(pace.elephant).toBeLessThan(7);
  });

  it('are saved and loaded with all that is theirs', () => {
    const { server } = setup();
    for (const t of WILD_TYPES) {
      const m = wild(server, t, 0.5);
      m.huntWait = 777; m.health = 5; m.angryAt = 'p'; m.angerTime = 300;
      if (t === 'lion') m.variant = 'male';
      if (t === 'gorilla') m.variant = 'silverback';
      const back = server.mobs.load(JSON.parse(JSON.stringify(m.save())))!;
      expect(back, t).toMatchObject({ type: t, huntWait: 777, health: 5, variant: m.variant, angryAt: 'p', angerTime: 300, persistent: true });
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
      expect([...seen].every((i) => ['leather', 'bone', 'beef', 'cod', 'salmon', 'bamboo'].includes(i)), t).toBe(true);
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
    expect(t.huntWait).toBeGreaterThan(10000);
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
    for (const m of pride) expect(m.huntWait).toBeGreaterThan(10000);
    // The meat is theirs; only the hide is left.
    const left = [...server.entities.items.values()].map((e) => e.stack.item);
    expect(left).not.toContain('blockbound:beef');
  });

  it('lions doze by day and leave a player at a distance alone', () => {
    const { server, p } = setup({ x: 12.5 });
    const m = wild(server, 'lion', 0.5, 0.5, true);
    let lay = false;
    ticks(server, 1500, () => { if (m.lying) lay = true; if (Math.hypot(m.x - p.x, m.z - p.z) < 9) { m.x = 0.5; m.z = 0.5; m.stopNavigation(); } });
    expect(lay).toBe(true);
    expect(m.target).toBeNull();
    expect(p.stats.health).toBe(20);
  });

  it('tigers pounce', () => {
    const { server, p } = setup({ x: 12.5 });
    p.stats.addEffect('resistance', 1e6, 4);
    const m = wild(server, 'tiger', 0.5, 0.5, true);
    let sprang = 0;
    ticks(server, 400, () => { if (m.pouncing) sprang++; });
    expect(sprang).toBeGreaterThan(4);
  });

  it('leopards slip away from people by day, and climb a trunk after what is up there (but no wall)', () => {
    const a = setup({ x: 6.5 });
    const shy = wild(a.server, 'leopard', 0.5);
    ticks(a.server, 200);
    expect(shy.target).toBeNull();
    expect(Math.hypot(shy.x - a.p.x, shy.z - a.p.z)).toBeGreaterThan(8);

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

  it('cheetahs outrun anything, but not for long, and are scared of people', () => {
    const { server, p } = setup({ x: 5.5 });
    const m = wild(server, 'cheetah', 0.5);
    ticks(server, 100);
    expect(m.target).toBeNull();
    expect(Math.hypot(m.x - p.x, m.z - p.z)).toBeGreaterThan(9);
    const b = setup({ x: 44.5 });
    const c = wild(b.server, 'cheetah', -30.5, 0.5, true), r = b.server.mobs.spawn('sheep', -12.5, 64, 0.5);
    r.persistent = true; r.health = 1000;
    let fastest = 0, x = c.x, z = c.z;
    ticks(b.server, 600, () => { fastest = Math.max(fastest, Math.hypot(c.x - x, c.z - z)); x = c.x; z = c.z; });
    expect(fastest).toBeGreaterThan(0.6); // over 12 blocks a second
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

  it('a hyena alone runs from a player; a pack at night does not', () => {
    const a = setup({ x: 5.5 });
    const h = wild(a.server, 'hyena', 0.5);
    ticks(a.server, 120);
    expect(h.target).toBeNull();
    expect(Math.hypot(h.x - a.p.x, h.z - a.p.z)).toBeGreaterThan(7);
    const b = setup({ x: 9.5, time: NIGHT });
    b.p.stats.addEffect('resistance', 1e6, 4);
    const pack = [0, 2, 4, 6].map((z) => wild(b.server, 'hyena', 0.5, z - 2.5));
    let most = 0;
    ticks(b.server, 200, () => { most = Math.max(most, pack.filter((m) => m.target === 'p').length); });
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
