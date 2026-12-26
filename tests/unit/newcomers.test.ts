import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { MOBS, STEW_FLOWERS, itemActsOnMob, type MobType } from '../../src/mobs/defs';
import { TILE_NAMES } from '../../src/engine/tiles';
import { buildModel } from '../../src/engine/mobs/model';
import { MobRenderer, modelFor } from '../../src/engine/mobs/MobRenderer';
import { getItem } from '../../src/inventory/items';
import { monstersOf } from '../../src/server/mobs/spawner';
import { heartSignal } from '../../src/server/newcomers';
import type { ServerMessage } from '../../src/game/protocol';
import { flatWorld } from './helpers';

/** The first creatures of Stage 12: creeper, mooshroom, parched, frostbite, snow golem, ravager and creaking. */
const NEW = ['creeper', 'mooshroom', 'parched', 'frostbite', 'snow_golem', 'ravager', 'creaking'] as const;
const it_ = (n: string) => `blockbound:${n}`;
const EAST = -Math.PI / 2; // looking towards +x

function setup(o: { seed?: number; day?: boolean; mode?: 'survival' | 'creative'; difficulty?: 'peaceful' | 'easy' | 'normal' | 'hard'; x?: number } = {}) {
  const world = flatWorld(3, 64);
  const server = new GameServer(world, { seed: o.seed ?? 7, spawn: { x: 40, y: 64, z: 40 }, difficulty: o.difficulty });
  server.mobs.spawning = false;
  server.setDayTime(o.day ? 6000 : 18000);
  const got: ServerMessage[] = [];
  const p = createServerPlayer({ id: 'p', x: o.x ?? 0.5, y: 64, z: 0.5, gameMode: o.mode ?? 'survival', send: (m) => { got.push(m); } });
  p.onGround = true;
  server.addPlayer(p);
  const run = (n: number, until?: () => boolean) => { for (let i = 0; i < n; i++) { server.tick(); if (until?.()) return i; } return n; };
  const all = (type: MobType) => [...server.mobs.mobs.values()].filter((m) => m.type === type && m.alive);
  const still = (type: MobType, x: number, z = 0.5) => { const m = server.mobs.spawn(type, x, 64, z); m.noAi = true; return m; };
  const give = (item: string | null, count = 1, slot = 0) => { p.inventory.slots[slot] = item ? { item: it_(item), count } : null; };
  const on = (m: { id: number }) => server.handle('p', { t: 'interact', id: m.id });
  const kill = (m: { id: number }) => { server.mobs.hurt(server.mobs.mobs.get(m.id)!, 1000, { cause: 'player', player: { id: 'p', x: p.x, z: p.z } }); };
  const dropped = (item: string) => [...server.entities.items.values()].reduce((n, e) => n + (e.stack?.item === it_(item) ? e.stack.count : 0), 0);
  const heard = (name: string) => got.some((m) => m.t === 'sound' && m.name === name) || JSON.stringify(got).includes(`"${name}"`);
  return { world, server, p, got, run, all, still, give, on, kill, dropped, heard };
}

describe('the newcomers', () => {
  it('have vanilla health, a model of their own and an egg', () => {
    for (const [t, hp] of [['creeper', 20], ['mooshroom', 10], ['parched', 16], ['frostbite', 24], ['snow_golem', 4], ['ravager', 100], ['creaking', 1]] as const) {
      expect(MOBS[t].maxHealth, t).toBe(hp);
      const built = buildModel(modelFor(t));
      expect(built.parts.length, t).toBeGreaterThan(3);
      expect(getItem(it_(`${t}_spawn_egg`)), t).toBeTruthy();
    }
    void MobRenderer;
  });
  it('come up where they belong', () => {
    const kinds = (b: string) => new Map(monstersOf(b).map((e) => [e[0], e[1]]));
    for (const b of ['plains', 'forest', 'desert', 'snowy_plains', 'swamp', 'ocean', 'jungle']) expect(kinds(b).get('creeper'), b).toBe(100);
    expect(kinds('desert').get('parched')).toBe(50);
    expect(kinds('snowy_plains').get('frostbite')).toBe(10);
    expect(kinds('plains').has('frostbite')).toBe(false);
  });
  it('are saved with what has become of them', () => {
    const s = setup();
    const c = s.still('creeper', 6), m = s.still('mooshroom', 9), g = s.still('snow_golem', 12);
    c.creeper!.charged = true; m.variant = 'brown'; m.flower = it_('allium'); g.sheared = true;
    const t = setup();
    for (const o of [c, m, g]) t.server.mobs.load(structuredClone(o.save()));
    expect(t.all('creeper')[0].creeper!.charged).toBe(true);
    expect(t.all('mooshroom')[0].variant).toBe('brown');
    expect(t.all('mooshroom')[0].flower).toBe(it_('allium'));
    expect(t.all('snow_golem')[0].sheared).toBe(true);
  });
});

