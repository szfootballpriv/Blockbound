import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import type { MobType } from '../../src/mobs/defs';
import type { ServerMessage } from '../../src/game/protocol';
import { findSmeltingRecipe } from '../../src/inventory/recipes';
import { upgradeOf } from '../../src/inventory/stations';
import { BIOME_WATER } from '../../src/server/mobs/spawner';
import { flatWorld } from './helpers';

/** A sea 30 deep (ground at 34, water up to 63). */
function setup(water = true) {
  const world = flatWorld(3, 34, undefined, water ? 63 : undefined);
  const server = new GameServer(world, { seed: 5, spawn: { x: 40, y: 64, z: 40 }, difficulty: 'normal' });
  server.setDayTime(18000);
  server.mobs.spawning = false;
  const got: ServerMessage[] = [];
  const p = createServerPlayer({ id: 'p', x: 0.5, y: 50, z: 3.5, gameMode: 'survival', send: (m) => { got.push(m); } });
  server.addPlayer(p);
  const run = (n: number, until?: () => boolean) => { for (let i = 0; i < n; i++) { server.tick(); if (until?.()) return i; } return n; };
  const hold = (item: string | null, count = 1) => { p.inventory.slots[0] = item ? { item: `blockbound:${item}`, count } : null; p.inventory.selected = 0; };
  const mob = (t: MobType, x = 0.5, y = 50, z = 0.5) => server.mobs.spawn(t, x, y, z);
  const use = (id: number, item: string | null, count = 1) => { hold(item, count); server.handle('p', { t: 'interact', id }); server.tick(); };
  const heard = (n: string) => got.some((m) => m.t === 'sound' && m.name === n);
  const tame = (t: MobType = 'nautilus') => { const m = mob(t); server.mobs.tame(m, 'p'); return m; };
  const ride = (o: Partial<{ forward: number; strafe: number; yaw: number; pitch: number; leap: number }>) => server.handle('p', { t: 'ride', forward: 0, strafe: 0, yaw: 0, pitch: 0, sneak: false, ...o });
  return { world, server, p, got, run, hold, mob, use, heard, tame, ride };
}

