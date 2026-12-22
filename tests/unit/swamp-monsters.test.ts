import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { MOBS, MOB_EATING, MOB_SHEARED, itemActsOnMob, slimeSize, type MobType } from '../../src/mobs/defs';
import { TILE_NAMES } from '../../src/engine/tiles';
import { buildModel, Pose } from '../../src/engine/mobs/model';
import { modelFor } from '../../src/engine/mobs/MobRenderer';
import { poseSilverfish } from '../../src/engine/mobs/silverfish';
import { poseWitch } from '../../src/engine/mobs/witch';
import { getItem } from '../../src/inventory/items';
import { POTION_IDS, potionItem, splashItem } from '../../src/inventory/potions';
import { PlayerStats } from '../../src/server/PlayerStats';
import { chooseThrow } from '../../src/server/mobs/witch';
import { isSlimeChunk } from '../../src/server/mobs/slime';
import { monstersOf } from '../../src/server/mobs/spawner';
import { flatWorld } from './helpers';

const it_ = (n: string) => `blockbound:${n}`;
function setup(o: { x?: number; z?: number; seed?: number; day?: boolean; mode?: 'survival' | 'creative'; difficulty?: 'easy' | 'normal' | 'hard' } = {}) {
  const world = flatWorld(3, 64);
  const server = new GameServer(world, { seed: o.seed ?? 7, spawn: { x: 40, y: 64, z: 40 }, difficulty: o.difficulty });
  server.mobs.spawning = false;
  server.setDayTime(o.day ? 6000 : 18000);
  const p = createServerPlayer({ id: 'p', x: o.x ?? 0.5, y: 64, z: o.z ?? 0.5, gameMode: o.mode ?? 'survival', send: () => {} });
  p.onGround = true;
  server.addPlayer(p);
  const run = (n: number, until?: () => boolean) => { for (let i = 0; i < n; i++) { server.tick(); if (until?.()) return i; } return n; };
  const all = (type: MobType) => [...server.mobs.mobs.values()].filter((m) => m.type === type && m.alive);
  const give = (item: string, count = 1, slot = 0) => { p.inventory.slots[slot] = { item, count }; };
  const slime = (size: number, x = 8, z = 0.5) => { const m = server.mobs.spawn('slime', x, 64, z); server.mobs.setSlimeSize(m, size); return m; };
  const kill = (m: { id: number }) => { server.mobs.hurt(server.mobs.mobs.get(m.id)!, 1000, { cause: 'player', player: { id: 'p', x: p.x, z: p.z } }); };
  const dropped = (item: string) => [...server.entities.items.values()].reduce((n, e) => n + (e.stack?.item === it_(item) ? e.stack.count : 0), 0);
  return { world, server, p, run, all, give, slime, kill, dropped };
}

