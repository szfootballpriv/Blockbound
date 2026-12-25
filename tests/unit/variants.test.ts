import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import { MOBS, MOB_CONVERTING, familyOf } from '../../src/mobs/defs';
import { monstersOf } from '../../src/server/mobs/spawner';
import { PlayerStats } from '../../src/server/PlayerStats';
import { createPhysicsState, tickPhysics } from '../../src/player/physics';
import type { Mob } from '../../src/server/mobs/Mob';
import * as B from '../../src/world/blocks';
import { SEA_LEVEL } from '../../src/world/constants';
import { Arrow } from '../../src/server/arrows';
import { flatWorld } from './helpers';

function setup(difficulty: 'easy' | 'normal' | 'hard' = 'normal', ground = 64) {
  const world = flatWorld(2, ground);
  const server = new GameServer(world, { seed: 5, spawn: { x: 0.5, y: ground, z: 0.5 } });
  server.mobs.spawning = false;
  server.setDifficulty(difficulty);
  const p: ServerPlayer = createServerPlayer({ id: 'p', x: 0.5, y: ground, z: 0.5, gameMode: 'survival', send: () => {} });
  p.onGround = true;
  server.addPlayer(p);
  return { world, server, p };
}
const ticks = (s: GameServer, n: number) => { for (let i = 0; i < n; i++) s.tick(); };
const STONE = B.blockIdByName('blockbound:stone');

/** A walled pool, 3 x 3 and `depth` deep of still water, its floor at y (the ground of a flat world). */
function pool(world: ReturnType<typeof flatWorld>, cx: number, cz: number, y: number, depth: number): void {
  for (let x = cx - 2; x <= cx + 2; x++) for (let z = cz - 2; z <= cz + 2; z++) for (let yy = y; yy < y + depth + 1; yy++) {
    const wall = Math.abs(x - cx) === 2 || Math.abs(z - cz) === 2;
    world.setBlock(x, yy, z, wall ? STONE : yy < y + depth ? B.WATER : B.AIR);
  }
}

describe('variant definitions', () => {
  it('each belongs to its family, with vanilla stats', () => {
    expect([familyOf('husk'), familyOf('drowned'), familyOf('stray'), familyOf('cave_spider')]).toEqual(['zombie', 'zombie', 'skeleton', 'spider']);
    expect(familyOf('pig')).toBe('pig');
    expect(MOBS.husk.sunBurns).toBe(false);
    expect(MOBS.drowned.sunBurns).toBe(true);
    expect(MOBS.drowned.swims).toBe(true);
    expect(MOBS.stray.maxHealth).toBe(15); // (vanilla 20: weaker, as players asked)
    expect(MOBS.cave_spider.maxHealth).toBe(12);
    expect([MOBS.cave_spider.width, MOBS.cave_spider.height]).toEqual([0.7, 0.5]);
    expect(MOBS.cave_spider.scale).toBe(0.7);
    expect(MOBS.husk.scale).toBe(1.0625);
  });
});

