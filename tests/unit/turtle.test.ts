import { SECTION_ZERO } from '../../src/world/constants';
import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { buildModel } from '../../src/engine/mobs/model';
import { TURTLE, axolotlModel } from '../../src/engine/mobs/turtle';
import { AXOLOTL_VARIANTS, MOBS, bucketAge, bucketData, bucketVariant, type MobType } from '../../src/mobs/defs';
import { spawnsOn } from '../../src/server/mobs/spawner';
import { craftingResult } from '../../src/inventory/recipes';
import { OverworldGenerator } from '../../src/world/gen/TerrainGenerator';
import { lootFor } from '../../src/interaction/breaking';
import { flatWorld } from './helpers';

/** A sea 10 deep at x < 0 and a sand beach at x >= 0, level with the water. */
function setup(o: { x?: number; y?: number; z?: number; mode?: 'survival' | 'creative'; night?: boolean } = {}) {
  const world = flatWorld(3, 64);
  const server = new GameServer(world, { seed: 5, spawn: { x: 40, y: 64, z: 40 } });
  server.mobs.spawning = false;
  server.setDayTime(o.night ? 18000 : 6000);
  for (let z = -20; z <= 20; z++) {
    for (let x = -20; x < 0; x++) for (let y = 54; y < 64; y++) world.setBlock(x, y, z, B.WATER);
    for (let x = 0; x <= 20; x++) world.setBlock(x, 63, z, B.SAND);
  }
  const p = createServerPlayer({ id: 'p', x: o.x ?? 44.5, y: o.y ?? 64, z: o.z ?? 44.5, gameMode: o.mode ?? 'survival', send: () => {} });
  p.onGround = true;
  server.addPlayer(p);
  const spawn = (type: MobType, x: number, y: number, z = 0.5) => { const m = server.mobs.spawn(type, x, y, z); m.persistent = true; return m; };
  const run = (n: number, each?: (i: number) => boolean | void) => { for (let i = 0; i < n; i++) { server.tick(); if (each?.(i)) return i; } return n; };
  const hold = (item: string, n = 1) => p.inventory.setSlot(p.inventory.selected, { item: `blockbound:${item}`, count: n });
  const items = () => [...server.entities.items.values()].filter((e) => !e.removed).map((e) => e.stack);
  const eggs = () => { for (let x = -20; x <= 20; x++) for (let z = -20; z <= 20; z++) { const e = B.EGG_STATE[world.getBlock(x, 64, z)]; if (e) return { x, z, ...e }; } return null; };
  return { world, server, p, spawn, run, hold, items, eggs };
}
const kinds = (s: GameServer, type: string) => [...s.mobs.mobs.values()].filter((m) => m.type === type && !m.removed && !m.dead);
const PLAYER = { cause: 'player', player: { id: 'p', x: 0.5, z: 0.5 } } as const;

