import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { buildModel } from '../../src/engine/mobs/model';
import { COD, DOLPHIN, PUFFERFISH, SALMON, squidModel, tropicalFishModel } from '../../src/engine/mobs/water';
import { COMMON_TROPICAL, MOBS, MOB_POUNCING, MOB_TYPES, TROPICAL_PATTERNS, bucketData, bucketVariant, itemActsOnMob, randomTropical, sizeFactor, tropicalFish, type MobType } from '../../src/mobs/defs';
import { NaturalSpawner, waterLife } from '../../src/server/mobs/spawner';
import { craftingResult } from '../../src/inventory/recipes';
import { createPhysicsState, tickPhysics } from '../../src/player/physics';
import { flatWorld } from './helpers';

/** A round-cornered sea 10 deep and 21 across, its floor at 54, with the player on the shore. */
function setup(o: { x?: number; y?: number; z?: number; mode?: 'survival' | 'creative'; dry?: boolean } = {}) {
  const world = flatWorld(3, 64);
  const sent: { t: string; e?: string }[] = [];
  const server = new GameServer(world, { seed: 5, spawn: { x: 40, y: 64, z: 40 } });
  server.mobs.spawning = false;
  server.setDayTime(6000);
  if (!o.dry) for (let x = -10; x <= 10; x++) for (let z = -10; z <= 10; z++) for (let y = 54; y < 64; y++) world.setBlock(x, y, z, B.WATER);
  const p = createServerPlayer({ id: 'p', x: o.x ?? 44.5, y: o.y ?? 64, z: o.z ?? 44.5, gameMode: o.mode ?? 'survival', send: (m) => sent.push(m as never) });
  p.onGround = true;
  server.addPlayer(p);
  const spawn = (type: MobType, x = 0.5, y = 59, z = 0.5) => { const m = server.mobs.spawn(type, x, y, z); m.persistent = true; return m; };
  const run = (n: number, each?: (i: number) => void) => { for (let i = 0; i < n; i++) { server.tick(); each?.(i); } };
  const hold = (item: string, n = 1) => p.inventory.setSlot(p.inventory.selected, { item: `blockbound:${item}`, count: n });
  const items = () => [...server.entities.all()].filter((e) => 'stack' in e).map((e) => (e as unknown as { stack: { item: string; count: number } }).stack);
  return { world, server, p, sent, spawn, run, hold, items };
}
const kinds = (s: GameServer, type: string) => [...s.mobs.mobs.values()].filter((m) => m.type === type && !m.removed);
const PLAYER = { cause: 'player', player: { id: 'p', x: 0.5, z: 0.5 } } as const;
/** How far a player gets under water in two seconds. */
function swim(grace: boolean): number {
  const world = flatWorld(3, 64);
  for (let x = -2; x <= 2; x++) for (let z = -40; z <= 2; z++) for (let y = 54; y < 64; y++) world.setBlock(x, y, z, B.WATER);
  const s = createPhysicsState(0.5, 58, 0.5);
  for (let i = 0; i < 40; i++) tickPhysics(s, { forward: 1, strafe: 0, jump: false, descend: false, sprint: false, yaw: 0, grace }, world);
  return 0.5 - s.z;
}
const FISH = ['cod', 'salmon', 'tropical_fish', 'pufferfish'] as const;

