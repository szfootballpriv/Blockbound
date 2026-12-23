import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import type { ClientMessage, ServerMessage } from '../../src/game/protocol';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import { BARTER, barter, GUARDED, HOLDABLE_TEST } from './nether-helpers';
import { NETHER, OVERWORLD, type DimensionType } from '../../src/world/dimensions';
import { MOBS, type MobType } from '../../src/mobs/defs';
import { NETHER_BIOMES } from './nether-helpers';
import { biomeByName } from '../../src/world/biomes';
import type { Mob } from '../../src/server/mobs/Mob';
import { flatWorld } from './helpers';

const NEW: MobType[] = ['ghast', 'blaze', 'wither_skeleton', 'magma_cube', 'zombified_piglin', 'piglin', 'piglin_brute', 'hoglin', 'zoglin', 'strider', 'enderman'];

function setup(o: { mode?: 'survival' | 'creative'; dim?: DimensionType; difficulty?: 'peaceful' | 'easy' | 'normal' | 'hard'; seed?: number } = {}) {
  const w = flatWorld(3, 64, o.dim ?? NETHER);
  for (let x = -48; x < 64; x++) for (let z = -48; z < 64; z++) w.setBlock(x, 63, z, B.NETHERRACK);
  const s = new GameServer(w, { seed: o.seed ?? 9, difficulty: o.difficulty ?? 'normal' });
  s.mobs.spawning = false;
  const join = (id = 'p', x = 0.5, y = 64, z = 0.5) => {
    const messages: ServerMessage[] = [];
    const p: ServerPlayer = createServerPlayer({ id, name: id, x, y, z, gameMode: o.mode ?? 'survival', send: (m) => { messages.push(structuredClone(m)); } });
    p.onGround = true;
    s.addPlayer(p);
    const hold = (item: string, count = 1) => { p.inventory.slots[p.inventory.selected] = { item: `blockbound:${item}`, count }; };
    const has = (item: string) => p.inventory.slots.reduce((n, st) => n + (st?.item === `blockbound:${item}` ? st.count : 0), 0);
    return { p, messages, hold, has, of: <T extends ServerMessage['t']>(t: T) => messages.filter((m): m is Extract<ServerMessage, { t: T }> => m.t === t), send: (m: ClientMessage) => s.handle(id, m) };
  };
  const run = (n: number) => { for (let i = 0; i < n; i++) s.tick(); };
  /** Until something is so, `max` ticks at most; how many it took, or -1. */
  const until = (f: () => boolean, max: number) => { for (let i = 0; i < max; i++) { if (f()) return i; s.tick(); } return f() ? max : -1; };
  const mob = (type: MobType, x: number, z: number, y = 64) => s.mobs.spawn(type, x, y, z, 0);
  const items = () => [...s.entities.items.values()].map((e) => e.stack);
  return { w, s, join, run, until, mob, items };
}
const heal = (p: ServerPlayer) => { p.stats.health = 20; };

describe('what they are', () => {
  it('have the health, size and strength of the newest version', () => {
    const { mob } = setup();
    const now = (t: MobType) => { const m = mob(t, 5, 5); return [m.maxHealth, m.attackDamage, m.width, m.height, m.armor]; };
    expect(now('ghast')).toEqual([10, 0, 4, 4, 0]);
    expect(now('blaze')).toEqual([20, 6, 0.6, 1.8, 0]);
    expect(now('zombified_piglin').slice(0, 2)).toEqual([20, 5]);
    expect(now('piglin').slice(0, 2)).toEqual([16, 5]);
    expect(now('piglin_brute').slice(0, 2)).toEqual([50, 7]);
    expect(now('hoglin').slice(0, 1)).toEqual([40]);
    expect(now('zoglin').slice(0, 1)).toEqual([40]);
    expect(now('strider').slice(0, 1)).toEqual([20]);
    expect(now('enderman').slice(0, 2)).toEqual([40, 7]);
    const w = now('wither_skeleton'); // 4, and a stone sword
    expect(w[0]).toBe(20); expect(w[1]).toBe(8); expect(w[2]).toBeCloseTo(0.72, 1); expect(w[3]).toBeCloseTo(2.4, 1);
  });
  it('do not burn', () => {
    for (const t of ['ghast', 'blaze', 'wither_skeleton', 'magma_cube', 'zombified_piglin', 'zoglin', 'strider'] as MobType[]) expect(MOBS[t].fireImmune, t).toBe(true);
    for (const t of ['piglin', 'piglin_brute', 'hoglin', 'enderman'] as MobType[]) expect(MOBS[t].fireImmune, t).toBe(false);
  });
  it('are saved and come back as they were', () => {
    const { s, mob } = setup();
    const p = mob('piglin', 3, 3);
    p.setEquip('mainhand', { item: 'blockbound:crossbow', count: 1 });
    p.setOffhand({ item: 'blockbound:gold_ingot', count: 1 }); p.admiring = 60; p.noGold = 10;
    p.pockets = [{ item: 'blockbound:gold_nugget', count: 12 }]; p.homesick = 40; p.persistent = true;
    const e = mob('enderman', 8, 3); e.carried = 'blockbound:grass_block';
    const c = mob('magma_cube', 12, 3); s.mobs.setSlimeSize(c, 4);
    const z = mob('zombified_piglin', 14, 3); z.baby = true; z.setEquip('mainhand', { item: 'blockbound:golden_sword', count: 1 }); z.angryAt = 'p'; z.angerTime = 300;
    const st = mob('strider', 16, 3); st.steed!.saddle = { item: 'blockbound:saddle', count: 1 };
    const h = mob('hoglin', 18, 3); h.setGrowAge(-5000);
    const back = (m: Mob) => s.mobs.load(JSON.parse(JSON.stringify(m.save())))!;
    const p2 = back(p);
    expect([p2.held, p2.offhand?.item, p2.admiring, p2.noGold, p2.homesick, p2.pockets]).toEqual(['blockbound:crossbow', 'blockbound:gold_ingot', 60, 10, 40, [{ item: 'blockbound:gold_nugget', count: 12 }]]);
    expect(back(e).carried).toBe('blockbound:grass_block');
    const c2 = back(c); expect([c2.variant, c2.maxHealth, !!c2.slime, c2.armor]).toEqual(['4', 16, true, 12]);
    const z2 = back(z); expect([z2.baby, z2.angryAt, z2.angerTime, z2.held]).toEqual([true, 'p', 300, 'blockbound:golden_sword']);
    expect(back(st).steed!.saddle?.item).toBe('blockbound:saddle');
    expect(back(h).baby).toBe(true);
    expect(back(mob('wither_skeleton', 20, 3)).held).toBe('blockbound:stone_sword');
    for (const t of NEW) expect(back(mob(t, 0, 20)).type).toBe(t);
  });
});

