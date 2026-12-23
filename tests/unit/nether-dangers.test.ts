import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import type { ClientMessage, ServerMessage } from '../../src/game/protocol';
import { Dimensions, type Realm } from '../../src/server/Dimensions';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import { blastedCells, exposure } from '../../src/server/explosions';
import { protection } from '../../src/inventory/enchantments';
import { blockByName } from '../../src/world/blocks';
import { NETHER, OVERWORLD, type DimensionType } from '../../src/world/dimensions';
import { flatWorld } from './helpers';

/** The Nether (or somewhere else) with a floor of netherrack at y 63, its top at 64. */
function setup(o: { mode?: 'survival' | 'creative'; dim?: DimensionType; floor?: number; difficulty?: 'easy' | 'normal' | 'hard' } = {}) {
  const w = flatWorld(3, 64, o.dim ?? NETHER);
  for (let x = -24; x < 24; x++) for (let z = -24; z < 24; z++) w.setBlock(x, 63, z, o.floor ?? B.NETHERRACK);
  const s = new GameServer(w, { seed: 9, difficulty: o.difficulty ?? 'normal' });
  s.mobs.spawning = false;
  const join = (id = 'p', x = 0.5, y = 64, z = 0.5) => {
    const messages: ServerMessage[] = [];
    const p: ServerPlayer = createServerPlayer({ id, x, y, z, gameMode: o.mode ?? 'survival', send: (m) => { messages.push(structuredClone(m)); } });
    p.onGround = true;
    s.addPlayer(p);
    const hold = (item: string, count = 1) => { p.inventory.slots[p.inventory.selected] = { item: `blockbound:${item}`, count }; };
    const use = (bx: number, by: number, bz: number, face = 2) => s.useOnBlock(p, bx, by, bz, face);
    return { p, messages, hold, use, of: <T extends ServerMessage['t']>(t: T) => messages.filter((m): m is Extract<ServerMessage, { t: T }> => m.t === t), send: (m: ClientMessage) => s.handle(id, m) };
  };
  const run = (n: number) => { for (let i = 0; i < n; i++) s.tick(); };
  const cells = (id: number) => { let n = 0; for (const c of w.allChunks()) for (const sec of c.sections) if (sec) for (const v of sec) if (v === id) n++; return n; };
  return { w, s, join, run, cells };
}