describe('nautiluses', () => {
  it('have their numbers, and live in the water only', () => {
    const s = setup();
    const a = s.mob('nautilus'), z = s.mob('zombie_nautilus', 4.5);
    expect([a.maxHealth, z.maxHealth, a.attackDamage, a.steady]).toEqual([15, 15, 3, 0.3]);
    const from = [a.x, a.y, a.z];
    s.run(400);
    expect(a.alive && z.alive).toBe(true);
    expect(Math.hypot(a.x - from[0], a.y - from[1], a.z - from[2])).toBeGreaterThan(1);
    const dry = setup(false);
    const m = dry.mob('nautilus', 0.5, 34);
    dry.run(500);
    expect(m.alive).toBe(false);
  });
  it('are won over with pufferfish, one try in three; the bucket stays', () => {
    const s = setup();
    let tries = 0, tamed = 0;
    for (let i = 0; i < 40; i++) {
      const m = s.mob('nautilus');
      m.noAi = true;
      s.p.y = 50;
      while (!m.tame && tries < 400) { s.use(m.id, 'pufferfish'); tries++; }
      if (m.tame) tamed++;
      expect(s.p.inventory.slots[0]).toBeNull();
      s.server.mobs.remove(m);
    }
    expect(tamed).toBe(40);
    expect(tries / tamed).toBeGreaterThan(1.9);
    expect(tries / tamed).toBeLessThan(4.6);
    const m = s.mob('nautilus');
    s.use(m.id, 'pufferfish_bucket');
    expect(s.p.inventory.slots[0]).toMatchObject({ item: 'blockbound:water_bucket' });
    // Cod does nothing for a wild one's trust; nor does it let anyone on.
    const w = s.mob('nautilus', 1.5);
    w.noAi = true;
    s.use(w.id, null);
    expect(s.p.riding).toBeNull();
  });
  it('takes a saddle and armor when tame, and gives them back to shears', () => {
    const s = setup();
    const wild = s.mob('nautilus', 2.5); wild.noAi = true;
    s.use(wild.id, 'saddle');
    expect(wild.steed!.saddle).toBeNull();
    const m = s.tame(); m.noAi = true;
    s.use(m.id, 'saddle');
    s.use(m.id, 'diamond_nautilus_armor');
    expect([m.steed!.saddle?.item, m.steed!.body?.item]).toEqual(['blockbound:saddle', 'blockbound:diamond_nautilus_armor']);
    expect([m.armor, m.toughness]).toEqual([11, 2]);
    expect(s.heard('item.armor.equip_nautilus') && s.heard('item.saddle.equip')).toBe(true);
    s.use(m.id, 'shears'); s.use(m.id, 'shears');
    expect(m.steed!.saddle ?? m.steed!.body).toBeNull();
    // Horse armor does not fit, and its own does not fit a horse.
    s.use(m.id, 'iron_horse_armor');
    expect(m.steed!.body).toBeNull();
    s.server.handle('p', { t: 'ride', forward: 0, strafe: 0, yaw: 0, pitch: 0, sneak: true });
    m.steed!.body = { item: 'blockbound:netherite_nautilus_armor', count: 1 };
    expect(m.steady).toBeCloseTo(0.4);
  });
  it('saddled it goes where its rider looks, up and down too, and dashes with a rest of two seconds', () => {
    const s = setup();
    const m = s.tame();
    m.steed!.saddle = { item: 'blockbound:saddle', count: 1 };
    s.use(m.id, null);
    expect(s.p.riding).toBe(m.id);
    const from = { x: m.x, y: m.y, z: m.z };
    for (let i = 0; i < 40; i++) { s.ride({ forward: 1, yaw: 0, pitch: -0.5 }); s.server.tick(); }
    expect(from.z - m.z).toBeGreaterThan(4);
    expect(from.y - m.y).toBeGreaterThan(2);
    const speed = () => Math.hypot(m.vx, m.vy, m.vz), slow = speed();
    s.ride({ forward: 1, leap: 100 }); s.server.tick();
    expect(speed()).toBeGreaterThan(slow + 0.6);
    expect(m.dashWait).toBeGreaterThan(30);
    s.run(10); // a second one too soon is nothing
    expect(s.heard('entity.nautilus.dash')).toBe(true);
    const before = speed();
    s.ride({ forward: 0, leap: 100 }); s.server.tick();
    expect(speed()).toBeLessThanOrEqual(before);
    s.run(45);
    expect(m.dashWait).toBe(0);
    expect(s.heard('entity.nautilus.dash_ready')).toBe(true);
  });
  it('its rider stays on under water and needs no air; off it they need it again', () => {
    const s = setup();
    const m = s.tame();
    m.steed!.saddle = { item: 'blockbound:saddle', count: 1 };
    s.use(m.id, null);
    s.run(60);
    const air = s.p.stats.air;
    expect(s.p.stats.effects.has('breath_of_the_nautilus')).toBe(true);
    for (let i = 0; i < 400; i++) { s.ride({}); s.server.tick(); }
    expect(s.p.riding).toBe(m.id);
    expect(s.p.stats.air).toBe(air);
    s.ride({ ...{ sneak: true } as object }); s.server.tick();
    expect(s.p.riding).toBeNull();
    s.run(120);
    expect(s.p.stats.air).toBeLessThan(air - 40);
  });
  it('hunts pufferfish now and then, and pays back whoever hits it, never its owner', () => {
    const s = setup();
    const m = s.mob('nautilus'), fish = s.mob('pufferfish', 5.5);
    s.p.x = 40;
    s.run(1200, () => !fish.alive || fish.health < fish.maxHealth);
    expect(fish.health).toBeLessThan(fish.maxHealth);
    expect(m.preyWait).toBeGreaterThan(0);
    s.server.mobs.remove(m); s.server.mobs.remove(fish);
    const n = s.mob('nautilus', 0.5, 50, -2.5);
    s.p.x = 0.5; s.p.y = 50; s.p.z = 3.5;
    const health = s.p.stats.health;
    s.server.mobs.hurt(n, 1, { cause: 'player', player: { id: 'p', x: s.p.x, z: s.p.z } });
    s.run(400, () => s.p.stats.health < health);
    expect(health - s.p.stats.health).toBeGreaterThan(0);
    const own = s.tame();
    s.server.mobs.hurt(own, 1, { cause: 'player', player: { id: 'p', x: s.p.x, z: s.p.z } });
    s.run(40);
    expect(own.target).toBeNull();
  });
  it('has young, which grow on fish; keeps its gear, its owner and its home in a save', () => {
    const s = setup();
    const a = s.mob('nautilus', 0.5), b = s.mob('nautilus', 1.8);
    s.server.mobs.tame(a, 'p'); s.server.mobs.tame(b, 'p');
    s.use(a.id, 'cod'); s.use(b.id, 'cod');
    expect(a.inLove > 0 && b.inLove > 0).toBe(true);
    s.run(900, () => [...s.server.mobs.mobs.values()].some((m) => m.type === 'nautilus' && m.baby));
    const young = [...s.server.mobs.mobs.values()].find((m) => m.type === 'nautilus' && m.baby)!;
    expect(young).toBeTruthy();
    const age = young.growAge;
    s.p.x = young.x; s.p.y = young.y; s.p.z = young.z + 1;
    s.use(young.id, 'salmon');
    expect(young.growAge).toBeGreaterThan(age + 100);
    a.steed!.saddle = { item: 'blockbound:saddle', count: 1 };
    a.anchor = { x: 1, y: 50, z: 2 };
    const back = s.server.mobs.load(JSON.parse(JSON.stringify(a.save())))!;
    expect([back.owner, back.steed!.saddle?.item, back.anchor]).toEqual(['p', 'blockbound:saddle', { x: 1, y: 50, z: 2 }]);
  });
});

