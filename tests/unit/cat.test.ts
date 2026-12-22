import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { CAT_VARIANTS, MOB_CROUCHING, MOB_LYING, catVariantFor, itemActsOnMob } from '../../src/mobs/defs';
import { CAT_GIFTS } from '../../src/server/mobs/cat';
import { babyInGroup, monstersOf, spawnsOn } from '../../src/server/mobs/spawner';
import { buildModel } from '../../src/engine/mobs/model';
import { catModel } from '../../src/engine/mobs/cat';
import { flatWorld } from './helpers';

const FISH = 'blockbound:cod';
function setup(o: { x?: number; gameMode?: 'survival' | 'creative'; seed?: number } = {}) {
  const world = flatWorld(3, 64);
  const server = new GameServer(world, { seed: o.seed ?? 11, spawn: { x: 40, y: 64, z: 40 } });
  server.mobs.spawning = false;
  server.setDayTime(6000);
  const p = createServerPlayer({ id: 'p', x: o.x ?? 44, y: 64, z: 0.5, gameMode: o.gameMode ?? 'survival', send: () => {} });
  p.onGround = true;
  server.addPlayer(p);
  return { world, server, p };
}
const ticks = (s: GameServer, n: number, each?: () => void) => { for (let i = 0; i < n; i++) { s.tick(); each?.(); } };
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const id = (n: string) => B.BLOCKS.find((b) => b.name === `blockbound:${n}`)!.id;
const hold = (p: ReturnType<typeof setup>['p'], item: string, count = 1) => { p.inventory.slots[p.inventory.selected] = { item, count }; };

describe('shy', () => {
  it('both keep away from players, but come creeping to one who stands still with fish', () => {
    for (const type of ['cat', 'ocelot'] as const) {
      const a = setup({ x: 7.5 });
      const m = a.server.mobs.spawn(type, 0.5, 64, 0.5);
      ticks(a.server, 120);
      expect(dist(m, a.p)).toBeGreaterThan(9);

      const b = setup({ x: 7.5 });
      hold(b.p, FISH);
      const n = b.server.mobs.spawn(type, 0.5, 64, 0.5);
      let crept = false;
      ticks(b.server, 300, () => { if (n.tempted && n.flags & MOB_CROUCHING) crept = true; });
      expect(crept).toBe(true);
      expect(dist(n, b.p)).toBeLessThan(3);
    }
  });

  it('bolt when that player moves or turns suddenly, unless the ocelot trusts them', () => {
    for (const [how, trusting, runs] of [['step', false, true], ['turn', false, true], ['step', true, false]] as const) {
      const { server, p } = setup({ x: 7.5 });
      hold(p, FISH);
      const m = server.mobs.spawn('ocelot', 0.5, 64, 0.5);
      m.trusting = trusting;
      for (let i = 0; i < 300 && dist(m, p) > 4; i++) server.tick();
      expect(m.tempted).toBe(true);
      if (how === 'step') p.x += 0.5; else p.yaw += 1;
      ticks(server, 60);
      if (runs) expect(dist(m, p)).toBeGreaterThan(5);
      else expect(dist(m, p)).toBeLessThan(4);
    }
  });
});