describe('variant spawning', () => {
  it('drowned spawn with nothing and never break doors; cave spiders get no effects or riders; strays a bow', () => {
    const { server } = setup('hard');
    (server.mobs as unknown as { host: { localDifficulty: () => number } }).host.localDifficulty = () => 6.75;
    let armor = 0, weapons = 0, doors = 0, effects = 0, riders = 0, babies = 0;
    for (let i = 0; i < 2000; i++) {
      const d = server.mobs.spawnFinalized('drowned', 0.5, 64, 0.5 + (i % 5), 0, 'natural');
      if (d.equipment.head || d.equipment.chest || d.equipment.legs || d.equipment.feet) armor++;
      if (d.held) weapons++;
      if (d.canBreakDoors) doors++;
      if (d.baby) babies++;
      if (d.vehicle) server.mobs.remove(d.vehicle);
      server.mobs.remove(d);
      const c = server.mobs.spawnFinalized('cave_spider', 0.5, 64, 0.5, 0, 'natural');
      if (c.effects.size) effects++;
      if (c.passengers.length) riders++;
      server.mobs.remove(c);
    }
    expect([armor, weapons, doors, effects, riders]).toEqual([0, 0, 0, 0, 0]);
    // Still a zombie otherwise: 5% babies.
    expect(babies).toBeGreaterThan(50);
    expect(server.mobs.spawnFinalized('stray', 0.5, 64, 0.5, 0, 'natural').held).toBe('blockbound:bow');
  });

  it('biome tables: husks in the desert, strays on snowy plains, drowned in rivers and oceans one at a time', () => {
    const weight = (biome: string, type: string) => monstersOf(biome).find((e) => e[0] === type)?.[1] ?? 0;
    expect([weight('desert', 'husk'), weight('desert', 'zombie')]).toEqual([80, 19]);
    expect([weight('snowy_plains', 'stray'), weight('snowy_plains', 'skeleton')]).toEqual([80, 20]);
    expect(weight('river', 'drowned')).toBe(100);
    expect(weight('frozen_river', 'drowned')).toBe(1);
    expect(weight('deep_ocean', 'drowned')).toBe(5);
    expect(monstersOf('deep_ocean').find((e) => e[0] === 'drowned')![2]).toBe(1);
    expect(weight('plains', 'drowned') + weight('plains', 'husk') + weight('plains', 'stray')).toBe(0);
  });

  it('husks and strays need the open sky; zombies do not', () => {
    const { world, server } = setup();
    server.setDayTime(18000);
    // A stone roof over (8, 64, 8).
    for (let x = 6; x <= 10; x++) for (let z = 6; z <= 10; z++) world.setBlock(x, 67, z, STONE);
    const tries = (type: 'husk' | 'stray' | 'zombie', x: number, z: number) => {
      let n = 0;
      for (let i = 0; i < 400; i++) if (server.mobs.spawner.canSpawnAt(type, x, 64, z)) n++;
      return n;
    };
    expect(tries('zombie', 8, 8)).toBeGreaterThan(0);
    expect(tries('husk', 8, 8)).toBe(0);
    expect(tries('stray', 8, 8)).toBe(0);
    expect(tries('husk', -8, -8)).toBeGreaterThan(0);
    expect(tries('stray', -8, -8)).toBeGreaterThan(0);
  });

  it('drowned spawn only in water over water: 1 in 40 more than 5 below sea level, none on land', () => {
    const { world, server } = setup('normal', 40);
    server.setDayTime(18000);
    for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) for (let y = 40; y <= SEA_LEVEL; y++) world.setBlock(x, y, z, B.WATER);
    const tries = (y: number, n = 4000) => {
      let k = 0;
      for (let i = 0; i < n; i++) if (server.mobs.spawner.canSpawnAt('drowned', 4, y, 4)) k++;
      return k;
    };
    const deep = tries(45);
    expect(deep).toBeGreaterThan(20);
    expect(deep).toBeLessThan(200); // about 1 in 40 of those dark enough
    expect(tries(SEA_LEVEL - 3)).toBe(0); // too shallow outside a river
    // On land, never.
    const { server: land } = setup();
    land.setDayTime(18000);
    let k = 0;
    for (let i = 0; i < 2000; i++) if (land.mobs.spawner.canSpawnAt('drowned', 4, 64, 4)) k++;
    expect(k).toBe(0);
  });
});