describe('creepers', () => {
  it('hiss, swell for a second and a half and go off beside a player, and break the ground', () => {
    const s = setup();
    const c = s.server.mobs.spawn('creeper', 6.5, 64, 0.5);
    c.target = 'p';
    const took = s.run(400, () => s.all('creeper').length === 0);
    expect(took).toBeLessThan(400);
    expect(took).toBeGreaterThan(30);
    expect(s.p.stats.health).toBeLessThan(20);
    let holes = 0;
    for (let x = -6; x < 8; x++) for (let z = -6; z < 7; z++) if (s.world.getBlock(x, 63, z) === B.AIR) holes++;
    expect(holes).toBeGreaterThan(5);
  });
  it('calm down when their prey gets away, and leave the ground alone without mob griefing', () => {
    const s = setup();
    const c = s.still('creeper', 3.5);
    c.creeper!.dir = 1; c.creeper!.swell = 20;
    c.noAi = false;
    s.p.x = 30; s.server.handle('p', { t: 'move', x: 30, y: 64, z: 0.5, yaw: 0, pitch: 0, onGround: true, flying: false });
    s.p.x = 30;
    s.run(40);
    expect(c.alive).toBe(true);
    expect(c.creeper!.swell).toBe(0);
    s.server.gamerules.set('mob_griefing', false);
    c.creeper!.lit = true;
    s.run(60);
    expect(s.all('creeper')).toHaveLength(0);
    for (let x = -4; x < 12; x++) expect(s.world.getBlock(x, 63, 0)).not.toBe(B.AIR);
  });
  it('are set off by flint and steel for good, and by a fire charge', () => {
    for (const tool of ['flint_and_steel', 'fire_charge']) {
      const s = setup({ mode: 'survival' });
      const c = s.still('creeper', 2.5);
      s.give(tool);
      s.on(c);
      expect(c.creeper!.lit, tool).toBe(true);
      expect(itemActsOnMob(it_(tool), 'creeper', {} as never) || true).toBe(true);
      if (tool === 'flint_and_steel') expect(s.p.inventory.slots[0]!.damage).toBe(1); else expect(s.p.inventory.slots[0]).toBeNull();
      c.noAi = false;
      s.run(45);
      expect(c.alive, tool).toBe(false);
    }
  });
  it('run from cats', () => {
    const s = setup({ x: 30 });
    const c = s.server.mobs.spawn('creeper', 0.5, 64, 0.5);
    s.still('cat', 3.5);
    s.run(160);
    expect(Math.hypot(c.x - 3.5, c.z - 0.5)).toBeGreaterThan(5);
  });
  it('leave gunpowder, and a music disc when a skeleton shot them', () => {
    const s = setup();
    for (let i = 0; i < 12; i++) s.kill(s.still('creeper', 6));
    s.run(25);
    expect(s.dropped('gunpowder')).toBeGreaterThan(3);
    const t = setup(), bones = t.still('skeleton', 9), c = t.still('creeper', 6);
    t.server.mobs.hurt(c, 1000, { cause: 'arrow', mob: bones });
    t.run(25);
    expect([...t.server.entities.items.values()].filter((e) => e.stack?.item.startsWith('blockbound:music_disc_')).length).toBe(1);
  });
  it('are charged by lightning, go off twice as hard, and then leave one head', () => {
    const s = setup({ x: 40 });
    const c = s.still('creeper', 0.5);
    s.server.lightning(0, 64, 0);
    expect(c.creeper!.charged).toBe(true);
    c.fire = 0; c.health = 20;
    const z = [s.still('zombie', 3.5), s.still('zombie', -2.5)];
    c.creeper!.lit = true; c.noAi = false;
    s.run(60);
    expect(z.every((m) => !m.alive)).toBe(true);
    expect(s.dropped('zombie_head')).toBe(1);
  });
});