describe('ghasts', () => {
  it('drift about in the air, and never through walls', () => {
    const { s, mob, run, w } = setup();
    for (let x = -20; x <= 20; x++) for (let y = 64; y < 126; y++) { w.setBlock(x, y, 20, B.NETHERRACK); w.setBlock(x, y, -20, B.NETHERRACK); w.setBlock(20, y, x, B.NETHERRACK); w.setBlock(-20, y, x, B.NETHERRACK); }
    const g = mob('ghast', 0, 0, 80), was = { ...g }; let far = 0;
    for (let i = 0; i < 600; i++) { run(1); far = Math.max(far, Math.hypot(g.x - was.x, g.y - was.y, g.z - was.z)); expect(Math.abs(g.x)).toBeLessThan(18.01); expect(Math.abs(g.z)).toBeLessThan(18.01); }
    expect(far).toBeGreaterThan(4);
    void s;
  });
  it('shoot a second after they see someone, and the ball blows up where it lands', () => {
    const { s, join, mob, until, run } = setup();
    const a = join(); const g = mob('ghast', 0.5, -30, 64);
    const t = until(() => s.entities.thrown.size > 0, 60);
    expect(t).toBeGreaterThan(18); expect(t).toBeLessThan(45);
    const ball = [...s.entities.thrown.values()][0];
    expect(ball.fireball).toBe('big');
    expect(ball.state().bob).toBe(3);
    g.noAi = true;
    until(() => ball.removed, 100);
    run(1);
    expect(a.of('explosion').length).toBe(1);
    expect(a.p.stats.health).toBeLessThan(20);
    const after = until(() => s.entities.thrown.size > 0, 1);
    expect(after).toBe(-1);
  });
  it('do not go for those far above or below them, nor for creative players', () => {
    const { join, mob, run } = setup();
    join(); const g = mob('ghast', 0.5, -20, 80); g.noAi = false;
    for (let i = 0; i < 100; i++) { g.y = 80; run(1); }
    expect(g.target).toBeNull();
    const c = setup({ mode: 'creative' }); c.join(); const h = c.mob('ghast', 0.5, -20, 64); c.run(60);
    expect(h.target).toBeNull();
  });
  it('die of their own fireball sent back', () => {
    const { s, join, mob, until } = setup();
    const a = join(); const g = mob('ghast', 0.5, -25, 63.5);
    until(() => s.entities.thrown.size > 0, 60);
    g.noAi = true; g.vx = g.vy = g.vz = 0;
    const ball = [...s.entities.thrown.values()][0];
    until(() => Math.hypot(ball.x - a.p.x, ball.z - a.p.z) < 4, 60);
    const dx = g.x - a.p.x, dy = g.y + 2 - (a.p.y + 1.62), dz = g.z - a.p.z;
    a.p.yaw = Math.atan2(-dx, -dz); a.p.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    expect(s.attackEntity(a.p, ball.id)).toBe(true);
    expect(ball.owner).toBe('p');
    until(() => !g.alive, 80);
    expect(g.alive).toBe(false);
  });
  it('leave the ground alone when mobs may not change the world', () => {
    for (const grief of [true, false]) {
      const { s, w, mob, until, run } = setup({ seed: 4 });
      s.mobs.griefing = grief;
      const g = mob('ghast', 0.5, 0.5, 75); g.noAi = true;
      s.mobs.fireball(g, 0.5, 74, 0.5, 0, -1, 0, true);
      until(() => s.entities.thrown.size === 0, 60); run(1);
      let holes = 0; for (let x = -4; x < 5; x++) for (let z = -4; z < 5; z++) if (w.getBlock(x, 63, z) !== B.NETHERRACK) holes++;
      if (grief) expect(holes).toBeGreaterThan(0); else expect(holes).toBe(0);
    }
  });
});