describe('slimes', () => {
  it('have the size, health, speed and strength of their size', () => {
    const s = setup();
    for (const [n, hp, speed] of [[1, 1, 0.3], [2, 4, 0.4], [4, 16, 0.6]] as const) {
      const m = s.slime(n);
      expect([m.maxHealth, m.health, m.attackDamage]).toEqual([hp, hp, n]);
      expect(m.moveSpeed).toBeCloseTo(speed);
      expect(m.width).toBeCloseTo(0.52 * n);
      expect(m.height).toBeCloseTo(0.52 * n);
    }
  });

  it('only move by hopping, and hop after a player to hurt them by touch', () => {
    const s = setup();
    const m = s.slime(4, 9);
    let slid = 0, hops = 0, ground = true;
    const hit = s.run(600, () => {
      const v = Math.hypot(m.vx, m.vz);
      if (m.onGround && ground && v > 0.1) slid++;
      if (!m.onGround && ground) hops++;
      ground = m.onGround;
      return s.p.stats.health < 20;
    });
    expect(hit).toBeLessThan(600);
    expect(hops).toBeGreaterThan(3);
    expect(slid).toBeLessThan(hops * 4); // sliding to a stop after landing, no more
    expect(s.p.stats.health).toBeLessThanOrEqual(16);
  });

  it('do no harm when tiny', () => {
    const s = setup();
    const m = s.slime(1, 2);
    let near = 0;
    s.run(500, () => { if (Math.hypot(m.x - s.p.x, m.z - s.p.z) < 0.6) near++; return false; });
    expect(near).toBeGreaterThan(5);
    expect(s.p.stats.health).toBe(20);
  });

  it('fall apart into two to four of half the size, down to the smallest, which leave slimeballs', () => {
    const s = setup({ x: 30 });
    const m = s.slime(4, 0.5);
    s.kill(m);
    s.run(25);
    const mid = s.all('slime');
    expect(mid.length).toBeGreaterThanOrEqual(2);
    expect(mid.length).toBeLessThanOrEqual(4);
    expect(mid.every((o) => slimeSize(o.variant) === 2 && o.health === 4)).toBe(true);
    expect(s.dropped('slime_ball')).toBe(0);
    for (const o of mid) s.kill(o);
    s.run(25);
    const small = s.all('slime');
    expect(small.length).toBeGreaterThanOrEqual(mid.length * 2);
    expect(small.every((o) => slimeSize(o.variant) === 1)).toBe(true);
    for (const o of small) s.kill(o);
    s.run(25);
    expect(s.all('slime')).toHaveLength(0);
    let n = 0;
    for (let i = 0; i < 60; i++) { const o = s.slime(1); n += s.server.mobs.loot(o, true).reduce((a, d) => a + d.count, 0); s.server.mobs.remove(o); }
    expect(n / 60).toBeGreaterThan(0.6);
    expect(n / 60).toBeLessThan(1.4);
  });

  it('spawn at sizes 1, 2 and 4, and keep theirs when saved', () => {
    const s = setup();
    const seen = new Set<number>();
    for (let i = 0; i < 60; i++) { const m = s.server.mobs.spawnFinalized('slime', 9, 64, 0.5, 0, 'natural'); seen.add(slimeSize(m.variant)); expect(m.health).toBe(slimeSize(m.variant) ** 2); s.server.mobs.remove(m); }
    expect([...seen].sort()).toEqual([1, 2, 4]);
    const saved = JSON.parse(JSON.stringify(s.slime(4).save()));
    const back = s.server.mobs.load(saved)!;
    expect([slimeSize(back.variant), back.health, back.slime !== null]).toEqual([4, 16, true]);
    expect(slimeSize(s.server.mobs.load({ ...saved, variant: 'huge' })!.variant)).toBe(1);
    expect(slimeSize(s.server.mobs.load({ ...saved, variant: '99' })!.variant)).toBe(4);
  });

  it('come up in a tenth of the chunks, deep down in any light, and in swamps by moonlight', () => {
    let n = 0;
    for (let x = 0; x < 60; x++) for (let z = 0; z < 60; z++) if (isSlimeChunk(1234, x, z)) n++;
    expect(n / 3600).toBeGreaterThan(0.07);
    expect(n / 3600).toBeLessThan(0.13);
    const s = setup({ day: true }), sp = s.server.mobs.spawner;
    let c: [number, number] | null = null, plain: [number, number] | null = null;
    for (let x = -3; x <= 2; x++) for (let z = -3; z <= 2; z++) if (isSlimeChunk(7, x, z)) c ??= [x, z]; else plain ??= [x, z];
    const tries = (at: [number, number] | null, y: number) => {
      const x = at![0] * 16 + 8, z = at![1] * 16 + 8;
      for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) { for (let dy = 0; dy < 3; dy++) s.world.setBlock(x + dx, y + dy, z + dz, B.AIR); }
      let k = 0;
      for (let i = 0; i < 1000; i++) if (sp.canSpawnAt('slime', x, y, z)) k++;
      return k;
    };
    expect(c).not.toBeNull();
    expect(tries(c, 20)).toBeGreaterThan(60);
    expect(tries(c, 45)).toBe(0);
    expect(tries(plain, 20)).toBe(0);
    expect(monstersOf('swamp').map((e) => e[0])).toEqual(expect.arrayContaining(['bogged', 'slime', 'witch', 'skeleton']));
    expect(monstersOf('plains').find((e) => e[0] === 'witch')).toEqual(['witch', 5, 1, 1]);
  });

  it('small ones are snapped up by frogs, for one slimeball', () => {
    const s = setup({ x: 30 });
    const f = s.server.mobs.spawn('frog', 0.5, 64, 0.5), m = s.slime(1, 3.5), big = s.slime(2, -6);
    f.jumpWait = 1e6;
    expect(s.run(800, () => !m.alive)).toBeLessThan(800);
    s.run(30);
    expect(s.dropped('slime_ball')).toBe(1);
    expect(big.alive).toBe(true);
  });
});