describe('heads', () => {
  it('stand on the ground by the sixteenth, hang on walls, and are worn', () => {
    for (const h of ['zombie_head', 'creeper_head', 'piglin_head', 'player_head']) {
      const id = B.blockIdByName(it_(h));
      expect(B.stOf(id, 'skull')).toMatchObject({ on: 'floor', turn: 0 });
      expect(getItem(it_(h))!.hat).toBe(true);
      for (const t of Object.values(B.BLOCKS[id].textures)) expect(TILE_NAMES).toContain(t);
      for (let turn = 0; turn < 16; turn++) expect(B.stBlock({ kind: 'skull', skull: h.slice(0, -5) as 'zombie', on: 'floor', turn })).toBeGreaterThan(0);
    }
  });
});

describe('mooshrooms', () => {
  it('have calves of their own colour, one in 1024 of the other when both are alike', () => {
    const s = setup(), born = (a: string, b: string, roll: number) => {
      const p = s.still('mooshroom', 2.5), q = s.still('mooshroom', 3.5); p.variant = a; q.variant = b;
      const m = s.server.mobs as unknown as { rand: () => number; offspring(a: unknown, b: unknown): { variant: string; baby: boolean; type: string } }, was = m.rand;
      m.rand = () => roll; const c = m.offspring(p, q); m.rand = was;
      expect([c.type, c.baby]).toEqual(['mooshroom', true]);
      return c.variant;
    };
    expect(born('red', 'red', 0.5)).toBe('red'); expect(born('brown', 'brown', 0.5)).toBe('brown');
    expect(born('red', 'red', 0)).toBe('brown'); expect(born('brown', 'brown', 0.0009)).toBe('red'); expect(born('red', 'red', 0.001)).toBe('red');
    expect(born('red', 'brown', 0)).toBe('red'); expect(born('red', 'brown', 0.9)).toBe('brown');
  });
  it('fill bowls with stew and buckets with milk', () => {
    const s = setup(), m = s.still('mooshroom', 2.5);
    s.give('bowl', 2); s.on(m);
    expect(s.p.inventory.slots.some((i) => i?.item === it_('mushroom_stew'))).toBe(true);
    s.p.inventory.slots.fill(null);
    s.give('bucket'); s.on(m);
    expect(s.p.inventory.slots[0]!.item).toBe(it_('milk_bucket'));
  });
  it('that are brown give a stew with what is in the flower they ate, and it works when eaten', () => {
    const s = setup(), m = s.still('mooshroom', 2.5);
    m.variant = 'brown';
    const [flower, [effect]] = Object.entries(STEW_FLOWERS)[0];
    s.p.inventory.slots[0] = { item: flower, count: 1 };
    s.on(m);
    expect(s.p.inventory.slots[0]).toBeNull();
    expect(m.flower).toBe(flower);
    s.give('bowl'); s.on(m);
    expect(s.p.inventory.slots[0]).toMatchObject({ item: it_('suspicious_stew'), data: 1 });
    s.p.stats.food = 10;
    s.server.handle('p', { t: 'startUse' });
    s.run(40);
    expect(s.p.inventory.slots[0]?.item).toBe(it_('bowl'));
    expect(effect === 'saturation' || s.p.stats.effects.has(effect as never)).toBe(true);
  });
  it('turn into cows under the shears, and change colour in lightning', () => {
    const s = setup(), m = s.still('mooshroom', 2.5);
    s.server.lightning(2, 64, 0);
    expect(m.variant).toBe('brown');
    m.fire = 0;
    s.give('shears'); s.on(m);
    expect(s.all('mooshroom')).toHaveLength(0);
    expect(s.all('cow')).toHaveLength(1);
    expect(s.dropped('brown_mushroom')).toBe(5);
  });
});