describe('blazes', () => {
  it('burn three seconds, spit three times, and set alight what they hit', () => {
    const { s, join, mob, run } = setup();
    const a = join(); mob('blaze', 0.5, -10);
    const shots: number[] = []; let last = 0, lit = 0; const seen = new Set<number>();
    for (let i = 0; i < 260; i++) { run(1); heal(a.p); for (const t of s.entities.thrown.keys()) if (!seen.has(t)) { seen.add(t); shots.push(i); } if (a.p.stats.fire > 0) lit++; last = i; }
    expect(last).toBe(259);
    expect(shots.length).toBeGreaterThanOrEqual(3);
    expect(shots[1] - shots[0]).toBeGreaterThanOrEqual(5); expect(shots[1] - shots[0]).toBeLessThanOrEqual(7);
    expect(shots[2] - shots[1]).toBeLessThanOrEqual(7);
    if (shots[3]) expect(shots[3] - shots[2]).toBeGreaterThan(100);
    expect(lit).toBeGreaterThan(0);
  });
  it('look alight only while they shoot', () => {
    const { join, mob, run } = setup(); join(); const b = mob('blaze', 0.5, -10); let on = 0, off = 0;
    for (let i = 0; i < 300; i++) { run(1); if (b.blazing) on++; else off++; }
    expect(on).toBeGreaterThan(60); expect(off).toBeGreaterThan(60);
  });
  it('are hurt by snowballs and by water, not by fire', () => {
    const { s, mob, run, w } = setup(); const b = mob('blaze', 5.5, 5.5); b.noAi = true;
    const t = s.entities.spawnThrown('blockbound:snowball', 5.5, 65, 3); t.vz = 1; run(4);
    expect(b.health).toBe(17);
    run(20); w.setBlock(5, 64, 5, B.LAVA); w.setBlock(5, 65, 5, B.FIRE ?? B.SOUL_FIRE); run(30);
    expect(b.health).toBe(17);
    const o = setup({ dim: OVERWORLD }); const c = o.mob('blaze', 5.5, 5.5); c.noAi = true;
    for (const [x, z] of [[4, 5], [6, 5], [5, 4], [5, 6]]) o.w.setBlock(x, 64, z, B.STONE);
    o.w.setBlock(5, 64, 5, B.WATER); o.run(45);
    expect(c.health).toBeLessThanOrEqual(17);
  });
  it('leave rods only for a player', () => {
    const { s, mob } = setup(); const b = mob('blaze', 5, 5); let byPlayer = 0, alone = 0;
    for (let i = 0; i < 200; i++) { byPlayer += s.mobs.loot(b, true).reduce((n, x) => n + (x.item === 'blockbound:blaze_rod' ? x.count : 0), 0); alone += s.mobs.loot(b, false).length; }
    expect(byPlayer).toBeGreaterThan(60); expect(byPlayer).toBeLessThan(140); expect(alone).toBe(0);
    expect(s.mobs.xpReward(b)).toBe(10);
  });
});

describe('wither skeletons', () => {
  it('fight hand to hand, and what they hit withers', () => {
    const { join, mob, until } = setup(); const a = join(); mob('wither_skeleton', 0.5, -4);
    expect(until(() => a.p.stats.effects.has('wither'), 200)).toBeGreaterThan(0);
    expect(a.p.stats.effects.get('wither')!.duration).toBeGreaterThan(190);
  });
  it('do not wither, and now and then leave their skull', () => {
    const { s, mob } = setup(); const m = mob('wither_skeleton', 5, 5);
    expect(s.mobs.addEffect(m, 'wither', 100)).toBe(false);
    let skulls = 0; for (let i = 0; i < 4000; i++) skulls += s.mobs.loot(m, true).filter((x) => x.item === 'blockbound:wither_skeleton_skull').length;
    expect(skulls / 4000).toBeGreaterThan(0.015); expect(skulls / 4000).toBeLessThan(0.036);
    for (let i = 0; i < 500; i++) expect(s.mobs.loot(m, false).some((x) => x.item.endsWith('skull'))).toBe(false);
  });
});

describe('magma cubes', () => {
  it('hop, hurt even when tiny, and fall apart', () => {
    const { s, join, mob, run, until } = setup(); const a = join();
    const c = mob('magma_cube', 0.7, 0.7); expect(c.maxHealth).toBe(1);
    expect(until(() => a.p.stats.health < 20, 40)).toBeGreaterThanOrEqual(0);
    s.mobs.remove(c);
    const big = mob('magma_cube', 20, 20); s.mobs.setSlimeSize(big, 4); expect([big.maxHealth, big.attackDamage, big.armor]).toEqual([16, 6, 12]);
    s.mobs.hurt(big, 1000, { cause: 'generic' }); run(25);
    const left = [...s.mobs.mobs.values()]; expect(left.length).toBeGreaterThanOrEqual(2); expect(left.every((m) => m.type === 'magma_cube' && m.variant === '2')).toBe(true);
  });
  it('get about', () => {
    const { s, mob, run } = setup(); const c = mob('magma_cube', 0, 0); s.mobs.setSlimeSize(c, 2); run(600);
    expect(Math.hypot(c.x, c.z)).toBeGreaterThan(1);
  });
});