describe('fish', () => {
  it('swim about in the water without drowning or leaving it', () => {
    const s = setup();
    const all = FISH.map((t, i) => s.spawn(t, i * 2 - 3, 59, 0));
    const from = all.map((m) => [m.x, m.y, m.z]);
    const far = all.map(() => 0);
    s.run(1200, () => all.forEach((m, i) => { far[i] = Math.max(far[i], Math.hypot(m.x - from[i][0], m.y - from[i][1], m.z - from[i][2])); expect(m.y).toBeLessThan(65); }));
    for (const f of far) expect(f).toBeGreaterThan(3);
    for (const m of all) { expect(m.health).toBe(3); expect(m.inWater).toBe(true); }
  });

  it('school behind a leader, and salmon in smaller schools', () => {
    const s = setup();
    const cod = Array.from({ length: 10 }, (_, i) => s.spawn('cod', (i % 4) - 1.5, 58 + Math.floor(i / 4), 0));
    const salmon = Array.from({ length: 7 }, (_, i) => s.spawn('salmon', (i % 4) - 1.5, 57, 3));
    let most = 0, mostSalmon = 0;
    s.run(900, () => { most = Math.max(most, ...cod.map((m) => m.school)); mostSalmon = Math.max(mostSalmon, ...salmon.map((m) => m.school)); });
    expect(most).toBeGreaterThan(3);
    expect(most).toBeLessThanOrEqual(8);
    expect(mostSalmon).toBeGreaterThan(1);
    expect(mostSalmon).toBeLessThanOrEqual(5);
    // The count a leader keeps is the truth, and no one follows a follower or one of another kind.
    for (const l of [...cod, ...salmon]) expect(l.school).toBe(1 + [...cod, ...salmon].filter((m) => m.leader === l).length);
    for (const m of [...cod, ...salmon]) if (m.leader) { expect(m.leader.type).toBe(m.type); expect(m.leader.leader).toBeNull(); }
    // The school breaks up with its leader.
    const lead = cod.find((m) => m.school > 1);
    if (lead) { const tail = cod.filter((m) => m.leader === lead); s.server.mobs.remove(lead); s.run(2); for (const m of tail) expect(m.leader).not.toBe(lead); }
  });

  it('keep away from a player', () => {
    const s = setup({ x: 0.5, y: 58, z: 0.5 });
    const m = s.spawn('cod', 2.5, 58.5, 0.5);
    let far = 0;
    s.run(200, () => { s.p.y = 58; s.p.x = s.p.z = 0.5; far = Math.max(far, Math.hypot(m.x - 0.5, m.z - 0.5)); });
    expect(far).toBeGreaterThan(5);
  });

  it('flop on land and die there, dropping themselves', () => {
    const s = setup({ dry: true });
    const m = s.spawn('salmon', 0.5, 64, 0.5);
    let hop = 0;
    s.run(300, () => { hop = Math.max(hop, m.y); });
    expect(hop).toBeGreaterThan(64.2);
    expect(m.alive).toBe(true);
    s.run(200);
    expect(m.alive).toBe(false);
    expect(s.items().map((i) => i.item)).toContain('blockbound:salmon');
  });

  it('burning on land come out cooked', () => {
    const s = setup({ dry: true });
    const m = s.spawn('cod', 0.5, 64, 0.5);
    m.fire = 200;
    s.run(120);
    expect(s.items().map((i) => i.item)).toContain('blockbound:cooked_cod');
  });

  it('come in many kinds, which a bucket and a save keep', () => {
    expect(COMMON_TROPICAL).toHaveLength(22);
    let i = 0;
    const seq = () => ((i = (i * 16807 + 11) % 2147483647) / 2147483647);
    const seen = new Set<string>();
    for (let n = 0; n < 2000; n++) {
      const v = randomTropical(seq), t = tropicalFish(v);
      expect(`${t.pattern}:${t.base}:${t.colour}`).toBe(v);
      expect(bucketVariant('tropical_fish', bucketData('tropical_fish', v))).toBe(v);
      seen.add(v);
    }
    expect(seen.size).toBeGreaterThan(100);
    expect(bucketVariant('tropical_fish', undefined)).toBeNull();
    expect(bucketVariant('tropical_fish', 1e9)).toBeNull();
    for (const v of ['small', 'medium', 'large']) expect(bucketVariant('salmon', bucketData('salmon', v))).toBe(v);
    expect(tropicalFish('nonsense')).toEqual({ pattern: 'kob', base: 'orange', colour: 'white', large: false });
  });

  it('go into a bucket and out again as they were, never doubled', () => {
    for (const [type, variant] of [['cod', ''], ['salmon', 'large'], ['tropical_fish', 'betty:red:white'], ['pufferfish', '']] as const) {
      const s = setup({ x: 0.5, z: 11.6 });
      const m = s.server.mobs.spawn(type, 0.5, 63, 10.2);
      if (variant) m.variant = variant;
      m.customName = 'Bubbles';
      expect(itemActsOnMob('blockbound:water_bucket', type)).toBe(true);
      s.hold('water_bucket');
      expect(s.server.interactEntity(s.p, m.id)).toBe(true);
      const full = s.p.inventory.selectedStack()!;
      expect(full).toMatchObject({ item: `blockbound:${type}_bucket`, count: 1, name: 'Bubbles' });
      expect(kinds(s.server, type)).toHaveLength(0);
      s.p.inventory.load(JSON.parse(JSON.stringify(s.p.inventory.snapshot())));
      expect(s.p.inventory.selectedStack()).toEqual(full);
      expect(s.server.useItem(s.p, 0, -Math.PI / 2 + 0.3)).toBe(true);
      expect(s.p.inventory.selectedStack()).toEqual({ item: 'blockbound:bucket', count: 1 });
      const out = kinds(s.server, type);
      expect(out).toHaveLength(1);
      expect(out[0]).toMatchObject({ variant, customName: 'Bubbles', persistent: true });
    }
  });

  it('salmon grow to three sizes', () => {
    const s = setup();
    const m = s.spawn('salmon');
    for (const [v, w] of [['small', 0.35], ['medium', 0.7], ['large', 1.05]] as const) { m.variant = v; expect(m.width).toBeCloseTo(w); }
  });
});