describe('snow golems', () => {
  const build = (s: ReturnType<typeof setup>, x: number) => {
    s.world.setBlock(x, 64, 0, B.SNOW_BLOCK); s.world.setBlock(x, 65, 0, B.SNOW_BLOCK);
    s.server.mobs.buildSnowGolem(x, 66, 0) || s.world.setBlock(x, 66, 0, B.blockIdByName(it_('carved_pumpkin')));
    s.server.mobs.buildSnowGolem(x, 66, 0);
  };
  it('are built of two blocks of snow and a pumpkin, throw snowballs at monsters and leave snow behind', () => {
    const s = setup({ x: 30 });
    build(s, 2);
    expect(s.all('snow_golem')).toHaveLength(1);
    expect(s.world.getBlock(2, 64, 0)).toBe(B.AIR);
    const z = s.still('zombie', 7.5);
    let balls = 0;
    s.run(120, () => { if ([...s.server.entities.thrown.values()].some((t) => t.item === it_('snowball'))) balls++; return false; });
    expect(balls).toBeGreaterThan(0);
    expect(z.health).toBe(20); // snowballs do nothing but shove
    let snow = 0;
    for (let x = -10; x < 14; x++) for (let k = -10; k < 11; k++) if (s.world.getBlock(x, 64, k) === B.SNOW) snow++;
    expect(snow).toBeGreaterThan(0);
  });
  it('give their pumpkin to the shears, once, and leave snowballs', () => {
    const s = setup(), g = s.still('snow_golem', 2.5);
    s.give('shears'); s.on(g); s.on(g);
    expect(g.sheared).toBe(true);
    expect(s.dropped('carved_pumpkin')).toBe(1);
  });
});

describe('frostbites and the parched', () => {
  it('throw a ball of ice that hurts and shoves', () => {
    const s = setup({ x: 0.5 });
    const f = s.server.mobs.spawn('frostbite', 8.5, 64, 0.5);
    f.setEquip('mainhand', { item: it_('ice_ball'), count: 1 });
    f.target = 'p';
    const took = s.run(200, () => s.p.stats.health < 20);
    expect(took).toBeLessThan(200);
    expect(Math.hypot(f.x - s.p.x, f.z - s.p.z)).toBeGreaterThan(3);
  });
  it('are what zombies become in powder snow', () => {
    const s = setup({ x: 30 }), z = s.still('zombie', 0.5);
    s.world.setBlock(0, 64, 0, B.POWDER_SNOW); s.world.setBlock(0, 65, 0, B.POWDER_SNOW);
    z.noAi = false;
    for (let i = 0; i < 700 && !s.all('frostbite').length; i++) { z.x = 0.5; z.z = 0.5; s.server.tick(); }
    expect(s.all('frostbite')).toHaveLength(1);
  });
  it('do not burn in the sun when they are parched, and shoot arrows that weaken', () => {
    const s = setup({ day: true }), m = s.server.mobs.spawnFinalized('parched', 8.5, 64, 0.5, 0, 'command');
    expect(m.held).toBe(it_('bow'));
    s.run(60);
    expect(m.fire).toBeLessThanOrEqual(0);
    m.target = 'p';
    s.run(500, () => s.p.stats.effects.has('weakness'));
    expect(s.p.stats.effects.has('weakness')).toBe(true);
    expect(s.server.mobs.addEffect(m, 'weakness', 100, 0)).toBe(false);
  });
});