describe('explosions', () => {
  it('take soft ground and leave obsidian; what water covers is safe', () => {
    const { w, s } = setup();
    w.setBlock(1, 63, 0, B.OBSIDIAN); w.setBlock(-1, 63, 0, blockByName('blockbound:ancient_debris')!.id);
    s.explode({ x: 0.5, y: 64.2, z: 0.5, power: 5, breaks: true, cause: 'explosion' });
    expect(w.getBlock(0, 63, 0)).toBe(B.AIR);
    expect(w.getBlock(2, 63, 2)).toBe(B.AIR);
    expect(w.getBlock(1, 63, 0)).toBe(B.OBSIDIAN);
    expect(B.BLOCKS[w.getBlock(-1, 63, 0)].name).toBe('blockbound:ancient_debris');
    expect(w.getBlock(12, 63, 0)).toBe(B.NETHERRACK);
    const o = setup({ dim: OVERWORLD });
    for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) for (let y = 64; y < 67; y++) o.w.setBlock(x, y, z, B.WATER);
    expect(blastedCells(o.s, { x: 0.5, y: 65, z: 0.5, power: 4 })).toEqual([]);
  });
  it('a stone wall gives more shelter than a dirt one', () => {
    const mean = (id: number) => { const { w, s } = setup({ floor: id }); for (let y = 40; y < 63; y++) for (let x = -8; x < 9; x++) for (let z = -8; z < 9; z++) w.setBlock(x, y, z, id); let n = 0; for (let i = 0; i < 5; i++) n += blastedCells(s, { x: 0.5, y: 64.1, z: 0.5, power: 4 }).length; return n / 5; };
    const dirt = mean(B.DIRT), stone = mean(B.STONE), planks = mean(B.OAK_PLANKS);
    expect(stone).toBeLessThan(planks); expect(planks).toBeLessThan(dirt);
  });
  it('leave about one item in as many as they are strong', () => {
    const { w, s } = setup({ floor: B.STONE });
    const gone0 = 48 * 48;
    s.explode({ x: 0.5, y: 64.1, z: 0.5, power: 5, breaks: true, cause: 'explosion' });
    let stone = 0; for (let x = -24; x < 24; x++) for (let z = -24; z < 24; z++) if (w.getBlock(x, 63, z) === B.STONE) stone++;
    const broken = gone0 - stone, dropped = [...s.entities.items.values()].filter((e) => e.stack.item === 'blockbound:cobblestone').reduce((n, e) => n + e.stack.count, 0);
    expect(broken).toBeGreaterThan(15);
    expect(dropped).toBeGreaterThan(0);
    expect(dropped / broken).toBeLessThan(0.5);
  });
  it('a door or a bed goes whole and never drops twice', () => {
    for (let i = 0; i < 12; i++) {
      const { w, s, join } = setup({ dim: OVERWORLD, floor: B.OBSIDIAN });
      const { p, hold, use } = join('p', 3.5, 64, 0.5);
      hold('white_bed'); p.yaw = 0; expect(use(0, 63, 0)).toBe(true);
      s.explode({ x: 0.5, y: 65.5, z: 0.5, power: 1, breaks: true, cause: 'explosion' });
      const beds = [...w.allChunks()].flatMap((c) => c.sections).reduce((n, sec) => n + (sec ? sec.filter((v) => B.BLOCKS[v].bedPart).length : 0), 0);
      expect([0, 2]).toContain(beds);
      expect([...s.entities.items.values()].reduce((n, e) => n + e.stack.count, 0)).toBeLessThanOrEqual(beds ? 0 : 1);
    }
  });
  it('hurt and fling by nearness, and not from behind a wall', () => {
    const { w, s, join } = setup();
    const near = join('a', 2.5), far = join('b', 7.5), safe = join('c', -4.5);
    for (let y = 64; y < 68; y++) for (let z = -3; z < 4; z++) w.setBlock(-3, y, z, B.OBSIDIAN);
    expect(exposure(s, { x: 0.5, y: 64.5, z: 0.5 }, safe.p.x, 64, 0.5, 0.3, 1.8)).toBe(0);
    s.explode({ x: 0.5, y: 64.5, z: 0.5, power: 5, breaks: false, cause: 'explosion' });
    expect(near.p.stats.dead).toBe(true);
    const [a, b] = [near, far].map((x) => x.of('hurt')[0].amount);
    expect(a).toBeGreaterThan(b);
    const k = far.of('knockback')[0];
    expect(k).toMatchObject({ add: true }); expect(k.vx).toBeGreaterThan(0.1); expect(k.vy).toBeGreaterThan(0);
    // Out of its sight: a single point of harm and no push.
    expect(safe.of('hurt')[0].amount).toBeLessThanOrEqual(1);
    expect(safe.of('knockback')).toEqual([]);
    expect(far.of('explosion')).toHaveLength(1);
    for (const q of [near, far, safe]) expect(q.p.x).toBe(q === near ? 2.5 : q === far ? 7.5 : -4.5);
  });
  it('count with the difficulty, creative players and Blast Protection', () => {
    const hit = (o: Parameters<typeof setup>[0], armor?: string) => {
      const { s, join } = setup(o), j = join('a', 7.5);
      if (armor) j.p.inventory.armor[1] = { item: armor, count: 1, ench: { blast_protection: 4 } } as never;
      s.explode({ x: 0.5, y: 64.5, z: 0.5, power: 5, breaks: false, cause: 'explosion' });
      return { harm: j.of('hurt')[0]?.amount ?? 0, push: j.of('knockback')[0]?.vx ?? 0 };
    };
    const n = hit({}), e = hit({ difficulty: 'easy' }), h = hit({ difficulty: 'hard' }), c = hit({ mode: 'creative' });
    expect(e.harm).toBeLessThan(n.harm); expect(h.harm).toBeGreaterThan(n.harm);
    expect(c.harm).toBe(0); expect(c.push).toBeGreaterThan(0);
    const a = hit({}, 'blockbound:iron_chestplate');
    expect(a.harm).toBeLessThan(n.harm); expect(a.push).toBeCloseTo(n.push * 0.4, 5);
    expect(protection([{ item: 'x', ench: { blast_protection: 4 } } as never], 'badRespawn')).toBeGreaterThan(0);
  });
  it('hurt mobs, and those behind it are remembered', () => {
    const { s } = setup();
    const m = s.mobs.spawn('zombie', 3.5, 64, 0.5), by = s.mobs.spawn('skeleton', 20.5, 64, 0.5);
    s.explode({ x: 0.5, y: 64.5, z: 0.5, power: 2, breaks: false, cause: 'explosion', by });
    expect(m.health).toBeLessThan(m.maxHealth);
    expect(m.lastHurtBy).toBe(`mob:${by.id}`);
    expect(m.vx).toBeGreaterThan(0);
  });
});