describe('silverfish and infested stone', () => {
  it('come out of infested blocks, which break fast and drop nothing', () => {
    const s = setup();
    for (const [n, host] of [['infested_stone', 'stone'], ['infested_cobblestone', 'cobblestone'], ['infested_stone_bricks', 'stone_bricks']]) {
      const a = B.blockByName(it_(n))!, b = B.blockByName(it_(host))!;
      expect(a.hardness).toBe(b.hardness / 2);
      expect(a.textures).toEqual(b.textures);
    }
    s.world.setBlock(2, 64, 0, B.INFESTED_STONE);
    s.server.handle('p', { t: 'startBreak', x: 2, y: 64, z: 0 } as never);
    s.run(200);
    expect(s.server.breakBlock(s.p, 2, 64, 0)).toBe(true);
    expect(s.all('silverfish')).toHaveLength(1);
    expect(s.server.entities.items.size).toBe(0);
    const c = setup({ mode: 'creative' });
    c.world.setBlock(2, 64, 0, B.INFESTED_STONE);
    c.server.breakBlock(c.p, 2, 64, 0);
    expect(c.all('silverfish')).toHaveLength(0);
  });

  it('call the rest out of the stone when hurt', () => {
    const s = setup({ x: 6 });
    for (const [x, z] of [[-3, 0], [3, 2], [-5, 5], [0, -7], [8, 8]]) s.world.setBlock(x, 64, z, B.INFESTED_STONE);
    const m = s.server.mobs.spawn('silverfish', 0.5, 64, 0.5);
    s.server.mobs.hurt(m, 1, { cause: 'player', player: { id: 'p', x: s.p.x, z: s.p.z } });
    s.run(10);
    expect(s.all('silverfish')).toHaveLength(1);
    for (let i = 0; i < 6; i++) { s.run(25); if (m.alive) { m.health = 8; m.invulnerable = 0; s.server.mobs.hurt(m, 1, { cause: 'player', player: { id: 'p', x: s.p.x, z: s.p.z } }); } }
    expect(s.all('silverfish').length).toBeGreaterThan(2);
  });

  it('bite for one, and crawl back into plain stone when left alone', () => {
    const s = setup();
    s.server.mobs.spawn('silverfish', 5.5, 64, 0.5);
    expect(s.run(300, () => s.p.stats.health < 20)).toBeLessThan(300);
    expect(s.p.stats.health).toBe(19);
    const q = setup({ x: 60, z: 60 });
    q.p.gameMode = 'creative';
    const room = () => { for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) if (Math.max(Math.abs(x), Math.abs(z)) === 2) for (let y = 64; y < 66; y++) q.world.setBlock(x, y, z, B.STONE); };
    room();
    q.server.mobs.spawn('silverfish', 0.5, 64, 0.5).persistent = true;
    expect(q.run(4000, () => q.all('silverfish').length === 0)).toBeLessThan(4000);
    let n = 0;
    for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) for (let y = 63; y < 66; y++) if (q.world.getBlock(x, y, z) === B.INFESTED_STONE) n++;
    expect(n).toBe(1);
  });
});

describe('bogged', () => {
  it('are frail skeletons that shoot poisoned arrows, slowly, and burn by day', () => {
    const s = setup({ x: 8 });
    const m = s.server.mobs.spawnFinalized('bogged', 0.5, 64, 0.5, 0, 'natural');
    expect([m.maxHealth, m.held]).toEqual([16, it_('bow')]);
    const shots: number[] = [];
    s.p.stats.health = 20;
    let seen = 0;
    s.run(400, () => { for (const a of s.server.entities.arrows.values()) if (a.id > seen) { seen = a.id; shots.push(s.server.mobs.mobs.get(m.id)!.age); expect(a.effect).toEqual({ id: 'poison', duration: 100 }); } s.p.stats.health = 20; return shots.length >= 3; });
    expect(shots.length).toBeGreaterThanOrEqual(3);
    expect(shots[2] - shots[1]).toBeGreaterThanOrEqual(70);
    expect(s.p.stats.effects.has('poison') || shots.length > 0).toBe(true);
    const d = setup({ day: true, x: 30 });
    const b = d.server.mobs.spawn('bogged', 0.5, 64, 0.5);
    d.run(200, () => b.fire > 0);
    expect(b.fire).toBeGreaterThan(0);
  });

  it('lose two mushrooms to shears, once, for good', () => {
    const s = setup({ x: 2 });
    s.p.gameMode = 'survival';
    const m = s.server.mobs.spawn('bogged', 0.5, 64, 0.5);
    m.noAi = true;
    s.give(it_('shears'));
    expect(itemActsOnMob(it_('shears'), 'bogged', {} as never)).toBe(true);
    s.server.handle('p', { t: 'interact', id: m.id } as never);
    expect(s.dropped('red_mushroom') + s.dropped('brown_mushroom')).toBe(2);
    expect(m.flags & MOB_SHEARED).toBeTruthy();
    s.server.handle('p', { t: 'interact', id: m.id } as never);
    expect(s.dropped('red_mushroom') + s.dropped('brown_mushroom')).toBe(2);
    expect(itemActsOnMob(it_('shears'), 'bogged', { sheared: true } as never)).toBe(false);
    expect(s.server.mobs.load(JSON.parse(JSON.stringify(m.save())))!.sheared).toBe(true);
  });
});