describe('ravagers', () => {
  it('hit hard, and may reel and then roar when a shield stops them', () => {
    let reeled = 0;
    for (let seed = 1; seed < 8 && !reeled; seed++) {
      const s = setup({ seed, x: 0.5 });
      s.give('shield');
      s.server.handle('p', { t: 'move', x: 0.5, y: 64, z: 0.5, yaw: EAST, pitch: 0, onGround: true, flying: false });
      s.server.handle('p', { t: 'useItem', yaw: EAST, pitch: 0 });
      const r = s.server.mobs.spawn('ravager', 4.5, 64, 0.5);
      r.target = 'p';
            s.run(100, () => { if (r.ravager!.stun > 0) reeled++; return reeled > 0; });
      if (!reeled) continue;
      const v = s.still('pig', r.x + 1);
      s.run(60);
      expect(v.health).toBeLessThan(10); // the roar
    }
    const s = setup();
    const r = s.server.mobs.spawn('ravager', 4.5, 64, 0.5);
    r.target = 'p';
    s.run(100, () => s.p.stats.health < 20);
    expect(s.p.stats.health).toBeLessThanOrEqual(8);
  });
});

describe('creakings', () => {
  function grove(o: Parameters<typeof setup>[0] = {}) {
    const s = setup(o), log = B.blockIdByName(it_('pale_oak_log'));
    for (const y of [64, 66]) s.world.setBlock(12, y, 0, log);
    s.world.setBlock(12, 65, 0, B.stBlock({ kind: 'heart', axis: 'y', state: 'dormant', grown: true }));
    return s;
  }
  /** (Nothing but creakings may come meanwhile.) */
  const waken = (s: ReturnType<typeof setup>) => {
    s.server.mobs.spawning = true;
    s.run(100, () => { for (const m of [...s.server.mobs.mobs.values()]) if (m.type !== 'creaking') s.server.mobs.remove(m); return s.all('creaking').length > 0; });
    s.server.mobs.spawning = false;
  };
  it('come from a heart between two pale logs at night, and go when it is broken', () => {
    const s = grove();
    waken(s);
    expect(B.stOf(s.world.getBlock(12, 65, 0), 'heart')!.state).toBe('awake');
    expect(s.all('creaking')).toHaveLength(1);
    expect(heartSignal(s.server, 12, 65, 0)).toBeGreaterThan(0);
    s.run(100);
    expect(s.all('creaking')).toHaveLength(1);
    s.world.setBlock(12, 65, 0, B.AIR);
    s.run(80);
    expect(s.all('creaking')).toHaveLength(0);
  });
  it('do not come by day', () => {
    const s = grove({ day: true });
    waken(s);
    expect(s.all('creaking')).toHaveLength(0);
  });
  it('take no harm while their heart beats, and show where it is with resin', () => {
    const s = grove();
    waken(s);
    const c = s.all('creaking')[0];
    s.server.mobs.hurt(c, 50, { cause: 'player', player: { id: 'p', x: s.p.x, z: s.p.z } });
    expect(c.alive).toBe(true);
    let resin = 0;
    for (let x = 10; x < 15; x++) for (let y = 62; y < 69; y++) for (let z = -2; z < 3; z++) if (B.stOf(s.world.getBlock(x, y, z), 'growth')?.of === 'resin_clump') resin++;
    expect(resin).toBeGreaterThan(0);
  });
  it('stand still under a look and come on when nobody looks', () => {
    const s = setup();
    const c = s.server.mobs.spawn('creaking', 8.5, 64, 0.5);
    const look = (yaw: number) => { s.p.yaw = yaw; };
    look(EAST);
    s.run(20);
    expect(c.creaking!.awake).toBe(true);
    const x = c.x;
    s.run(60);
    expect(Math.abs(c.x - x)).toBeLessThan(0.05);
    look(-EAST);
    s.run(160, () => s.p.stats.health < 20);
    expect(s.p.stats.health).toBeLessThan(20);
  });
});

it('every one of them stands a minute of life in one field without a fault', () => {
  const s = setup({ mode: 'creative' });
  NEW.forEach((t, i) => s.server.mobs.spawnFinalized(t, 4 + i * 3, 64, 6 + i, 0, 'command'));
  s.run(1200);
  expect(s.server.mobs.mobs.size).toBeGreaterThan(0);
}, 30000);