describe('pufferfish', () => {
  it('swell up near a player in two steps, sting, and shrink again', () => {
    const s = setup({ x: 0.5, y: 58, z: 0.5 });
    const m = s.spawn('pufferfish', 0.9, 58.5, 0.5);
    const stay = () => { s.p.x = 0.5; s.p.y = 58; s.p.z = 0.5; m.x = 0.9; m.y = 58.5; m.z = 0.5; m.stopNavigation(); };
    s.run(2, stay);
    expect(m.puff).toBe(1);
    expect(m.width).toBeCloseTo(0.49);
    s.run(45, stay);
    expect(m.puff).toBe(2);
    expect(m.width).toBeCloseTo(0.7);
    expect(s.p.stats.health).toBeLessThan(20);
    expect(s.p.stats.effects.has('poison')).toBe(true);
    s.p.x = 40; s.p.z = 40; s.p.y = 64;
    s.run(65);
    expect(m.puff).toBe(1);
    s.run(50);
    expect(m.puff).toBe(0);
    expect(sizeFactor('pufferfish', '', 0)).toBe(0.5);
  });

  it('are not afraid of other sea life or creative players', () => {
    const s = setup({ x: 0.5, y: 58, z: 0.5, mode: 'creative' });
    const m = s.spawn('pufferfish', 0.9, 58.5, 0.5);
    s.spawn('cod', 1, 58.5, 0.7); s.spawn('squid', 0.5, 58.5, 0.7);
    s.run(1);
    expect(m.puff).toBe(0);
    s.spawn('drowned', 1, 58, 1);
    s.run(1);
    expect(m.puff).toBe(1);
  });

  it('make a bad meal: hunger, poison and nausea', () => {
    const s = setup({ dry: true });
    s.p.stats.food = 10;
    s.hold('pufferfish');
    s.server.handle('p', { t: 'startUse' });
    s.run(40);
    const e = s.p.stats.effects;
    expect([...e.keys()].sort()).toEqual(['hunger', 'nausea', 'poison']);
  });
});