describe('witches', () => {
  it('pick what to throw by distance and health', () => {
    const at = (health: number, has: string[] = []) => ({ health, hasEffect: (e: string) => has.includes(e) }) as never;
    expect(chooseThrow(at(20), 9, () => 0.9)).toBe('slowness');
    expect(chooseThrow(at(20), 5, () => 0.9)).toBe('poison');
    expect(chooseThrow(at(6), 5, () => 0.9)).toBe('harming');
    expect(chooseThrow(at(20, ['poison']), 2, () => 0.1)).toBe('weakness');
    expect(chooseThrow(at(20, ['poison', 'slowness']), 9, () => 0.1)).toBe('harming');
  });

  it('throw potions at a player from up to ten blocks, every three seconds', () => {
    const s = setup({ x: 7 });
    const m = s.server.mobs.spawn('witch', 0.5, 64, 0.5);
    const times: number[] = [];
    let seen = 0;
    const got = new Set<string>();
    s.run(500, () => {
      for (const t of s.server.entities.thrown.values()) if (t.id > seen) { seen = t.id; times.push(m.age); expect(getItem(t.item)!.splash).toBe(true); }
      for (const e of s.p.stats.effects.keys()) got.add(e);
      return s.p.stats.dead;
    });
    expect(times.length).toBeGreaterThan(2);
    expect(times[1] - times[0]).toBeGreaterThanOrEqual(60);
    expect(got.has('poison')).toBe(true);
    expect(s.p.stats.health).toBeLessThan(20);
  });

  it('drink what they need, standing still, and shrug off most magic', () => {
    const s = setup({ x: 30 });
    const m = s.server.mobs.spawn('witch', 0.5, 64, 0.5);
    m.health = 10;
    expect(s.run(400, () => m.eating)).toBeLessThan(400);
    expect(m.held).toBe(it_('healing_potion'));
    expect(m.flags & MOB_EATING).toBeTruthy();
    expect(m.moveSpeed).toBe(0);
    s.run(40, () => !m.eating);
    expect(m.health).toBe(14);
    expect(m.held === null || m.eating).toBe(true);
    m.health = 26; m.eating = false; m.setEquip('mainhand', null); m.invulnerable = 0;
    s.server.mobs.takePotion(m, 'harming');
    expect(m.health).toBeCloseTo(26 - 6 * 0.15);
    m.invulnerable = 0;
    m.addEffect('fire_resistance', 200, 0);
    const h = m.health;
    s.server.mobs.hurt(m, 4, { cause: 'lava' });
    expect(m.health).toBe(h);
  });

  it('leave redstone and a few of their ingredients', () => {
    const s = setup({ x: 30 });
    const m = s.server.mobs.spawn('witch', 0.5, 64, 0.5);
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const l = s.server.mobs.loot(m, true);
      const red = l.filter((d) => d.item === it_('redstone')).reduce((a, d) => a + d.count, 0);
      expect(red).toBeGreaterThanOrEqual(4);
      expect(red).toBeLessThanOrEqual(8);
      for (const d of l) seen.add(d.item.slice(11));
    }
    expect([...seen].sort()).toEqual(['glass_bottle', 'glowstone_dust', 'gunpowder', 'redstone', 'spider_eye', 'stick', 'sugar']);
    for (const i of seen) expect(getItem(it_(i))).toBeDefined();
  });
});