describe('taming', () => {
  it('raw fish tames a cat one time in three; it then sits, stands, wears a collar, heals and breeds', () => {
    const { server } = setup();
    let tries = 0, tamed = 0;
    for (let i = 0; i < 120; i++) {
      const c = server.mobs.spawn('cat', 0.5, 64, 0.5);
      while (!c.tame) { tries++; expect(server.mobs.interactPet(c, 'p', FISH)).toBe('used'); }
      tamed++;
      server.mobs.remove(c);
    }
    expect(tamed / tries).toBeGreaterThan(0.24);
    expect(tamed / tries).toBeLessThan(0.44);
    const m = server.mobs.spawn('cat', 0.5, 64, 0.5);
    expect(server.mobs.interactPet(m, 'p', 'blockbound:bone')).toBe(false);
    server.mobs.tame(m, 'p');
    expect(m.orderedToSit).toBe(true);
    ticks(server, 5);
    expect(m.sitting).toBe(true);
    expect(server.mobs.interactPet(m, 'p', null)).toBe('done');
    expect(m.orderedToSit).toBe(false);
    expect(server.mobs.interactPet(m, 'other', null)).toBe(false);
    expect(server.mobs.interactPet(m, 'p', 'blockbound:blue_dye')).toBe('used');
    expect(m.collar).toBe('blue');
    m.health = 4;
    expect(server.mobs.interactPet(m, 'p', FISH)).toBe('used');
    expect(m.health).toBe(6);
    expect(m.inLove).toBe(0);
    m.health = 10;
    const o = server.mobs.spawn('cat', 1.5, 64, 0.5);
    server.mobs.tame(o, 'p');
    o.orderedToSit = o.sitting = m.sitting = false;
    server.mobs.interactPet(m, 'p', FISH); server.mobs.interactPet(o, 'p', FISH);
    const kit = server.mobs.breed(m, o)!;
    expect(kit.baby && kit.owner === 'p').toBe(true);
    expect([m.variant, o.variant]).toContain(kit.variant);
    const back = server.mobs.load(JSON.parse(JSON.stringify(m.save())))!;
    expect([back.owner, back.collar, back.variant]).toEqual(['p', 'blue', m.variant]);
  });

  it('an ocelot that came for the fish learns to trust, and only then stays for good', () => {
    const { server, p } = setup({ x: 5.5 });
    hold(p, FISH, 64);
    const m = server.mobs.spawn('ocelot', 0.5, 64, 0.5);
    expect(m.persistent).toBe(false);
    expect(server.mobs.interactOcelot(m, p, FISH)).toBe(false); // too far, not following yet
    for (let i = 0; i < 300 && dist(m, p) > 2.6; i++) server.tick();
    for (let i = 0; i < 60 && !m.trusting; i++) server.mobs.interactOcelot(m, p, FISH);
    expect(m.trusting && m.persistent).toBe(true);
    expect(server.mobs.interactOcelot(m, p, FISH)).toBe(false);
    p.inventory.slots[p.inventory.selected] = null;
    ticks(server, 100);
    const back = server.mobs.load(JSON.parse(JSON.stringify(m.save())))!;
    expect(back.trusting && back.persistent).toBe(true);
    const wild = server.mobs.load(JSON.parse(JSON.stringify(server.mobs.spawn('ocelot', 0.5, 64, 0.5).save())))!;
    expect(wild.trusting || wild.persistent).toBe(false);
  });

  it('clients know which items act on them', () => {
    expect(itemActsOnMob(FISH, 'cat')).toBe(true);
    expect(itemActsOnMob(FISH, 'ocelot')).toBe(true);
    expect(itemActsOnMob('blockbound:bone', 'cat')).toBe(false);
    expect(itemActsOnMob('blockbound:bone', 'wolf')).toBe(true);
    expect(itemActsOnMob(null, 'cat', { tame: true, ownedByMe: true })).toBe(true);
  });
});