describe('squid', () => {
  it('drift in pulses, stay in the water, and lie still on land', () => {
    const s = setup();
    const all = [s.spawn('squid', 0, 59, 0), s.spawn('glow_squid', 4, 59, 0)];
    let top = 0;
    const speeds: number[] = [];
    s.run(800, () => { for (const m of all) { top = Math.max(top, m.y); } speeds.push(Math.hypot(all[0].vx, all[0].vy, all[0].vz)); });
    expect(top).toBeLessThan(65);
    expect(Math.max(...speeds)).toBeGreaterThan(0.1);
    expect(Math.min(...speeds)).toBeLessThan(0.05);
    expect(all.every((m) => m.health === 10)).toBe(true);
    const d = setup({ dry: true });
    const m = d.spawn('squid', 0.5, 64, 0.5);
    d.run(100);
    expect(Math.hypot(m.x - 0.5, m.z - 0.5)).toBeLessThan(0.05);
  });

  it('flee from whoever hurt them, and glow squid go dark', () => {
    const s = setup({ x: 0.5, y: 59, z: 0.5 });
    const m = s.spawn('glow_squid', 2, 59, 0.5);
    s.server.mobs.hurt(m, 1, PLAYER);
    expect(m.variant).toBe('dark');
    let far = 0;
    s.run(90, () => { s.p.x = 0.5; s.p.y = 59; s.p.z = 0.5; far = Math.max(far, Math.hypot(m.x - 0.5, m.z - 0.5)); });
    expect(far).toBeGreaterThan(4);
    expect(m.variant).toBe('dark');
    s.run(20);
    expect(m.variant).toBe('');
  });

  it('drop ink, which makes black dye', () => {
    for (const [type, item] of [['squid', 'ink_sac'], ['glow_squid', 'glow_ink_sac']] as const) {
      const s = setup();
      const m = s.spawn(type);
      s.server.mobs.hurt(m, 100, PLAYER);
      s.run(25);
      const got = s.items().filter((i) => i.item === `blockbound:${item}`).reduce((a, i) => a + i.count, 0);
      expect(got).toBeGreaterThanOrEqual(1);
      expect(got).toBeLessThanOrEqual(3);
    }
    const n = null;
    expect(craftingResult([{ item: 'blockbound:ink_sac', count: 1 }, n, n, n], 2)).toEqual({ item: 'blockbound:black_dye', count: 1 });
  });
});

describe('dolphins', () => {
  it('come up for air and live', () => {
    const s = setup();
    const m = s.spawn('dolphin', 0.5, 56, 0.5);
    m.air = 200;
    let refilled = false;
    s.run(500, () => { if (m.air === 4800) refilled = true; });
    expect(refilled).toBe(true);
    expect(m.health).toBe(10);
  });

  it('leap out of the water', () => {
    const s = setup();
    for (let n = 0; n < 5; n++) {
      // One that comes up with open water ahead: a chance in ten each time it thinks, unless it swims off first (vanilla: both are as likely).
      const m = s.spawn('dolphin', 0.5, 63.1, 9.5);
      let top = 0, leapt = false;
      for (let i = 0; i < 40 && !leapt; i++) {
        m.x = 0.5; m.y = 63.1; m.z = 9.5; m.yaw = m.headYaw = 0; m.vx = m.vy = m.vz = 0; m.stopNavigation();
        s.run(8, () => { if (m.flags & MOB_POUNCING) leapt = true; });
      }
      expect(leapt).toBe(true);
      s.run(60, () => { top = Math.max(top, m.y); });
      expect(top).toBeGreaterThan(64.5);
      expect([m.health, m.inWater, m.pouncing]).toEqual([10, true, false]);
      s.server.mobs.remove(m);
    }
  });

  it('swim with a player and lend them grace', () => {
    const s = setup({ x: -6, y: 60, z: 0.5 });
    s.spawn('dolphin', -3, 60, 0.5);
    s.run(80, (i) => { s.p.x = -6 + i * 0.1; s.p.y = 60; });
    expect(s.p.stats.effects.has('dolphins_grace')).toBe(true);
    // It all but takes the drag of the water away.
    expect(swim(true)).toBeGreaterThan(swim(false) * 1.8);
  });

  it('fetch things that float and toss them', () => {
    const s = setup();
    const m = s.spawn('dolphin', 0.5, 61, 0.5);
    s.server.entities.spawnItem(3.5, 60, 0.5, { item: 'blockbound:stick', count: 5 }, [0, 0, 0], 0);
    let held = 0, tossed = false;
    s.run(600, () => { if (m.held === 'blockbound:stick') held++; else if (held) tossed = true; });
    expect(held).toBeGreaterThan(0);
    expect(tossed).toBe(true);
    const n = s.items().reduce((a, i) => a + i.count, 0) + (m.equipment.mainhand?.count ?? 0);
    expect(n).toBe(5);
  });

  it('dry out on land after two minutes, but not in the rain', () => {
    const s = setup({ dry: true });
    const m = s.spawn('dolphin', 0.5, 64, 0.5);
    m.moisture = 40;
    s.run(35);
    expect(m.health).toBe(10);
    s.run(60);
    expect(m.health).toBeLessThan(10);
  });

  it('strike back together', () => {
    const s = setup({ x: 0.5, y: 60, z: 0.5 });
    const a = s.spawn('dolphin', 2.5, 60, 0.5), b = s.spawn('dolphin', 4.5, 60, 0.5);
    s.server.mobs.hurt(a, 1, PLAYER);
    s.run(3);
    expect([a.target, b.target]).toEqual(['p', 'p']);
    let hurt = false;
    s.run(500, () => { s.p.x = 0.5; s.p.y = 60; s.p.z = 0.5; s.p.stats.air = 300; if (s.p.stats.health < 20) hurt = true; });
    expect(hurt).toBe(true);
  });

  it('take fish from the hand; a calf grows by it', () => {
    const s = setup({ x: 0.5, z: 11.6 });
    const m = s.spawn('dolphin', 0.5, 62.5, 10);
    s.hold('cod', 3);
    s.server.interactEntity(s.p, m.id);
    expect(s.p.inventory.selectedStack()!.count).toBe(2);
    m.setGrowAge(-24000);
    s.server.interactEntity(s.p, m.id);
    expect(s.p.inventory.selectedStack()!.count).toBe(1);
    expect(m.growAge).toBeGreaterThan(-24000);
  });
});