describe('variant attacks', () => {
  const hit = (type: 'husk' | 'cave_spider' | 'zombie', difficulty: 'easy' | 'normal' | 'hard', held?: string) => {
    const { server, p } = setup(difficulty);
    (server.mobs as unknown as { host: { localDifficulty: () => number } }).host.localDifficulty = () => 3.2;
    const m = server.mobs.spawn(type, 1.5, 64, 0.5);
    if (held) m.setEquip('mainhand', { item: held, count: 1 });
    expect(server.mobs.attack(m, server.mobs.player('p')!)).toBe(true);
    return p.stats.effects;
  };

  it('a bare-handed husk leaves you hungry for 140 ticks a level of local difficulty', () => {
    expect(hit('husk', 'normal').get('hunger')?.duration).toBe(140 * 3);
    expect(hit('husk', 'normal', 'blockbound:iron_sword').has('hunger')).toBe(false);
    expect(hit('zombie', 'normal').has('hunger')).toBe(false);
  });

  it('a cave spider poisons for 7 seconds on Normal, 15 on Hard, not on Easy', () => {
    expect(hit('cave_spider', 'normal').get('poison')?.duration).toBe(140);
    expect(hit('cave_spider', 'hard').get('poison')?.duration).toBe(300);
    expect(hit('cave_spider', 'easy').has('poison')).toBe(false);
  });

  it('a stray’s arrow slows you for 30 seconds, which slows your walking', () => {
    const { server, p } = setup();
    server.setDayTime(18000);
    const s = server.mobs.spawn('stray', 8.5, 64, 0.5);
    s.target = 'p';
    for (let i = 0; i < 400 && !p.stats.effects.has('slowness'); i++) server.tick();
    const e = p.stats.effects.get('slowness');
    expect(e).toBeDefined();
    expect(e!.duration).toBeGreaterThan(590);
    expect(p.stats.snapshot().speed).toBeCloseTo(0.85);
  });

  it('a stray’s arrow keeps its effect through a save', () => {
    const { server } = setup();
    const a = server.entities.spawnArrow(0, 70, 0);
    a.effect = { id: 'slowness', duration: 600 };
    const back = Arrow.load(9, a.save())!;
    expect(back.effect).toEqual({ id: 'slowness', duration: 600 });
  });
});

describe('player speed from effects', () => {
  it('speed +20% and slowness -15% a level, multiplied (vanilla ADD_MULTIPLIED_TOTAL)', () => {
    const st = new PlayerStats();
    expect(st.speedFactor()).toBe(1);
    st.addEffect('slowness', 100, 0);
    expect(st.speedFactor()).toBeCloseTo(0.85);
    st.addEffect('speed', 100, 1);
    expect(st.speedFactor()).toBeCloseTo(1.4 * 0.85);
  });

  it('client physics walks slower when slowed', () => {
    const world = flatWorld(1, 64);
    const run = (speed?: number) => {
      const s = createPhysicsState(0.5, 64, 0.5);
      s.onGround = true;
      for (let i = 0; i < 40; i++) tickPhysics(s, { forward: 1, strafe: 0, jump: false, descend: false, sprint: false, yaw: 0, speed }, world);
      return 0.5 - s.z;
    };
    const normal = run(), slow = run(0.85);
    expect(slow / normal).toBeCloseTo(0.85, 2);
  });
});

describe('conversions', () => {
  const drown = (type: 'zombie' | 'husk' | 'drowned') => {
    const { world, server } = setup();
    server.setDayTime(18000);
    pool(world, 0, 6, 64, 3);
    const m = server.mobs.spawn(type, 0.5, 64, 6.5);
    m.setEquip('mainhand', { item: 'blockbound:iron_shovel', count: 1 });
    m.setEquip('head', { item: 'blockbound:leather_helmet', count: 1 });
    m.dropChances.head = 2;
    m.persistent = true;
    return { server, m };
  };
  const converted = (server: GameServer, from: Mob) => [...server.mobs.mobs.values()].find((x) => x !== from && x.type !== from.type && x.alive);

  it('a zombie under water for 30 seconds shakes for 15, then is a drowned with its things', () => {
    const { server, m } = drown('zombie');
    ticks(server, 599);
    expect(m.conversionTime).toBe(-1);
    ticks(server, 2);
    expect(m.conversionTime).toBeGreaterThan(290);
    expect(m.flags & MOB_CONVERTING).toBeTruthy();
    // It survives a save while converting.
    const back = server.mobs.load(m.save())!;
    expect(back.conversionTime).toBe(m.conversionTime);
    server.mobs.remove(back);
    ticks(server, 300);
    expect(m.removed).toBe(true);
    const d = converted(server, m)!;
    expect(d.type).toBe('drowned');
    expect(d.held).toBe('blockbound:iron_shovel');
    expect(d.equipment.head?.item).toBe('blockbound:leather_helmet');
    expect(d.dropChances.head).toBe(2);
    expect(d.persistent).toBe(true);
    expect(d.canBreakDoors).toBe(false);
  });

  it('a husk becomes a zombie; a drowned never converts', () => {
    const h = drown('husk');
    ticks(h.server, 905);
    expect(converted(h.server, h.m)?.type).toBe('zombie');
    const d = drown('drowned');
    ticks(d.server, 905);
    expect(d.m.alive).toBe(true);
    expect(d.m.conversionTime).toBe(-1);
  });

  it('leaving the water resets the count', () => {
    const { server, m } = drown('zombie');
    ticks(server, 500);
    m.x = 6.5; m.z = 0.5; m.y = 64;
    ticks(server, 2);
    expect(m.inWaterTime).toBe(-1);
  });
});