describe('beds and anchors', () => {
  it('a bed blows up in the Nether with fire around it, and sets no home', () => {
    const { w, s, join, run, cells } = setup({ mode: 'creative' });
    const { p, use, hold, messages } = join('p', 2.5);
    hold('white_bed'); expect(use(0, 63, 0)).toBe(true);
    p.inventory.slots[p.inventory.selected] = null;
    expect(use(0, 64, 0)).toBe(true);
    expect(messages.some((m) => m.t === 'explosion')).toBe(true);
    expect(p.spawnPoint).toBeNull(); expect(p.sleeping).toBeNull();
    expect(B.BLOCKS[w.getBlock(0, 64, 0)].bedPart).toBeFalsy();
    let fires = 0; for (const id of B.FIRE_AGES) fires += cells(id);
    expect(fires).toBeGreaterThan(0);
    run(5);
    expect([...s.entities.items.values()].some((e) => e.stack.item === 'blockbound:white_bed')).toBe(false);
  });
  it('kills by the intentional design of the game', () => {
    const { join } = setup();
    const { use, hold, of, p } = join('p', 1.7);
    p.name = 'Kim';
    hold('white_bed'); use(0, 63, 0); use(0, 64, 0);
    expect(of('death')[0].message).toBe('Kim was killed by [Intentional Game Design]');
  });
  it('glowstone charges an anchor up to four; empty it does nothing', () => {
    const { w, join } = setup();
    const { p, use, hold } = join('p', 2.5);
    w.setBlock(0, 64, 0, B.RESPAWN_ANCHORS[0]);
    p.inventory.slots[p.inventory.selected] = null;
    expect(use(0, 64, 0)).toBe(false);
    hold('glowstone', 9);
    for (let i = 1; i <= 4; i++) { expect(use(0, 64, 0)).toBe(true); expect(w.getBlock(0, 64, 0)).toBe(B.RESPAWN_ANCHORS[i]); }
    expect(p.inventory.selectedStack()!.count).toBe(5);
    expect(p.spawnPoint).toBeNull();
    // Full: with glowstone in hand it is used like with anything else.
    expect(use(0, 64, 0)).toBe(true);
    expect(p.spawnPoint).toEqual({ x: 0, y: 64, z: 0, dimension: NETHER.id });
    expect(p.inventory.selectedStack()!.count).toBe(5);
  });
  it('brings the dead back, once for each charge', () => {
    const { w, s, join } = setup();
    const { p, messages } = join('p', 2.5);
    w.setBlock(0, 64, 0, B.RESPAWN_ANCHORS[2]);
    p.inventory.slots[p.inventory.selected] = null;
    s.useOnBlock(p, 0, 64, 0, 2);
    for (const left of [1, 0]) {
      p.x = 15.5;
      s.damage(p, 100, 'generic'); expect(p.stats.dead).toBe(true);
      s.respawn(p);
      expect(p.stats.dead).toBe(false);
      expect(Math.hypot(p.x - 0.5, p.z - 0.5)).toBeLessThan(1.5); expect(p.y).toBe(64);
      expect(w.getBlock(0, 64, 0)).toBe(B.RESPAWN_ANCHORS[left]);
    }
    s.damage(p, 100, 'generic'); s.respawn(p);
    expect(p.spawnPoint).toBeNull();
    expect(messages.some((m) => m.t === 'message' && m.text.startsWith('You have no home bed'))).toBe(true);
  });
  it('an anchor blows up in the overworld; under water it only hurts', () => {
    for (const wet of [false, true]) {
      const { w, join, of } = (() => { const a = setup({ dim: OVERWORLD, floor: B.DIRT }); return { ...a, of: 0 }; })();
      void of;
      const { use, p } = join('p', 3.5);
      w.setBlock(0, 64, 0, B.RESPAWN_ANCHORS[1]);
      if (wet) w.setBlock(1, 64, 0, B.WATER);
      p.inventory.slots[p.inventory.selected] = null;
      expect(use(0, 64, 0)).toBe(true);
      expect(w.getBlock(0, 64, 0)).toBe(B.AIR);
      expect(w.getBlock(0, 63, 1)).toBe(wet ? B.DIRT : B.AIR);
      expect(p.stats.health).toBeLessThan(20);
      expect(p.spawnPoint).toBeNull();
    }
  });
  it('someone who dies in the Nether comes back where the world begins, or at their anchor from the overworld', () => {
    const over = flatWorld(3, 64), hell = flatWorld(3, 64, NETHER);
    const main = new GameServer(over, { seed: 5 }), other = new GameServer(hell, { main, seed: 6 });
    main.mobs.spawning = other.mobs.spawning = false;
    const realm = (server: GameServer): Realm => ({ server, chunks: { hold: () => undefined, letGo: () => undefined, around: () => true } });
    const dims = new Dimensions(realm(main), [realm(other)]);
    const p = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode: 'survival', dimension: NETHER.id, send: () => undefined });
    dims.join(p);
    const run = (n: number) => { for (let i = 0; i < n; i++) dims.tick(); };
    const settle = () => dims.handle(p.id, { t: 'move', x: p.x, y: p.y, z: p.z, yaw: 0, pitch: 0, onGround: true, flying: false, tp: p.teleportId });
    settle(); expect(p.dimension).toBe(NETHER.id);
    p.inventory.slots[3] = { item: 'blockbound:quartz', count: 7 };
    other.damage(p, 100, 'lava'); expect(p.stats.dead).toBe(true);
    dims.handle(p.id, { t: 'respawn' }); run(3); settle();
    expect(p.dimension).toBe(OVERWORLD.id); expect(p.stats.health).toBe(20); expect(main.players.size).toBe(1); expect(other.players.size).toBe(0);
    // What they carried stayed behind.
    expect([...other.entities.items.values()].filter((e) => e.stack.item === 'blockbound:quartz').reduce((n, e) => n + e.stack.count, 0)).toBe(7);
    expect(p.inventory.slots[3]).toBeNull();
    hell.setBlock(5, 64, 5, B.RESPAWN_ANCHORS[1]);
    p.spawnPoint = { x: 5, y: 64, z: 5, dimension: NETHER.id };
    main.damage(p, 100, 'generic'); dims.handle(p.id, { t: 'respawn' }); run(3); settle();
    expect(p.dimension).toBe(NETHER.id); expect(Math.hypot(p.x - 5.5, p.z - 5.5)).toBeLessThan(1.5);
    expect(hell.getBlock(5, 64, 5)).toBe(B.RESPAWN_ANCHORS[0]);
  });
});