describe('zombified piglins', () => {
  it('mind their own business until one is hit; then all come', () => {
    const { s, join, mob, run, until } = setup(); const a = join();
    const pack = [mob('zombified_piglin', 6, 0), mob('zombified_piglin', 8, 3), mob('zombified_piglin', 10, -3)];
    run(100); expect(pack.every((m) => m.target === null)).toBe(true); expect(a.p.stats.health).toBe(20);
    s.mobs.hurt(pack[0], 1, { cause: 'player', player: { id: 'p', x: 0.5, z: 0.5 } });
    run(30); expect(pack.every((m) => m.target === 'p')).toBe(true); expect(pack[0].angry).toBe(true);
    expect(until(() => a.p.stats.health < 20, 200)).toBeGreaterThanOrEqual(0);
  });
  it('come through portals in the world above, now and then', () => {
    const { s, join, w } = setup({ dim: OVERWORLD }); join();
    for (let x = 3; x < 7; x++) for (let y = 64; y < 69; y++) w.setBlock(x, y, 5, x === 3 || x === 6 || y === 64 || y === 68 ? B.OBSIDIAN : B.AIR);
    s.portals.light(4, 65, 5); expect(w.getBlock(4, 65, 5)).toBe(B.NETHER_PORTAL_X);
    s.mobs.spawning = true;
    for (let i = 0; i < 20000 && !s.mobs.count; i++) s.sim.onPortalTick!(4, 66, 5);
    const m = [...s.mobs.mobs.values()][0]; expect(m?.type).toBe('zombified_piglin'); expect(m.y).toBe(65); expect(m.portalWait).toBeGreaterThan(200);
    s.mobs.remove(m); s.mobs.spawning = false; for (let i = 0; i < 5000; i++) s.sim.onPortalTick!(4, 66, 5); expect(s.mobs.count).toBe(0);
  });
});