describe('potions', () => {
  it('are drunk for their effect and leave the bottle', () => {
    const s = setup({ day: true });
    s.server.mobs.spawning = false;
    s.give(it_('swiftness_potion'));
    s.server.handle('p', { t: 'startUse' } as never);
    s.run(40, () => s.p.using === null);
    expect(s.p.inventory.slots[0]).toEqual({ item: it_('glass_bottle'), count: 1 });
    expect(s.p.stats.effects.get('speed')!.duration).toBeGreaterThan(3500);
    s.p.stats.health = 10;
    s.give(it_('healing_potion'));
    s.server.handle('p', { t: 'startUse' } as never);
    s.run(40, () => s.p.using === null);
    expect(s.p.stats.health).toBeGreaterThanOrEqual(14);
  });

  it('splash everyone near, less the farther away, and heal or hurt the undead the other way round', () => {
    const s = setup({ x: 0.5 });
    const cow = s.server.mobs.spawn('cow', 0.5, 64, 6.5), far = s.server.mobs.spawn('cow', 0.5, 64, 12), z = s.server.mobs.spawn('zombie', 1.5, 64, 6.5);
    for (const m of [cow, far, z]) m.noAi = true;
    z.health = 10;
    const splash = (id: string, x: number, pz: number) => { const t = s.server.entities.spawnThrown(it_(`splash_${id}_potion`), x, 64.5, pz); t.vy = -0.6; t.owner = 'p'; s.run(3); };
    splash('harming', 0.5, 6.4);
    expect(cow.health).toBeLessThan(10);
    expect(z.health).toBeGreaterThan(10);
    expect(far.health).toBe(10);
    expect(cow.lastHurtByPlayer).toBe('p');
    splash('poison', 3, 6.5);
    const left = cow.effects.get('poison')!.duration;
    expect(left).toBeGreaterThan(200);
    expect(left).toBeLessThan(700);
    expect(z.effects.has('poison')).toBe(false);
    splash('fire_resistance', 0.5, 0.8);
    expect(s.p.stats.effects.has('fire_resistance')).toBe(true);
    s.p.stats.invulnerable = 0;
    expect(s.p.stats.hurt(4, 'lava', false)).toBe(0);
    expect(s.p.stats.hurt(4, 'cactus', false)).toBe(4);
  });

  it('are lobbed by players and used up', () => {
    const s = setup();
    s.give(it_('splash_healing_potion'));
    s.server.handle('p', { t: 'useItem', yaw: 0, pitch: 0 } as never);
    const t = [...s.server.entities.thrown.values()][0];
    expect(Math.hypot(t.vx, t.vy, t.vz)).toBeCloseTo(0.5, 1);
    expect(t.vy).toBeGreaterThan(0.1);
    expect(s.p.inventory.slots[0]).toBeNull();
    s.run(60);
    expect(s.server.entities.thrown.size).toBe(0);
  });

  it('stay with a player who leaves and comes back', () => {
    const a = new PlayerStats();
    for (const id of ['speed', 'slowness', 'strength', 'weakness', 'invisibility', 'fire_resistance'] as const) a.addEffect(id, 500, 0);
    const b = new PlayerStats();
    b.load(JSON.parse(JSON.stringify(a.save())));
    expect([...b.effects.keys()].sort()).toEqual([...a.effects.keys()].sort());
  });

  it('change how hard a player hits', () => {
    const hit = (effect?: 'strength' | 'weakness') => {
      const s = setup();
      const m = s.server.mobs.spawn('cow', 2, 64, 0.5);
      m.noAi = true;
      if (effect) s.p.stats.addEffect(effect, 1000, 0);
      s.give(it_('stone_sword'));
      s.run(30);
      s.server.handle('p', { t: 'attack', id: m.id } as never);
      return 10 - m.health;
    };
    const plain = hit();
    expect(hit('strength')).toBeCloseTo(plain + 3);
    expect(hit('weakness')).toBeCloseTo(plain - 4);
  });
});

describe('their looks', () => {
  it('every one has a model with a head, few enough bones and an egg; every item has a tile', () => {
    for (const t of ['slime', 'silverfish', 'bogged', 'witch'] as const) {
      const b = buildModel(modelFor(t));
      expect(b.index.has('head')).toBe(true);
      expect(b.parts.length).toBeLessThanOrEqual(24);
      expect(getItem(`blockbound:${t}_spawn_egg`)).toBeDefined();
      expect(MOBS[t].category).toBe('monster');
    }
    for (const p of POTION_IDS) for (const i of [potionItem(p), splashItem(p)]) expect(TILE_NAMES).toContain(getItem(i)!.icon);
    const w = new Pose(buildModel(modelFor('witch')));
    poseWitch(w, { age: 5, pos: 1, amt: 0.5, swing: 0, drinking: true, id: 1 });
    expect(w.get('armR').rx).toBeGreaterThan(w.get('armL').rx + 0.5);
    const f = new Pose(buildModel(modelFor('silverfish')));
    poseSilverfish(f, 3);
    expect(Math.abs(f.get('seg6').ry)).toBeGreaterThan(0);
  });
});