describe('at home', () => {
  const bed = (world: ReturnType<typeof flatWorld>, x: number, z: number) => {
    // Facing north: the head is north (-z) of the foot.
    world.setBlock(x, 64, z, id('white_bed_foot_north'));
    world.setBlock(x, 64, z - 1, id('white_bed_head_north'));
  };

  it('beds are solid, 9/16 of a block high, so animals stand on them', () => {
    const { world, server } = setup();
    bed(world, -3, 1);
    const m = server.mobs.spawn('pig', -2.5, 67, 1.0);
    m.noAi = true;
    ticks(server, 40);
    expect(m.y).toBeCloseTo(64.5625, 3);
  });

  it('curls up on a bed, but not while told to sit', () => {
    for (const ordered of [false, true]) {
      const { world, server } = setup({ x: 3.5 });
      bed(world, -3, 1);
      const m = server.mobs.spawn('cat', 0.5, 64, 0.5);
      server.mobs.tame(m, 'p');
      m.orderedToSit = ordered;
      let lay = 0;
      ticks(server, 600, () => { if (m.flags & MOB_LYING) lay++; });
      if (ordered) expect(lay).toBe(0);
      else expect(lay).toBeGreaterThan(100);
    }
  });

  it('sits on a lit furnace, not a cold one', () => {
    for (const lit of [true, false]) {
      const { world, server } = setup({ x: 3.5 });
      world.setBlock(-3, 64, 0, B.BLOCKS.find((b) => b.menu === 'furnace' && (b.lightEmission > 0) === lit)!.id);
      const m = server.mobs.spawn('cat', 0.5, 64, 0.5);
      server.mobs.tame(m, 'p');
      m.orderedToSit = false;
      let sat = 0;
      ticks(server, 900, () => { if (m.sitting && m.y > 64.9) sat++; });
      if (lit) expect(sat).toBeGreaterThan(50); else expect(sat).toBe(0);
    }
  });

  it('lies beside its sleeping owner and sometimes leaves one gift in the morning', () => {
    let gifts = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const { world, server, p } = setup({ x: -0.5, seed });
      bed(world, -3, 1);
      const m = server.mobs.spawn('cat', 1.5, 64, 0.5);
      server.mobs.tame(m, 'p');
      m.orderedToSit = false;
      server.setDayTime(14000);
      p.sleeping = { x: -3, y: 64, z: 0 };
      p.sleepTimer = 0;
      p.x = -2.5; p.y = 64.6; p.z = 0.5;
      let lay = false;
      ticks(server, 110, () => { if (m.lying && p.sleeping) lay = true; });
      expect(lay).toBe(true);
      expect(p.sleeping).toBeNull();
      const got = [...server.entities.items.values()].map((e) => e.stack);
      expect(got.length).toBeLessThanOrEqual(1);
      for (const s of got) { expect(CAT_GIFTS).toContain(s.item); expect(s.count).toBe(1); }
      gifts += got.length;
    }
    expect(gifts).toBeGreaterThan(3);
    expect(gifts).toBeLessThan(10);
  });
});

describe('hunting and falling', () => {
  it('a wild cat hunts rabbits, a pet does not, and an ocelot hunts chickens', () => {
    for (const [type, prey, tame, hunts] of [['cat', 'rabbit', false, true], ['cat', 'rabbit', true, false], ['ocelot', 'chicken', false, true]] as const) {
      const { server } = setup();
      const m = server.mobs.spawn(type, 0.5, 64, 0.5);
      if (tame) { server.mobs.tame(m, 'nobody'); m.orderedToSit = false; }
      const v = server.mobs.spawn(prey, 8.5, 64, 0.5);
      v.noAi = true;
      ticks(server, 400);
      expect(v.dead || v.removed).toBe(hunts);
    }
  });

  it('land on their feet', () => {
    const { server } = setup();
    for (const type of ['cat', 'ocelot'] as const) {
      const m = server.mobs.spawn(type, 0.5, 84, 0.5);
      ticks(server, 80);
      expect(m.onGround).toBe(true);
      expect(m.health).toBe(10);
    }
  });
});

describe('kinds', () => {
  it('the all-black cat comes only with a full moon', () => {
    let s = 3; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const seen = (full: boolean) => new Set(Array.from({ length: 2000 }, () => catVariantFor(full, r)));
    expect(seen(true).size).toBe(11);
    expect(seen(false).size).toBe(10);
    expect(seen(false).has('all_black')).toBe(false);
  });

  it('ocelots live in jungles, on grass and leaves, with kittens', () => {
    expect(monstersOf('jungle').some((e) => e[0] === 'ocelot')).toBe(true);
    expect(monstersOf('plains').some((e) => e[0] === 'ocelot')).toBe(false);
    expect(spawnsOn('ocelot', B.JUNGLE_LEAVES) && spawnsOn('ocelot', B.GRASS_BLOCK)).toBe(true);
    expect([0, 1, 2].map((n) => babyInGroup('ocelot', n, () => 0.9))).toEqual([false, true, true]);
  });

  it('every coat shares one texture layout', () => {
    const uv = (c: Parameters<typeof catModel>[0], a: boolean) => [...buildModel(catModel(c, a)).geometry.getAttribute('uv').array];
    const base = uv('ocelot', false);
    for (const c of CAT_VARIANTS) { expect(uv(c, false)).toEqual(base); expect(uv(c, true)).toEqual(base); }
  });
});