describe('piglins', () => {
  const gild = (p: ServerPlayer) => { p.inventory.armor[0] = { item: 'blockbound:golden_helmet', count: 1 }; };
  it('go for a player without gold, and leave one with a piece of it be', () => {
    const { join, mob, run } = setup(); const a = join(); const m = mob('piglin', 5, 0); m.setEquip('mainhand', { item: 'blockbound:golden_sword', count: 1 });
    run(30); expect(m.target).toBe('p');
    const o = setup(); const b = o.join(); gild(b.p); const n = o.mob('piglin', 5, 0); n.setEquip('mainhand', { item: 'blockbound:golden_sword', count: 1 }); o.run(200);
    expect(n.target).toBeNull(); expect(b.p.stats.health).toBe(20); expect(a.p.stats.health).toBeLessThanOrEqual(20);
  });
  it('shoot with a crossbow, drawing it first', () => {
    const { s, join, mob, until, run } = setup(); const a = join(); const m = mob('piglin', 6, 0); m.setEquip('mainhand', { item: 'blockbound:crossbow', count: 1 });
    expect(until(() => m.drawTicks > 5, 80)).toBeGreaterThan(0);
    expect(until(() => s.entities.arrows.size > 0, 120)).toBeGreaterThan(30);
    let hit = false; for (let i = 0; i < 400 && !hit; i++) { run(1); hit = a.p.stats.health < 20; } expect(hit).toBe(true);
  });
  it('take an ingot, look at it for six seconds, and throw something back: one ingot, one thing', () => {
    const { s, join, mob, run, items } = setup(); const a = join(); gild(a.p); const m = mob('piglin', 2.5, 0.5); m.setEquip('mainhand', { item: 'blockbound:golden_sword', count: 1 });
    a.hold('gold_ingot', 3); run(1);
    expect(s.interactEntity(a.p, m.id)).toBe(true); expect(a.has('gold_ingot')).toBe(2); expect(m.offhand?.item).toBe('blockbound:gold_ingot');
    expect(m.extra()?.offhand).toBe('blockbound:gold_ingot');
    // It takes no second one while it looks.
    expect(s.interactEntity(a.p, m.id)).toBe(false); expect(a.has('gold_ingot')).toBe(2);
    run(100); expect(items()).toEqual([]); expect(m.offhand).not.toBeNull();
    run(20); expect(m.offhand).toBeNull();
    const got = [...items(), ...a.p.inventory.slots.filter((x) => x && x.item !== 'blockbound:gold_ingot')]; expect(got.length).toBe(1);
    expect(BARTER.some(([, make]) => make(() => 0).item === got[0]!.item)).toBe(true);
    expect(s.interactEntity(a.p, m.id)).toBe(true); expect(a.has('gold_ingot')).toBe(1);
  });
  it('pick ingots up one at a time, and barter for each', () => {
    const { s, join, mob, run, items } = setup(); const a = join('p', 0.5, 64, 6.5); gild(a.p); const m = mob('piglin', 2.5, 0.5); m.setEquip('mainhand', { item: 'blockbound:golden_sword', count: 1 });
    s.entities.spawnItem(4.5, 64.2, 0.5, { item: 'blockbound:gold_ingot', count: 3 }, [0, 0, 0], 0);
    let looked = 0, was: unknown = null;
    for (let i = 0; i < 700; i++) { run(1); if (m.offhand && m.offhand !== was) looked++; was = m.offhand; }
    expect(looked).toBe(3);
    // (alike things lie together)
    const given = items().length + a.p.inventory.slots.filter(Boolean).length; expect(given).toBeGreaterThanOrEqual(1); expect(given).toBeLessThanOrEqual(3);
    expect(items().some((x) => x.item === 'blockbound:gold_ingot')).toBe(false);
  });
  it('lose the ingot, and their patience, when they are hit over it', () => {
    const { s, join, mob, run, items } = setup(); const a = join(); gild(a.p); const m = mob('piglin', 2.5, 0.5); m.setEquip('mainhand', { item: 'blockbound:golden_sword', count: 1 });
    a.hold('gold_ingot', 2); run(1); s.interactEntity(a.p, m.id);
    s.mobs.hurt(m, 1, { cause: 'player', player: { id: 'p', x: 0.5, z: 0.5 } });
    expect(m.offhand).toBeNull(); expect(items()).toEqual([]); expect(m.noGold).toBeGreaterThan(300); expect(m.target).toBe('p');
    expect(s.interactEntity(a.p, m.id)).toBe(false); expect(a.has('gold_ingot')).toBe(1);
  });
  it('drop what they hold up when they die, once', () => {
    const { s, join, mob, run, items } = setup(); const a = join(); gild(a.p); const m = mob('piglin', 2.5, 0.5);
    a.hold('gold_ingot', 1); run(1); s.interactEntity(a.p, m.id); m.pockets.push({ item: 'blockbound:gold_nugget', count: 5 });
    s.mobs.hurt(m, 1000, { cause: 'generic' }); run(30);
    expect(items().filter((x) => x.item === 'blockbound:gold_ingot').reduce((n, x) => n + x.count, 0) + a.has('gold_ingot')).toBe(1);
    expect(items().filter((x) => x.item === 'blockbound:gold_nugget').reduce((n, x) => n + x.count, 0) + a.has('gold_nugget')).toBe(5);
  });
  it('do not trade when they are young', () => {
    const { s, join, mob } = setup(); const a = join(); gild(a.p); const m = mob('piglin', 2.5, 0.5); m.baby = true; a.hold('gold_ingot', 1);
    expect(s.interactEntity(a.p, m.id)).toBe(false);
  });
  it('put gold armor on that they find', () => {
    const { s, mob, run } = setup(); const m = mob('piglin', 2.5, 0.5); m.setEquip('mainhand', { item: 'blockbound:golden_sword', count: 1 });
    s.entities.spawnItem(3, 64.2, 0.5, { item: 'blockbound:golden_chestplate', count: 1 }, [0, 0, 0], 0); run(200);
    expect(m.equipment.chest?.item).toBe('blockbound:golden_chestplate'); expect(m.persistent).toBe(true);
  });
  it('take it ill when gold is mined or a chest opened near them, whatever one wears', () => {
    const { s, join, mob, run, w } = setup(); const a = join(); gild(a.p); const m = mob('piglin', 5, 0); m.setEquip('mainhand', { item: 'blockbound:golden_sword', count: 1 }); run(40); expect(m.target).toBeNull();
    s.mobs.angerPiglins({ ...s.mobs.player('p')! }, true); run(1); expect(m.target).toBe('p'); expect(m.angry).toBe(true);
    expect(GUARDED.has(B.GOLD_BLOCK)).toBe(true); expect(GUARDED.has(B.BARREL)).toBe(true); expect(GUARDED.has(B.STONE)).toBe(false); void w;
  });
  it('keep off soul fire and zombified piglins', () => {
    const { mob, run } = setup(); const m = mob('piglin', 0, 0); m.setEquip('mainhand', { item: 'blockbound:golden_sword', count: 1 }); const z = mob('zombified_piglin', 3, 0); z.noAi = true; run(150);
    expect(Math.hypot(m.x - z.x, m.z - z.z)).toBeGreaterThan(5);
  });
  it('turn into zombified ones out of the Nether, after fifteen seconds, and lose nothing', () => {
    const { s, mob, run, items } = setup({ dim: OVERWORLD }); const m = mob('piglin', 0, 0); m.setEquip('mainhand', { item: 'blockbound:crossbow', count: 1 }); m.pockets = [{ item: 'blockbound:gold_nugget', count: 3 }]; m.customName = 'Bo';
    run(299); expect([...s.mobs.mobs.values()][0].type).toBe('piglin'); run(3);
    const z = [...s.mobs.mobs.values()][0]; expect([z.type, z.held, z.customName]).toEqual(['zombified_piglin', 'blockbound:crossbow', 'Bo']); expect(z.effects.has('nausea')).toBe(true);
    expect(items()).toEqual([{ item: 'blockbound:gold_nugget', count: 3 }]);
  });
  it('barter by the weights of the newest table', () => {
    let n = 1; const r = () => { n = (n * 16807) % 2147483647; return (n - 1) / 2147483646; };
    const seen: Record<string, number> = {}; for (let i = 0; i < 40000; i++) { const x = barter(r); seen[x.item] = (seen[x.item] ?? 0) + 1; expect(x.count).toBeGreaterThan(0); }
    const part = (id: string) => seen[`blockbound:${id}`] / 40000, all = BARTER.reduce((a, [w]) => a + w, 0);
    expect(part('obsidian')).toBeCloseTo(40 / all, 2); expect(part('ender_pearl')).toBeCloseTo(10 / all, 2); expect(part('string')).toBeCloseTo(20 / all, 2); expect(part('iron_boots')).toBeCloseTo(8 / all, 2);
    expect(Object.keys(seen).length).toBe(BARTER.length);
    for (const id of Object.keys(seen)) expect(HOLDABLE_TEST(id), id).toBe(true);
  });
});

describe('brutes', () => {
  it('go for anyone, gold or not, and take none', () => {
    const { s, join, mob, run } = setup(); const a = join(); a.p.inventory.armor[0] = { item: 'blockbound:golden_helmet', count: 1 }; const m = s.mobs.spawnFinalized('piglin_brute', 5, 64, 0, 0, 'egg');
    expect(m.held).toBe('blockbound:golden_axe'); expect(m.persistent).toBe(true); a.hold('gold_ingot'); expect(s.interactEntity(a.p, m.id)).toBe(false); run(20); expect(m.target).toBe('p'); void mob;
  });
});

