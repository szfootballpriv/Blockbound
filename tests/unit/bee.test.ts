import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { MOBS, MOB_FLYING, itemActsOnMob } from '../../src/mobs/defs';
import { TILE_NAMES } from '../../src/engine/tiles';
import { buildModel, Pose } from '../../src/engine/mobs/model';
import { beeModel, poseBee } from '../../src/engine/mobs/bee';
import { craftingResult } from '../../src/inventory/recipes';
import { lootFor } from '../../src/interaction/breaking';
import { nestSpot } from '../../src/world/gen/features/trees';
import { OverworldGenerator } from '../../src/world/gen/TerrainGenerator';
import { Chunk } from '../../src/world/Chunk';
import { biomeById } from '../../src/world/biomes';
import { World } from '../../src/world/World';
import { flatWorld } from './helpers';

const it_ = (n: string) => `blockbound:${n}`;
const POPPY = B.blockIdByName('blockbound:poppy');
function setup(o: { x?: number; seed?: number; night?: boolean; mode?: 'survival' | 'creative'; difficulty?: 'easy' | 'normal' | 'hard' } = {}) {
  const world = flatWorld(3, 64);
  const server = new GameServer(world, { seed: o.seed ?? 7, spawn: { x: 40, y: 64, z: 40 }, difficulty: o.difficulty });
  server.mobs.spawning = false;
  server.setDayTime(o.night ? 18000 : 1000);
  const p = createServerPlayer({ id: 'p', x: o.x ?? 30, y: 64, z: 0.5, gameMode: o.mode ?? 'survival', send: () => {} });
  p.onGround = true;
  server.addPlayer(p);
  const run = (n: number, until?: () => boolean) => { for (let i = 0; i < n; i++) { server.tick(); if (until?.()) return i; } return n; };
  const bees = () => [...server.mobs.mobs.values()].filter((m) => m.type === 'bee' && m.alive);
  const bee = (x: number, y = 65, z = 0.5) => server.mobs.spawn('bee', x, y, z);
  const hive = (x: number, y: number, z: number) => server.blockEntities.hiveAt(x, y, z)!;
  const give = (item: string, count = 1, slot = 0) => { p.inventory.slots[slot] = { item, count }; };
  const use = (x: number, y: number, z: number, face = 4) => server.handle('p', { t: 'placeBlock', x, y, z, face } as never);
  return { world, server, p, run, bees, bee, hive, give, use };
}
type S = ReturnType<typeof setup>;
const count = (p: ServerPlayer, item: string) => p.inventory.slots.reduce((n, s) => n + (s?.item === item ? s.count : 0), 0);
const dropped = (s: S, item: string) => [...s.server.entities.items.values()].reduce((n, e) => n + (e.stack?.item === item ? e.stack.count : 0), 0);
/** Put `n` bees in the hive at a cell. */
const fill = (s: S, x: number, y: number, z: number, n: number, nectar = false) => {
  for (let i = 0; i < n; i++) { const m = s.bee(x + 0.5, y + 1); m.bee!.nectar = nectar; m.bee!.hive = { x, y, z }; s.server.mobs.enterHive(m); }
};