describe('heat', () => {
  it('magma hurts whoever stands on it, but not sneaking, in frosty boots or with Fire Resistance', () => {
    const { w, join, run } = setup();
    for (let x = -3; x < 4; x++) for (let z = -3; z < 4; z++) w.setBlock(x, 63, z, B.MAGMA_BLOCK);
    const plain = join('a'), low = join('b', 1.5), boots = join('c', 2.5), proof = join('d', -0.5);
    low.p.sneaking = true;
    boots.p.inventory.armor[3] = { item: 'blockbound:iron_boots', count: 1, ench: { frost_walker: 1 } } as never;
    proof.p.stats.addEffect('fire_resistance', 1000);
    run(45);
    const hurts = plain.of('hurt').filter((h) => h.cause === 'hotFloor');
    expect(hurts.length).toBeGreaterThanOrEqual(4); expect(hurts.length).toBeLessThanOrEqual(5);
    expect(plain.p.stats.fire).toBe(0);
    for (const q of [low, boots, proof]) expect(q.of('hurt')).toEqual([]);
  });
  it('soul fire burns twice as hot, and neither spreads nor dies', () => {
    const harm = (soul: boolean) => {
      const { w, join, run } = setup({ floor: soul ? B.SOUL_SOIL : B.NETHERRACK });
      const { hold, use, of } = join('p', 0.5, 64, 2.5), v = join('v');
      hold('flint_and_steel'); expect(use(0, 63, 0)).toBe(true);
      expect(w.getBlock(0, 64, 0) === B.SOUL_FIRE).toBe(soul);
      run(1); void of;
      return { first: v.of('hurt')[0].amount, w, run };
    };
    expect(harm(false).first).toBe(1);
    const s = harm(true);
    expect(s.first).toBe(2);
    s.w.setBlock(1, 64, 0, B.OAK_PLANKS);
    s.run(1500);
    expect(s.w.getBlock(0, 64, 0)).toBe(B.SOUL_FIRE); expect(s.w.getBlock(1, 64, 0)).toBe(B.OAK_PLANKS);
    s.w.setBlock(0, 63, 0, B.NETHERRACK); s.run(2);
    expect(s.w.getBlock(0, 64, 0)).not.toBe(B.SOUL_FIRE);
  });
  it('water boils away out of its bucket, and ice melts to nothing', () => {
    const { w, s, join } = setup();
    const { p, hold, of } = join();
    hold('water_bucket');
    expect(s.useItem(p, 0, -Math.PI / 2 + 0.01)).toBe(true);
    expect(w.getBlock(0, 64, 0)).toBe(B.AIR); expect(p.inventory.selectedStack()!.item).toBe('blockbound:bucket');
    expect(of('fx').some((m) => m.kind === 'boil')).toBe(true);
    w.setBlock(2, 64, 0, B.ICE); hold('stone_pickaxe');
    s.breakBlock(p, 2, 64, 0);
    expect(w.getBlock(2, 64, 0)).not.toBe(B.WATER);
    hold('lava_bucket');
    expect(s.useItem(p, 0.6, -0.9)).toBe(true);
    expect([...w.allChunks()].some((c) => c.sections.some((sec) => sec?.includes(B.LAVA)))).toBe(true);
  });
  it('netherite lies in lava unharmed, other things burn', () => {
    const { w, s, run } = setup();
    for (let x = -2; x < 3; x++) for (let z = -2; z < 3; z++) w.setBlock(x, 63, z, B.LAVA);
    s.entities.popResource(0, 63, 0, { item: 'blockbound:netherite_ingot', count: 1 });
    s.entities.popResource(0, 63, 0, { item: 'blockbound:diamond', count: 1 });
    run(60);
    expect([...s.entities.items.values()].map((e) => e.stack.item)).toEqual(['blockbound:netherite_ingot']);
  });
  it('a fire charge lights a fire and is gone', () => {
    const { w, join } = setup();
    const { p, hold, use } = join('p', 2.5);
    hold('fire_charge', 2); expect(use(0, 63, 0)).toBe(true);
    expect(B.isFire(w.getBlock(0, 64, 0))).toBe(true); expect(p.inventory.selectedStack()!.count).toBe(1);
  });
});