describe('hoglins and zoglins', () => {
  it('charge, hit for 3 to 8, and throw', () => {
    const { join, mob, run } = setup(); const a = join(); mob('hoglin', 0.5, -3); const hits: number[] = []; let was = 20;
    for (let i = 0; i < 500; i++) { run(1); if (a.p.stats.health < was) hits.push(was - a.p.stats.health); a.p.stats.health = was = 20; a.p.stats.fire = 0; }
    expect(hits.length).toBeGreaterThan(6); expect(Math.min(...hits)).toBeGreaterThanOrEqual(2.99); expect(Math.max(...hits)).toBeLessThanOrEqual(8.01); expect(Math.max(...hits)).toBeGreaterThan(5);
    const thrown = a.of('knockback').filter((k) => k.add); expect(thrown.length).toBeGreaterThan(5); expect(thrown.some((k) => Math.hypot(k.vx, k.vz) > 0.3)).toBe(true);
    expect(a.of('knockback').length / hits.length).toBeLessThanOrEqual(2.01);
  });
  it('shun warped fungus', () => {
    const { join, mob, run, w } = setup(); join('p', 20.5, 64, 20.5); w.setBlock(0, 63, 0, B.WARPED.nylium); w.setBlock(0, 64, 0, B.WARPED.fungus); const h = mob('hoglin', 3, 0); let near = 0; run(120);
    for (let i = 0; i < 200; i++) { run(1); if (Math.hypot(h.x - 0.5, h.z - 0.5) < 4) near++; } expect(near).toBeLessThan(60);
  });
  it('breed with crimson fungus; the young run rather than fight, and drop nothing', () => {
    const { s, join, mob, run, items } = setup({ mode: 'creative' }); const a = join(); const x = mob('hoglin', 2, 1), y = mob('hoglin', 3, 1); a.hold('crimson_fungus', 2);
    expect(s.interactEntity(a.p, x.id)).toBe(true); expect(s.interactEntity(a.p, y.id)).toBe(true); run(200);
    const young = [...s.mobs.mobs.values()].filter((m) => m.baby); expect(young.length).toBe(1); expect(young[0].type).toBe('hoglin'); expect(young[0].width).toBeLessThan(0.8);
    s.mobs.hurt(young[0], 1, { cause: 'player', player: { id: 'p', x: 0.5, z: 0.5 } }); expect(young[0].fleeing?.from).toBe('p');
    s.entities.items.clear(); s.mobs.hurt(young[0], 1000, { cause: 'generic' }); run(25); expect(items()).toEqual([]);
  });
  it('are hunted by piglins', () => {
    const { mob, until } = setup(); const p = mob('piglin', 0, 0); p.setEquip('mainhand', { item: 'blockbound:golden_sword', count: 1 }); const h = mob('hoglin', 5, 0); h.health = 6;
    expect(until(() => p.target === `mob:${h.id}`, 60)).toBeGreaterThanOrEqual(0); expect(until(() => !h.alive, 600)).toBeGreaterThan(0);
  });
  it('become zoglins above, which go for anything alive', () => {
    const { s, mob, run, until } = setup({ dim: OVERWORLD }); mob('hoglin', 0, 0); run(303); const z = [...s.mobs.mobs.values()][0]; expect(z.type).toBe('zoglin');
    const c = mob('cow', 4, 0); expect(until(() => !c.alive || c.health < 10, 300)).toBeGreaterThan(0);
  });
});

describe('striders', () => {
  const pool = (w: ReturnType<typeof setup>['w'], r = 12) => { for (let x = -r; x <= r; x++) for (let z = -r; z <= r; z++) { w.setBlock(x, 63, z, B.LAVA); w.setBlock(x, 62, z, B.LAVA); } };
  it('walk on lava, warm; and shiver off it', () => {
    const { mob, run, w } = setup(); pool(w); const m = mob('strider', 0.5, 0.5); run(20);
    expect(m.y).toBeCloseTo(63.5, 1); expect(m.cold).toBe(false); expect(m.health).toBe(20); let lo = 99; const at = { x: m.x, z: m.z }; let far = 0;
    for (let i = 0; i < 900; i++) { run(1); lo = Math.min(lo, m.y); far = Math.max(far, Math.hypot(m.x - at.x, m.z - at.z)); } expect(lo).toBeGreaterThan(63.2); expect(far).toBeGreaterThan(2);
    const o = setup(); const n = o.mob('strider', 0.5, 0.5); o.run(5); expect(n.cold).toBe(true); expect(n.moveSpeed).toBeCloseTo(0.175 * 0.66, 3);
  });
  it('make for lava when there is some near', () => {
    const { mob, until, run, w } = setup(); for (let x = 4; x < 9; x++) for (let z = -2; z < 3; z++) w.setBlock(x, 63, z, B.LAVA); const m = mob('strider', 0.5, 0.5); run(3); expect(until(() => !m.cold, 400)).toBeGreaterThan(0);
  });
  it('are saddled, sat on, and led by a warped fungus on a stick', () => {
    const { s, join, mob, run, w } = setup(); pool(w, 45); const a = join('p', 0.5, 64, 2.5); const m = mob('strider', 0.5, 0.5); m.noAi = true; run(5);
    expect(s.interactEntity(a.p, m.id)).toBe(false); a.hold('saddle'); expect(s.interactEntity(a.p, m.id)).toBe(true); expect(a.has('saddle')).toBe(0); expect(m.steed!.saddle).not.toBeNull();
    a.p.x = m.x; a.p.z = m.z + 1.5; a.p.y = m.y; a.p.inventory.slots[0] = null; expect(s.interactEntity(a.p, m.id)).toBe(true); expect(a.p.riding).toBe(m.id);
    m.noAi = false; a.hold('warped_fungus_on_a_stick'); run(2); expect(m.lured).toBe(true);
    const go = (n: number) => { const z = m.z; for (let i = 0; i < n; i++) { a.send({ t: 'ride', forward: 0, strafe: 0, yaw: 0, pitch: 0 } as ClientMessage); run(1); } return z - m.z; };
    go(20); const plain = go(40); expect(plain).toBeGreaterThan(2); expect(a.p.stats.health).toBe(20); expect(a.p.stats.fire).toBe(0);
    expect(s.useItem(a.p, 0, 0)).toBe(true); expect(a.p.inventory.selectedStack()!.damage).toBe(1); expect(s.useItem(a.p, 0, 0)).toBe(false); m.spurtFor = 140; const fast = go(70); expect(fast / 70).toBeGreaterThan(plain / 40 * 1.3);
    a.hold('stick'); run(2); expect(m.lured).toBe(false); s.mobs.hurt(m, 1000, { cause: 'generic' }); run(3); expect(a.p.riding).toBeNull();
  });
  it('breed with warped fungus, and leave string and their saddle', () => {
    const { s, join, mob, run, items } = setup(); const a = join(); const x = mob('strider', 1.5, 1.5), y = mob('strider', 2.5, 1.5); a.hold('warped_fungus', 2); expect(s.interactEntity(a.p, x.id)).toBe(true); expect(s.interactEntity(a.p, y.id)).toBe(true); expect(a.has('warped_fungus')).toBe(0); run(150);
    expect([...s.mobs.mobs.values()].filter((m) => m.baby).length).toBe(1);
    x.steed!.saddle = { item: 'blockbound:saddle', count: 1 }; s.mobs.hurt(x, 1000, { cause: 'generic' }); const st = items(); expect(st.filter((i) => i.item === 'blockbound:saddle').length).toBe(1); expect(st.find((i) => i.item === 'blockbound:string')!.count).toBeGreaterThanOrEqual(2);
  });
});