describe('bees', () => {
  it('hang in the air, wander and never fall', () => {
    const s = setup();
    const m = s.bee(0.5, 67);
    let flew = 0, far = 0;
    s.run(600, () => { if (m.flags & MOB_FLYING) flew++; far = Math.max(far, Math.hypot(m.x - 0.5, m.z - 0.5)); return false; });
    expect(m.health).toBe(MOBS.bee.maxHealth);
    expect(flew).toBeGreaterThan(400);
    expect(far).toBeGreaterThan(3);
    m.noAi = true; m.y = 70; m.vx = m.vy = m.vz = 0; m.stopNavigation();
    s.run(60);
    expect(m.y).toBeGreaterThan(69);
  });

  it('gather pollen, carry it home, and leave honey', () => {
    const s = setup();
    s.world.setBlock(4, 64, 0, POPPY);
    s.world.setBlock(-4, 65, 0, B.BEEHIVE);
    const m = s.bee(1.5);
    expect(s.run(2500, () => m.bee!.nectar)).toBeLessThan(2500);
    expect(m.bee!.flower).toEqual({ x: 4, y: 64, z: 0 });
    expect(m.save().bee!.nectar).toBe(true);
    expect(s.run(2500, () => s.hive(-4, 65, 0).bees.length === 1)).toBeLessThan(2500);
    expect(s.bees()).toHaveLength(0);
    s.server.setDayTime(1000);
    expect(s.run(2600, () => s.bees().length === 1)).toBeGreaterThan(2300);
    expect(B.HIVE_STATE[s.world.getBlock(-4, 65, 0)]!.honey).toBeGreaterThanOrEqual(1);
    expect(s.bees()[0].bee!.nectar).toBe(false);
    expect(s.bees()[0].bee!.hive).toEqual({ x: -4, y: 65, z: 0 });
  });

  it('go home at night and in the rain, and stay there until morning; three to a hive', () => {
    const s = setup({ night: true });
    s.world.setBlock(3, 65, 0, B.BEEHIVE);
    for (let i = 0; i < 4; i++) s.bee(-2.5 + i);
    expect(s.run(1500, () => s.hive(3, 65, 0).full)).toBeLessThan(1500);
    s.run(1000);
    expect(s.hive(3, 65, 0).bees).toHaveLength(3);
    expect(s.bees()).toHaveLength(1);
    s.server.setDayTime(1000);
    s.run(800, () => s.bees().length === 4);
    expect(s.bees()).toHaveLength(4);
  });

  it('help crops below them to grow', () => {
    const s = setup();
    const m = s.bee(0.5, 65);
    m.bee!.nectar = true; m.bee!.hive = { x: 0, y: 66, z: 6 };
    s.world.setBlock(0, 66, 6, B.BEEHIVE);
    s.world.setBlock(0, 63, 0, B.blockIdByName('blockbound:farmland'));
    s.world.setBlock(0, 64, 0, B.CROPS[B.CROP_KIND[B.CROPS[0]?.[0] ?? B.CROPS[1][0]]][0]);
    expect(s.server.mobs.growCrop(0, 64, 0)).toBe(true);
    expect(B.CROP_AGE[s.world.getBlock(0, 64, 0)]).toBe(1);
    s.world.setBlock(0, 64, 0, B.SWEET_BERRY_BUSH[0]);
    for (let i = 0; i < 3; i++) expect(s.server.mobs.growCrop(0, 64, 0)).toBe(true);
    expect(s.server.mobs.growCrop(0, 64, 0)).toBe(false);
    expect(s.server.mobs.growCrop(0, 63, 0)).toBe(false);
  });

  it('all go for whoever hits one, sting once with poison, and die of it', () => {
    const s = setup({ x: 2.5 });
    const ms = [s.bee(0.5), s.bee(-1.5), s.bee(-3.5)];
    s.server.mobs.hurt(ms[0], 1, { cause: 'player', player: { id: 'p', x: s.p.x, z: s.p.z } });
    let rolled = false;
    s.run(400, () => { rolled ||= ms.some((m) => m.standing); return ms.every((m) => m.bee!.stung || m.dead); });
    expect(rolled).toBe(true);
    expect(ms.filter((m) => m.bee!.stung).length).toBe(3);
    expect(s.p.stats.health).toBeLessThan(20);
    expect(s.p.stats.effects.get('poison')).toBeTruthy();
    for (const m of ms) { expect(m.angry).toBe(false); expect(m.target).toBeNull(); }
    s.p.stats.health = 20; s.p.stats.effects.clear();
    s.run(1300);
    expect(s.bees()).toHaveLength(0);
    expect(s.p.stats.health).toBeGreaterThan(17); // nobody stung again
  });

  it('no poison on Easy', () => {
    const s = setup({ x: 2.5, difficulty: 'easy' });
    const m = s.bee(0.5);
    s.server.mobs.hurt(m, 1, { cause: 'player', player: { id: 'p', x: s.p.x, z: s.p.z } });
    expect(s.run(400, () => m.bee!.stung)).toBeLessThan(400);
    expect(s.p.stats.effects.get('poison')).toBeFalsy();
  });

  it('drown under water', () => {
    const s = setup();
    for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) for (let y = 64; y < 70; y++) s.world.setBlock(x, y, z, B.WATER);
    const m = s.bee(0.5, 65); m.noAi = true;
    s.run(400);
    expect(m.alive).toBe(false);
  });

  it('eat flowers and breed; the young follow', () => {
    const s = setup({ x: 3.5 });
    const [a, b] = [s.bee(0.5), s.bee(1.5)];
    expect(itemActsOnMob(it_('poppy'), 'bee')).toBe(true);
    s.give(it_('poppy'), 2);
    for (const m of [a, b]) s.server.handle('p', { t: 'interact', id: m.id } as never);
    expect(s.run(400, () => s.bees().length === 3)).toBeLessThan(400);
    expect(s.bees().filter((m) => m.baby)).toHaveLength(1);
  });

  it('remember everything in a save', () => {
    const s = setup();
    const m = s.bee(0.5);
    Object.assign(m.bee!, { nectar: true, stung: true, stungFor: 12, hive: { x: 1, y: 2, z: 3 }, flower: { x: 4, y: 5, z: 6 }, crops: 3 });
    const back = s.server.mobs.load(JSON.parse(JSON.stringify(m.save())))!;
    expect(back.bee).toMatchObject({ nectar: true, stung: true, stungFor: 12, hive: { x: 1, y: 2, z: 3 }, flower: { x: 4, y: 5, z: 6 }, crops: 3 });
    const odd = s.server.mobs.load({ ...m.save(), bee: { hive: ['x'], stungFor: NaN, crops: 1e9 } } as never)!;
    expect(odd.bee).toMatchObject({ hive: null, stungFor: 0, crops: 10 });
  });
});