describe('turtles', () => {
  it('live between beach and sea: off the sand into the water, and swim there without sinking or drowning', () => {
    const s = setup();
    const m = s.spawn('turtle', 5.5, 64);
    const wet = s.run(2400, () => m.inWater); // slowly (vanilla: a third of a block a second)
    expect(wet).toBeLessThan(2400);
    const x = m.x, z = m.z;
    let far = 0;
    s.run(1200, () => { far = Math.max(far, Math.hypot(m.x - x, m.z - z)); });
    expect(far).toBeGreaterThan(5);
    expect(m.health).toBe(30);
  });

  it('a fed pair has no young: one goes home and digs one to four eggs into the sand', () => {
    const s = setup();
    const a = s.spawn('turtle', 3.5, 64, 0.5), b = s.spawn('turtle', 5.5, 64, 0.5);
    s.server.mobs.feed(a, 'p'); s.server.mobs.feed(b, 'p');
    expect(a.inLove).toBeGreaterThan(0);
    s.run(600, () => a.pregnant || b.pregnant);
    expect(a.pregnant !== b.pregnant).toBe(true);
    expect(kinds(s.server, 'turtle')).toHaveLength(2);
    const mum = a.pregnant ? a : b;
    expect(mum.extra()?.stage).toBe(1);
    let dug = false;
    const t = s.run(3000, () => { dug ||= mum.extra()?.stage === 2; return !mum.pregnant; });
    expect(t).toBeLessThan(3000);
    expect(dug).toBe(true);
    const nest = s.eggs()!;
    expect(nest.eggs).toBeGreaterThanOrEqual(1);
    expect(nest.eggs).toBeLessThanOrEqual(4);
    expect(nest.hatch).toBe(0);
    expect(Math.hypot(nest.x - mum.home!.x, nest.z - mum.home!.z)).toBeLessThan(12);
    expect(mum.extra()?.stage).toBeUndefined();
  });

  it('swims home from far out to lay', () => {
    const s = setup();
    const m = s.spawn('turtle', -16.5, 60, 0.5);
    m.home = { x: 3, y: 64, z: 0 };
    m.pregnant = true;
    const t = s.run(6000, () => !m.pregnant);
    expect(t).toBeLessThan(6000);
    expect(s.eggs()!.x).toBeGreaterThanOrEqual(0);
  });

  it('eggs crack on sand before dawn and hatch; the young run for the water and shed a scute grown up', () => {
    const s = setup();
    s.world.setBlock(6, 64, 0, B.TURTLE_EGGS[3][0]);
    s.world.setBlock(30, 64, 0, B.TURTLE_EGGS[2][0]); // on grass: never
    const sim = (s.server as unknown as { sim: { randomTick(x: number, y: number, z: number, id: number): void } }).sim;
    s.server.setDayTime(21800);
    for (let i = 0; i < 3; i++) {
      sim.randomTick(6, 64, 0, s.world.getBlock(6, 64, 0));
      sim.randomTick(30, 64, 0, s.world.getBlock(30, 64, 0));
    }
    expect(s.world.getBlock(6, 64, 0)).toBe(B.AIR);
    expect(s.world.getBlock(30, 64, 0)).toBe(B.TURTLE_EGGS[2][0]);
    const young = kinds(s.server, 'turtle');
    expect(young).toHaveLength(3);
    for (const y of young) { expect(y.baby).toBe(true); expect(y.home).toEqual({ x: 6, y: 64, z: 0 }); expect(y.width).toBeCloseTo(0.36); }
    s.server.setDayTime(6000);
    expect(s.run(2400, () => young.every((y) => y.inWater))).toBeLessThan(2400);
    const [y] = young;
    y.growAge = -2;
    s.run(4);
    expect(y.baby).toBe(false);
    expect(s.items().filter((i) => i.item === 'blockbound:turtle_scute')).toEqual([{ item: 'blockbound:turtle_scute', count: 1 }]);
  });

  it('zombies jump on the eggs until they are gone, unless mobs may not grief', () => {
    for (const grief of [true, false]) {
      const s = setup({ night: true });
      s.world.setBlock(8, 64, 0, B.TURTLE_EGGS[2][0]);
      if (!grief) s.server.mobs.griefing = false;
      s.spawn('zombie', 4.5, 64);
      const t = s.run(1500, () => s.world.getBlock(8, 64, 0) === B.AIR);
      if (grief) expect(t).toBeLessThan(1500); else expect(t).toBe(1500);
    }
  });

  it('hatchlings on land are prey to the undead and wild animals, grown turtles are not', () => {
    for (const type of ['zombie', 'skeleton', 'fox', 'ocelot', 'wolf'] as const) {
      const s = setup({ night: true });
      const y = s.spawn('turtle', 12.5, 64), old = s.spawn('turtle', 12.5, 64, 5.5);
      y.setGrowAge(-24000); y.noAi = old.noAi = true;
      const h = s.spawn(type, 7.5, 64);
      let hit = false, wrong = false;
      s.run(900, () => { hit ||= h.target === `mob:${y.id}`; wrong ||= h.target === `mob:${old.id}`; return hit; });
      expect([type, hit, wrong]).toEqual([type, true, false]);
    }
  });

  it('keeps its home and eggs in a save, and five scutes make a shell to breathe with', () => {
    const s = setup();
    const m = s.spawn('turtle', 3.5, 64);
    m.home = { x: 9, y: 64, z: -4 }; m.pregnant = true;
    const again = s.server.mobs.load(JSON.parse(JSON.stringify(m.save())))!;
    expect(again).toMatchObject({ home: { x: 9, y: 64, z: -4 }, pregnant: true });
    const c = 'blockbound:turtle_scute', o = null;
    expect(craftingResult([c, c, c, c, o, c, o, o, o].map((item) => (item ? { item, count: 1 } : null)), 3)).toMatchObject({ item: 'blockbound:turtle_helmet' });
    expect(spawnsOn('turtle', B.SAND)).toBe(true);
    expect(spawnsOn('turtle', B.GRASS_BLOCK)).toBe(false);
  });
});