describe('variant loot', () => {
  const tally = (type: 'drowned' | 'stray' | 'cave_spider' | 'husk', n = 3000) => {
    const { server } = setup();
    const m = server.mobs.spawn(type, 0.5, 64, 0.5);
    const out = new Map<string, number>();
    for (let i = 0; i < n; i++) for (const s of server.mobs.loot(m, true)) out.set(s.item, (out.get(s.item) ?? 0) + s.count);
    return out;
  };
  it('drowned: rotten flesh and 11% a copper ingot', () => {
    const t = tally('drowned');
    expect(t.get('blockbound:rotten_flesh')! / 3000).toBeGreaterThan(0.85);
    expect(t.get('blockbound:copper_ingot')! / 3000).toBeGreaterThan(0.08);
    expect(t.get('blockbound:copper_ingot')! / 3000).toBeLessThan(0.14);
  });
  it('strays drop arrows and bones; cave spiders string and eyes; husks flesh', () => {
    const s = tally('stray', 500);
    expect(s.has('blockbound:arrow') && s.has('blockbound:bone')).toBe(true);
    const c = tally('cave_spider', 500);
    expect(c.has('blockbound:string') && c.has('blockbound:spider_eye')).toBe(true);
    expect(tally('husk', 200).has('blockbound:rotten_flesh')).toBe(true);
  });
});

describe('drowned behaviour', () => {
  it('by day ignores a player on land, and heads for water', () => {
    const { world, server } = setup();
    server.setDayTime(1000);
    // A pond sunk into the ground beside it.
    for (let x = 5; x <= 8; x++) for (let z = -2; z <= 2; z++) for (let y = 62; y <= 63; y++) world.setBlock(x, y, z, B.WATER);
    const d = server.mobs.spawn('drowned', 0.5, 64, 3.5);
    let targeted = false;
    for (let i = 0; i < 400; i++) { server.tick(); if (d.target) targeted = true; if (d.inWater) break; }
    expect(targeted).toBe(false);
    expect(d.inWater).toBe(true);
  });

  it('at night it hunts players on land too', () => {
    const { server } = setup();
    server.setDayTime(18000);
    const d = server.mobs.spawn('drowned', 6.5, 64, 0.5);
    for (let i = 0; i < 200 && !d.target; i++) server.tick();
    expect(d.target).toBe('p');
  });

  it('swims up after a target in the water above it', () => {
    const { world, server, p } = setup('normal', 50);
    server.setDayTime(1000);
    for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) for (let y = 50; y <= SEA_LEVEL; y++) world.setBlock(x, y, z, B.WATER);
    p.x = 3.5; p.y = 58; p.z = 0.5;
    p.onGround = false;
    const d = server.mobs.spawn('drowned', 0.5, 50, 0.5);
    d.target = 'p';
    ticks(server, 2);
    expect(d.wantsToSwim).toBe(true);
    let top = d.y;
    for (let i = 0; i < 100; i++) { server.tick(); p.y = 58; top = Math.max(top, d.y); }
    expect(top).toBeGreaterThan(54);
  });
});