describe('sea life', () => {
  it('spawns in its own waters, in groups, within its limits', () => {
    const s = setup();
    s.run(1);
    const mobs = s.server.mobs as unknown as { spawner: NaturalSpawner; biomeAt: () => string };
    mobs.biomeAt = () => 'ocean';
    const n = mobs.spawner;
    const pl = [...s.server.mobs.players()];
    let got = 0;
    for (let i = 0; i < 20000 && got < 12; i++) got += n.spawnInChunk('water_ambient', 0, 0, pl);
    expect(got).toBeGreaterThan(0);
    expect(kinds(s.server, 'cod').length).toBe(got);
    for (const m of kinds(s.server, 'cod')) { expect(m.y).toBeGreaterThanOrEqual(50); expect(m.persistent).toBe(false); expect(s.world.getBlock(Math.floor(m.x), Math.floor(m.y), Math.floor(m.z))).toBe(B.WATER); }
    expect(waterLife('water_ambient', 'plains')).toBeNull();
    expect(waterLife('water_ambient', 'warm_ocean')!.map((e) => e[0])).toEqual(['pufferfish', 'tropical_fish']);
    expect(waterLife('water_creature', 'river')).toEqual([['squid', 2, 1, 4]]);
    // Glow squid want the dark, deep down.
    expect(n.canSpawnAt('glow_squid', 0, 58, 0)).toBe(false);
    expect(n.canSpawnAt('squid', 0, 58, 0)).toBe(true);
    expect(n.canSpawnAt('squid', 0, 63, 0)).toBe(false); // air above
  });

  it('is saved and loaded', () => {
    const s = setup();
    const t = s.spawn('tropical_fish'); t.variant = 'dasher:cyan:pink';
    const d = s.spawn('dolphin', 3, 60, 3); d.moisture = 99; d.air = 4000;
    const q = s.spawn('squid', 5, 60, 3);
    const o = setup();
    for (const m of [t, d, q]) o.server.mobs.load(JSON.parse(JSON.stringify(m.save())));
    const by = (type: string) => kinds(o.server, type)[0];
    expect(by('tropical_fish').variant).toBe('dasher:cyan:pink');
    expect(by('dolphin')).toMatchObject({ moisture: 99, air: 4000 });
    expect(by('squid').squid).not.toBeNull();
    expect(q.type).toBe('squid');
    o.run(40);
  });

  it('has models that build, with a head and room for their bones', () => {
    for (const def of [COD, SALMON, PUFFERFISH, DOLPHIN, squidModel(false), squidModel(true), squidModel(true, true), ...TROPICAL_PATTERNS.map((p) => tropicalFishModel(`${p}:red:white`))]) {
      const m = buildModel(def);
      expect(def.parts.length).toBeLessThanOrEqual(24);
      expect(m.index.has('head')).toBe(true);
    }
    for (const t of ['cod', 'squid', 'dolphin'] as MobType[]) expect(MOB_TYPES).toContain(t);
    expect(MOBS.dolphin.leashable).toBe(true);
    expect(MOBS.cod.leashable).toBe(false);
  });
});