describe('endermen and pearls', () => {
  it('come for whoever looks them in the eye, and only then', () => {
    const { join, mob, run } = setup(); const a = join(); const m = mob('enderman', 0.5, -10); a.p.yaw = Math.PI; m.noAi = false; run(60); expect(m.target).toBeNull();
    const look = () => { const dx = m.x - a.p.x, dy = m.eyeY - (a.p.y + 1.62), dz = m.z - a.p.z; a.p.yaw = Math.atan2(-dx, -dz); a.p.pitch = Math.atan2(dy, Math.hypot(dx, dz)); };
    for (let i = 0; i < 10; i++) { look(); run(1); } expect(m.target).toBe('p');
  });
  it('are never hit by what flies, and hate water', () => {
    const { s, mob } = setup(); const m = mob('enderman', 0.5, 0.5); const x = m.x; expect(s.mobs.hurt(m, 6, { cause: 'arrow' })).toBe(0); expect(m.health).toBe(40); expect(m.x !== x).toBe(true); expect(s.mobs.events.some((e) => e.event === 'blink')).toBe(true);
    expect(MOBS.enderman.hatesWater).toBe(true);
  });
  it('always land on ground with room for them', () => {
    const { s, mob, w } = setup(); const m = mob('enderman', 0.5, 0.5); for (let x = -30; x < 30; x += 3) for (let z = -30; z < 30; z += 3) w.setBlock(x, 65, z, B.STONE);
    for (let i = 0; i < 100; i++) { s.mobs.hurt(m, 1, { cause: 'arrow' }); expect(Number.isNaN(B.COLLISION[w.getBlock(Math.floor(m.x), Math.floor(m.y), Math.floor(m.z)) * 6])).toBe(true); expect(Number.isNaN(B.COLLISION[w.getBlock(Math.floor(m.x), Math.floor(m.y) - 1, Math.floor(m.z)) * 6])).toBe(false); }
  });
  it('carry a block about, and drop it once', () => {
    const { s, mob, run, w, items } = setup(); for (let x = -8; x < 9; x++) for (let z = -8; z < 9; z++) { w.setBlock(x, 63, z, B.GRASS_BLOCK); if ((x + z) % 3 === 0) w.setBlock(x, 64, z, B.DIRT); }
    const m = mob('enderman', 0.5, 1.5); for (let i = 0; i < 3000 && !m.carried; i++) run(1); expect(['blockbound:dirt', 'blockbound:grass_block']).toContain(m.carried); expect(m.extra()?.offhand).toBe(m.carried);
    s.mobs.hurt(m, 1000, { cause: 'generic' }); run(25); expect(items().filter((i) => /dirt|grass_block/.test(i.item)).length).toBe(1);
  });
  it('a pearl takes its thrower there, for the price of a fall', () => {
    const { s, join, until } = setup(); const a = join(); a.hold('ender_pearl', 2); expect(s.throwHeld(a.p, 0, 0.3)).toBe(true); expect(s.throwHeld(a.p, 0, 0.3)).toBe(false); expect(a.has('ender_pearl')).toBe(1);
    until(() => s.entities.thrown.size === 0, 200); expect(a.p.z).toBeLessThan(-10); expect(a.p.y).toBeLessThan(66); expect(a.p.stats.health).toBe(15); expect(a.of('teleport').length).toBe(1);
  });
});