describe('hives', () => {
  const full = (facing: 'south' | 'west' = 'south') => B.hiveBlock({ kind: 'beehive', facing, honey: B.MAX_HONEY });
  it('give three honeycombs to shears and a bottle of honey to a bottle, and the bees mind', () => {
    for (const tool of ['shears', 'glass_bottle']) {
      const s = setup({ x: 3.5 });
      s.world.setBlock(1, 65, 0, full());
      fill(s, 1, 65, 0, 2);
      s.give(it_(tool), tool === 'shears' ? 1 : 3);
      s.use(1, 65, 0);
      expect(B.HIVE_STATE[s.world.getBlock(1, 65, 0)]!.honey).toBe(0);
      if (tool === 'shears') { expect(dropped(s, it_('honeycomb'))).toBe(3); expect(s.p.inventory.slots[0]!.damage).toBe(1); }
      else { expect(count(s.p, it_('honey_bottle'))).toBe(1); expect(count(s.p, it_('glass_bottle'))).toBe(2); }
      expect(s.bees()).toHaveLength(2);
      s.run(2);
      expect(s.bees().every((m) => m.target === 'p')).toBe(true);
      // Nothing more until it has filled again.
      s.use(1, 65, 0);
      expect(dropped(s, it_('honeycomb')) + count(s.p, it_('honey_bottle'))).toBe(tool === 'shears' ? 3 : 1);
    }
  });

  it('let their bees out when broken, and drop themselves (a nest does not)', () => {
    const s = setup({ x: 3.5, mode: 'creative' });
    s.world.setBlock(1, 65, 0, B.BEEHIVE);
    fill(s, 1, 65, 0, 3);
    s.world.setBlock(1, 65, 0, B.AIR);
    expect(s.bees()).toHaveLength(3);
    expect(s.server.blockEntities.hives.size).toBe(0);
    expect(lootFor(full(), null, () => 0.5)).toEqual([{ item: 'blockbound:beehive', count: 1 }]);
    expect(lootFor(B.BEE_NEST, null, () => 0.5)).toEqual([]);
  });

  it('keep their bees when honey changes, and in a save', () => {
    const s = setup({ night: true });
    s.world.setBlock(1, 65, 0, B.BEEHIVE);
    fill(s, 1, 65, 0, 2, true);
    s.world.setBlock(1, 65, 0, full());
    expect(s.hive(1, 65, 0).bees).toHaveLength(2);
    const saved = JSON.parse(JSON.stringify(s.hive(1, 65, 0).save()));
    expect(saved.bees).toHaveLength(2);
    expect(saved.bees[0].bee.bee.nectar).toBe(true);
    expect(s.bees()).toHaveLength(0);
  });

  it('empty when there is fire beside them', () => {
    const s = setup({ night: true });
    s.world.setBlock(1, 64, 0, B.BEEHIVE);
    fill(s, 1, 64, 0, 3);
    s.world.setBlock(2, 64, 0, B.BLOCKS.find((b) => B.FIRE_AGE[b.id] >= 0)!.id);
    s.run(25);
    expect(s.bees().length).toBe(3);
  });

  it('are placed facing the player', () => {
    const s = setup({ x: 3.5, mode: 'creative' });
    s.p.yaw = Math.PI / 2; // looking west
    s.give(it_('beehive'));
    s.use(1, 63, 0, 2);
    expect(B.HIVE_STATE[s.world.getBlock(1, 64, 0)]).toMatchObject({ kind: 'beehive', facing: 'east', honey: 0 });
  });

  it('are made of planks and honeycomb; bottles of glass, and honey gives sugar', () => {
    const grid = (...r: (string | null)[]) => craftingResult(r.map((x) => (x ? { item: it_(x), count: 1 } : null)), 3);
    const P = 'oak_planks', H = 'honeycomb', G = 'glass';
    expect(grid(P, P, P, H, H, H, P, P, P)).toMatchObject({ item: it_('beehive'), count: 1 });
    expect(grid(H, H, null, H, H, null, null, null, null)).toMatchObject({ item: it_('honeycomb_block') });
    expect(grid(G, null, G, null, G, null, null, null, null)).toMatchObject({ item: it_('glass_bottle'), count: 3 });
    expect(grid('honey_bottle', null, null, null, null, null, null, null, null)).toMatchObject({ item: it_('sugar'), count: 3 });
  });

  it('honey is drunk in two seconds, cures poison and leaves the bottle', () => {
    const s = setup();
    s.give(it_('honey_bottle'));
    s.p.stats.effects.clear(); s.p.stats.addEffect('poison', 2000, 0);
    s.server.handle('p', { t: 'startUse' } as never);
    s.run(38);
    expect(count(s.p, it_('honey_bottle'))).toBe(1);
    s.run(4);
    expect(s.p.inventory.slots[0]).toMatchObject({ item: it_('glass_bottle'), count: 1 });
    expect(s.p.stats.effects.get('poison')).toBeFalsy();
  });
});