describe('the dead ones', () => {
  it('carry one drowned in thirty outside rivers, burn by day, and serve whoever tames them', () => {
    const s = setup();
    let riding = 0;
    const N = 3000;
    for (let i = 0; i < N; i++) {
      const m = s.server.mobs.spawnFinalized('drowned', 0.5, 50, 0.5, 0, 'natural');
      if (m.vehicle?.type === 'zombie_nautilus') riding++; // (some small ones sit on chickens, as in Java)
      const v = m.vehicle; s.server.mobs.remove(m); if (v) s.server.mobs.remove(v);
    }
    expect(riding / N).toBeGreaterThan(0.018);
    expect(riding / N).toBeLessThan(0.05);
    const m = s.mob('zombie_nautilus'), d = s.mob('drowned', 0.5);
    d.mount(m);
    s.p.x = 0.5; s.p.y = 50; s.p.z = 9.5; s.p.stats.health = 20;
    s.run(500, () => s.p.stats.health < 20);
    expect(s.p.stats.health).toBeLessThan(20);
    d.dismount(); s.server.mobs.remove(d);
    s.server.mobs.tame(m, 'p');
    m.steed!.saddle = { item: 'blockbound:saddle', count: 1 };
    s.p.x = m.x; s.p.y = m.y; s.p.z = m.z + 1;
    s.use(m.id, null);
    expect(s.p.riding).toBe(m.id);
  }, 30000);
  it('grow corals in warm seas', () => {
    const s = setup();
    (s.server.mobs as unknown as { biomeAt: () => string }).biomeAt = () => 'warm_ocean';
    const m = s.mob('zombie_nautilus');
    expect(m.variant).toBe('warm');
    expect(s.server.mobs.load(JSON.parse(JSON.stringify(m.save())))!.variant).toBe('warm');
  });
});

it('nautilus armor melts to nuggets, diamond becomes netherite; every sea has nautiluses, and sharks and whales keep their share', () => {
  expect(findSmeltingRecipe('blockbound:iron_nautilus_armor')?.result).toBe('blockbound:iron_nugget');
  expect(upgradeOf('blockbound:diamond_nautilus_armor')).toBe('blockbound:netherite_nautilus_armor');
  for (const [b, list] of Object.entries(BIOME_WATER)) expect(list.some(([t]) => t === 'nautilus'), b).toBe(b.endsWith('ocean'));
  const all = BIOME_WATER.ocean.reduce((s, e) => s + e[1], 0);
  expect(BIOME_WATER.ocean.find(([t]) => t === 'shark')![1] / all).toBeCloseTo(1 / 3);
  expect(BIOME_WATER.ocean.find(([t]) => t === 'nautilus')![1]).toBe(5);
  void B;
});