describe('spawning', () => {
  const spawnIn = (biome: string, ticks: number, o: { difficulty?: 'normal' | 'peaceful'; prepare?: (w: ReturnType<typeof setup>['w']) => void } = {}) => {
    const x = setup({ difficulty: o.difficulty }); const id = biomeByName(`blockbound:${biome}`)!.id;
    for (const c of x.w.allChunks()) c.biomes.fill(id);
    o.prepare?.(x.w);
    x.s.spawn = { x: 1000, y: 64, z: 1000 };
    x.join('p', 40.5, 64, 40.5); x.s.mobs.spawning = true;
    const seen = new Map<string, number>(); const ids = new Set<number>();
    for (let i = 0; i < ticks; i++) { x.run(1); heal([...x.s.players.values()][0]); const now = [...x.s.mobs.mobs.values()]; for (const m of now) if (!ids.has(m.id)) { ids.add(m.id); if (o.difficulty !== 'peaceful' || !m.vehicle) seen.set(m.type, (seen.get(m.type) ?? 0) + 1); } if (i % 40 === 39) for (const m of now) x.s.mobs.remove(m); }
    return seen;
  };
  it('each biome has its own', () => {
    const got = Object.fromEntries(NETHER_BIOMES.map((b) => [b, [...spawnIn(b, 500).keys()].sort()]));
    const allowed: Record<string, string[]> = { nether_wastes: ['zombified_piglin', 'piglin', 'ghast', 'magma_cube', 'enderman'], soul_sand_valley: ['skeleton', 'ghast', 'enderman'], basalt_deltas: ['magma_cube', 'ghast'], crimson_forest: ['hoglin', 'piglin', 'zombified_piglin'], warped_forest: ['enderman'] };
    for (const b of NETHER_BIOMES) for (const t of got[b]) expect(allowed[b], `${t} in ${b}`).toContain(t);
    expect(got.nether_wastes).toContain('zombified_piglin'); expect(got.basalt_deltas).toContain('magma_cube'); expect(got.crimson_forest).toContain('hoglin'); expect(got.crimson_forest).toContain('piglin'); expect(got.warped_forest).toEqual(['enderman']);
  }, 20_000);
  // Since 26.2 piglins and hoglins live on Peaceful as well, and harm nobody there.
  it('only the harmless on Peaceful: striders, piglins and hoglins', () => {
    const lava = (w: ReturnType<typeof setup>['w']) => { for (let x = -48; x < 64; x++) for (let z = -48; z < 64; z++) { w.setBlock(x, 63, z, B.LAVA); } };
    // (A zombified piglin that comes up on a strider's back is gone the tick after, as in Java.)
    const got = [...spawnIn('nether_wastes', 2400, { difficulty: 'peaceful', prepare: lava }).keys()]; expect(got.filter((t) => !['strider', 'piglin', 'hoglin'].includes(t))).toEqual([]);
    expect([...spawnIn('crimson_forest', 500, { difficulty: 'peaceful' }).keys()].sort()).toEqual(['hoglin', 'piglin']);
  }, 30000);
  it('which stay when it becomes peaceful, and leave people alone', () => {
    for (const type of ['piglin', 'hoglin'] as const) {
      const x = setup(), p = x.join('p', 5.5, 64, 5.5).p, m = x.s.mobs.spawn(type, 8.5, 64, 5.5)!, blaze = x.s.mobs.spawn('blaze', 2.5, 70, 5.5)!; heal(p);
      x.s.setDifficulty('peaceful'); x.run(300);
      expect(x.s.mobs.mobs.has(m.id)).toBe(true); expect(x.s.mobs.mobs.has(blaze.id)).toBe(false); expect(p.stats.health).toBe(20); expect(m.target).toBeFalsy();
      x.s.setDifficulty('normal'); x.run(200); expect(p.stats.health).toBeLessThan(20);
    }
  });
  it('come armed as they should', () => {
    const { s } = setup(); const some = (t: MobType) => Array.from({ length: 200 }, () => s.mobs.spawnFinalized(t, 5, 64, 5, 0, 'natural'));
    const pig = some('piglin'), grown = pig.filter((m) => !m.baby); expect(pig.length - grown.length).toBeGreaterThan(20); expect(new Set(grown.map((m) => m.held))).toEqual(new Set(['blockbound:crossbow', 'blockbound:golden_sword', 'blockbound:golden_spear'])); expect(pig.filter((m) => m.baby).every((m) => !m.held)).toBe(true);
    expect(some('wither_skeleton').every((m) => m.held === 'blockbound:stone_sword')).toBe(true); const zp = some('zombified_piglin').map((m) => m.held); expect(new Set(zp)).toEqual(new Set(['blockbound:golden_sword', 'blockbound:golden_spear'])); expect(zp.filter((h) => h === 'blockbound:golden_spear').length).toBeLessThan(30);
    const st = some('strider'); expect(st.some((m) => m.passengers.some((r) => r.type === 'zombified_piglin'))).toBe(true); expect(st.some((m) => m.passengers.some((r) => r.type === 'strider' && r.baby))).toBe(true);
    expect(new Set(some('magma_cube').map((m) => m.variant)).size).toBeGreaterThan(1);
  });
});

describe('Soul Speed', () => {
  it('is given by piglins, not sold or offered by a table', async () => {
    const { ENCHANTMENTS, TABLE_POOL } = await import('../../src/inventory/enchantments');
    expect(ENCHANTMENTS.some((e) => e.id === 'soul_speed')).toBe(true); expect(TABLE_POOL.some((e) => e.id === 'soul_speed')).toBe(false);
  });
});