describe('nests in the world', () => {
  it('sit against the trunk, under the leaves, open to the south', () => {
    let some = 0;
    for (const kind of ['oak', 'birch'] as const) for (let salt = 0; salt < 40; salt++) {
      const n = nestSpot({ kind, x: 0, y: 64, z: 0, height: 5 + salt % 3, salt: salt * 7919 });
      if (!n) continue;
      some++;
      expect(Math.abs(n.x) + Math.abs(n.z)).toBe(1);
      expect(n.z).toBeGreaterThanOrEqual(0);
      expect(n.y).toBeGreaterThanOrEqual(64);
    }
    expect(some).toBeGreaterThan(40);
  });

  it('are found in meadows and plains with their bees, once', () => {
    const gen = new OverworldGenerator(12345);
    const found: [number, number, number, number, string][] = [];
    let chunks = 0;
    for (let i = 0; i < 40000 && chunks < 90 && found.length < 3; i++) {
      const cx = (Math.imul(i, 2654435761) >>> 0) % 600 - 300, cz = (Math.imul(i, 40503) >>> 0) % 600 - 300;
      const biome = biomeById(gen.climateAt(cx * 16 + 8, cz * 16 + 8).biome).name;
      if (!/meadow|flower_forest|plains$/.test(biome) || biome.startsWith('snowy')) continue;
      chunks++;
      const r = gen.generate(cx, cz);
      r.sections.forEach((sec, si) => sec?.forEach((id, k) => { if (B.HIVE_STATE[id]) found.push([cx, cz, si, k, biome]); }));
    }
    expect(found.length).toBeGreaterThan(0);
    const [cx, cz] = found[0];
    const r = gen.generate(cx, cz);
    const n = [...(r.fluidTicks ?? [])].map((p) => ({ x: cx * 16 + (p & 15), y: p >> 8, z: cz * 16 + ((p >> 4) & 15) }));
    const w = new World();
    w.addChunk(new Chunk(cx, cz, r.sections, r.biomes));
    const at = n.find((c) => B.HIVE_STATE[w.getBlock(c.x, c.y, c.z)])!;
    expect(at).toBeTruthy();
    const server = new GameServer(w, { seed: 1, spawn: { x: cx * 16, y: 120, z: cz * 16 } });
    server.setDayTime(18000);
    w.ticks.schedule(at.x, at.y, at.z, 1);
    server.tick(); server.tick(); server.tick();
    const h = server.blockEntities.hiveAt(at.x, at.y, at.z)!;
    expect([2, 3]).toContain(h.bees.length);
  }, 20000);
});

describe('the bee to look at', () => {
  it('has a model for every mood, and painted tiles', () => {
    for (const a of [false, true]) for (const n of [false, true]) for (const st of [false, true]) {
      const model = buildModel(beeModel(a, n, st));
      const p = new Pose(model);
      poseBee(p, { age: 3, flying: true, angry: a, flip: a ? 1 : 0 });
      expect(Number.isFinite(p.get('body').rx)).toBe(true);
    }
    for (const t of ['bee_nest_front_honey', 'beehive_front', 'honeycomb_block', 'honey_bottle']) expect(TILE_NAMES as readonly string[]).toContain(t);
  });
});