describe('axolotls', () => {
  it('hunt fish now and then, and drowned always', () => {
    const s = setup();
    const m = s.spawn('axolotl', -8.5, 58);
    const cod = s.spawn('cod', -11.5, 58);
    expect(s.run(1200, () => cod.dead)).toBeLessThan(1200);
    expect(m.huntWait).toBeGreaterThan(2000);
    const more = s.spawn('cod', m.x - 2, m.y);
    more.noAi = true;
    s.run(200);
    expect(more.health).toBe(more.maxHealth);
    const d = s.spawn('drowned', m.x + 3, m.y);
    d.noAi = true;
    expect(s.run(600, () => d.health < d.maxHealth)).toBeLessThan(600);
  });

  it('play dead when hurt, are left alone and heal', () => {
    const s = setup();
    let tried = 0, played = 0;
    for (let i = 0; i < 60; i++) {
      const m = s.spawn('axolotl', -8.5, 58);
      s.run(1);
      s.server.mobs.hurt(m, 6, PLAYER);
      tried++;
      if (m.playDead) played++;
      s.server.mobs.remove(m);
    }
    expect(played / tried).toBeGreaterThan(0.15);
    expect(played / tried).toBeLessThan(0.55);
    const m = s.spawn('axolotl', -8.5, 58);
    m.health = 5;
    m.setPlayDead(200);
    s.server.mobs.addEffect(m, 'regeneration', 200, 0);
    s.run(3);
    const { x, z } = m;
    expect(m.extra()?.stage).toBe(1);
    expect(s.server.mobs.player(`mob:${m.id}`)?.attackable).toBe(false);
    s.run(150);
    expect(Math.hypot(m.x - x, m.z - z)).toBeLessThan(1.5);
    expect(m.health).toBeGreaterThan(5);
    s.run(60);
    expect(m.playDead).toBe(0);
    expect(m.extra()?.stage).toBeUndefined();
  });

  it('find their way back to water, and dry out after five minutes without', () => {
    const s = setup();
    const m = s.spawn('axolotl', 4.5, 64);
    expect(s.run(1200, () => m.inWater)).toBeLessThan(1200);
    const dry = s.spawn('axolotl', 18.5, 64, 18.5);
    dry.noAi = true;
    dry.air = 5;
    s.run(60);
    expect(dry.health).toBeLessThan(14);
  });

  it('heal the player who finishes what they fight', () => {
    const s = setup({ x: 0.5, z: 0.5 });
    const m = s.spawn('axolotl', -3.5, 62), d = s.spawn('drowned', -5.5, 62);
    m.noAi = d.noAi = true;
    m.target = `mob:${d.id}`;
    s.server.mobs.hurt(d, 100, PLAYER);
    expect(s.p.stats.effects.get('regeneration')).toMatchObject({ duration: 100, amplifier: 0 });
  });

  it('eat the fish and leave the water; young take after a parent, rarely blue', () => {
    const s = setup({ x: 0.5, z: 0.5 });
    const a = s.spawn('axolotl', -1.5, 63), b = s.spawn('axolotl', -2.5, 63);
    a.variant = 'gold'; b.variant = 'cyan'; a.noAi = b.noAi = true;
    s.hold('tropical_fish_bucket');
    expect(s.server.interactEntity(s.p, a.id)).toBe(true);
    expect(s.p.inventory.selectedStack()).toEqual({ item: 'blockbound:water_bucket', count: 1 });
    expect(a.inLove).toBeGreaterThan(0);
    s.server.mobs.feed(b, 'p');
    a.noAi = b.noAi = false;
    expect(s.run(600, () => kinds(s.server, 'axolotl').length === 3)).toBeLessThan(600);
    const child = kinds(s.server, 'axolotl').find((m) => m !== a && m !== b)!;
    expect(child.baby).toBe(true);
    expect(['gold', 'cyan', 'blue']).toContain(child.variant);
  });

  it('go into a bucket with their colour and age, and out again', () => {
    for (const v of AXOLOTL_VARIANTS) for (const age of [-24000, -777, 0, 6000]) {
      const d = bucketData('axolotl', v, age);
      expect([bucketVariant('axolotl', d), bucketAge(d)]).toEqual([v, age]);
    }
    const s = setup({ x: 0.5, z: 0.5 });
    const m = s.spawn('axolotl', -1.5, 63);
    m.noAi = true; m.variant = 'blue'; m.setGrowAge(-5000);
    s.hold('water_bucket');
    expect(s.server.interactEntity(s.p, m.id)).toBe(true);
    expect(s.p.inventory.selectedStack()?.item).toBe('blockbound:axolotl_bucket');
    expect(kinds(s.server, 'axolotl')).toHaveLength(0);
    s.p.inventory.load(JSON.parse(JSON.stringify(s.p.inventory.snapshot())));
    expect(s.server.useItem(s.p, 0, -1.2)).toBe(true);
    const out = kinds(s.server, 'axolotl');
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ variant: 'blue', growAge: -5000, persistent: true });
    expect(s.server.mobs.load(JSON.parse(JSON.stringify(out[0].save())))).toMatchObject({ variant: 'blue' });
  });
});

describe('the sea floor', () => {
  it('grows seagrass that lives in water, is cut with shears and leaves water behind', () => {
    const g = new OverworldGenerator(12345);
    let grass = 0, tall = 0, bad = 0;
    for (let cx = -4; cx < 4; cx++) for (let cz = -4; cz < 4; cz++) {
      const secs = g.generate(cx * 7, cz * 7).sections;
      const at = (i: number, y: number) => secs[(y >> 4) + SECTION_ZERO]?.[((y & 15) << 8) | i] ?? 0;
      for (let y = 20; y < 70; y++) for (let i = 0; i < 256; i++) {
        const id = at(i, y);
        if (id === B.SEAGRASS) { grass++; if (!B.IS_OPAQUE[at(i, y - 1)]) bad++; }
        if (id === B.TALL_SEAGRASS) { tall++; if (at(i, y + 1) !== B.TALL_SEAGRASS_UPPER) bad++; }
      }
    }
    expect(grass).toBeGreaterThan(50);
    expect(tall).toBeGreaterThan(20);
    expect(bad).toBe(0);
    expect(lootFor(B.TALL_SEAGRASS, 'blockbound:shears', () => 0)).toEqual([{ item: 'blockbound:seagrass', count: 2 }]);
    expect(lootFor(B.SEAGRASS, null, () => 0)).toEqual([]);
    const s = setup();
    s.world.setBlock(-5, 54, 0, B.SEAGRASS);
    s.world.setBlock(-5, 53, 0, B.WATER); // the ground goes
    s.run(5);
    expect(s.world.getBlock(-5, 54, 0)).toBe(B.WATER);
  }, 20_000);

  it('models build within the bones there are', () => {
    for (const d of [TURTLE, ...AXOLOTL_VARIANTS.map(axolotlModel)]) {
      const m = buildModel(d);
      expect(m.index.has('head')).toBe(true);
      expect(m.parts.length).toBeLessThanOrEqual(24);
    }
    expect(MOBS.turtle.leashable).toBe(false);
  });
});
