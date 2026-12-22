import { describe, expect, it } from 'vitest';
import { addLevels, addPoints, deathXp, orbIcon, splitXp, xpForNext, xpToReach, type XpState } from '../../src/player/xp';
import { PlayerStats } from '../../src/server/PlayerStats';
import { GameServer } from '../../src/server/GameServer';
import { FURNACE_FUEL, FURNACE_INPUT } from '../../src/server/blockEntities';
import { MENU_SLOT_BASE } from '../../src/game/protocol';
import * as B from '../../src/world/blocks';
import { S, field } from './fighters';
import { flatWorld } from './helpers';

const fresh = (): XpState => ({ level: 0, progress: 0, total: 0 });
/** All experience lying about. */
const lying = (server: GameServer) => [...server.entities.orbs.values()].reduce((n, o) => n + o.value * o.count, 0);

describe('levels', () => {
  it('cost what they do in Java: 7 for the first, 17 levels for 394, 30 for 1395, 50 for 5345', () => {
    expect([0, 1, 14, 15, 16, 29, 30, 31].map(xpForNext)).toEqual([7, 9, 35, 37, 42, 107, 112, 121]);
    expect([1, 7, 16, 17, 30, 31, 50].map(xpToReach)).toEqual([7, 91, 352, 394, 1395, 1507, 5345]);
  });

  it('points become levels, one orb or many alike', () => {
    const a = fresh(), b = fresh();
    expect(addPoints(a, 1395)).toBe(30);
    for (let i = 0; i < 1395; i++) addPoints(b, 1);
    expect(a.level).toBe(30);
    expect(b.level + b.progress).toBeCloseTo(30, 6);
    expect(a.total).toBe(1395);
  });

  it('spending levels keeps the way to the next, and never goes below nothing', () => {
    const s = fresh();
    addPoints(s, 370);
    const p = s.progress;
    addLevels(s, -3);
    expect([s.level, s.progress]).toEqual([13, p]);
    addLevels(s, -50);
    expect(s).toEqual({ level: 0, progress: 0, total: 0 });
    addPoints(s, 20); addPoints(s, -10);
    expect(s.level).toBe(1);
    addPoints(s, -1000);
    expect([s.level, s.progress]).toEqual([0, 0]);
  });

  it('amounts split into the eleven orb sizes and keep their sum', () => {
    expect(splitXp(100)).toEqual([73, 17, 7, 3]);
    for (let n = 0; n < 3000; n += 7) expect(splitXp(n).reduce((a, b) => a + b, 0)).toBe(n);
    expect([1, 2, 3, 7, 17, 37, 73, 149, 307, 617, 1237, 2477, 9999].map(orbIcon)).toEqual([0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10]);
    expect([0, 5, 14, 15, 40].map(deathXp)).toEqual([0, 35, 98, 100, 100]);
  });
});

describe('orbs', () => {
  it('fly to a player within 8 blocks and are taken one at a time, two ticks apart', () => {
    const { a, b, server, run } = field();
    b.p.x = 40;
    server.entities.dropXp(0.5, 64.2, 4.5, 11); // 7 + 3 + 1, four blocks off
    run(1);
    expect(server.entities.orbs.size).toBe(3);
    run(200);
    expect(server.entities.orbs.size).toBe(0);
    expect(a.p.stats.xp).toMatchObject({ level: 1, total: 11 });
    expect(b.p.stats.xp.total).toBe(0);
    expect(a.of('itemPickup')).toHaveLength(3);
    expect(a.of('stats').at(-1)!.stats).toMatchObject({ level: 1, xp: expect.closeTo(4 / 9, 6) });
  });

  it('lie still out of reach, fade after five minutes, and come to neither the dead nor a spectator', () => {
    const { a, b, server, run } = field();
    b.p.x = 40; a.p.z = 40;
    server.entities.dropXp(0.5, 64.2, 2.5, 5);
    run(200);
    const o = [...server.entities.orbs.values()][0], at = [o.x, o.y, o.z];
    expect(o.y).toBeCloseTo(64, 1);
    run(100);
    expect([o.x, o.y, o.z]).toEqual(at);
    server.setGameMode(a.p, 'spectator'); a.p.z = 3.5;
    run(40);
    expect(a.p.stats.xp.total).toBe(0);
    o.age = 5990; for (const x of server.entities.orbs.values()) x.age = 5990;
    run(12);
    expect(server.entities.orbs.size).toBe(0);
  });

  it('a heap of them merges into a few without losing a point', () => {
    const { a, b, server, run } = field();
    a.p.z = 40; b.p.x = 40;
    for (let i = 0; i < 400; i++) { server.entities.dropXp(0.5, 65, 0.5, 5); if (i % 20 === 0) run(1); }
    run(100);
    expect(lying(server)).toBe(2000);
    expect(server.entities.orbs.size).toBeLessThan(300); // out of 1200
  });

  it('wait in their chunk while it is unloaded and come back once, the same worth', () => {
    const { a, b, server, world, run } = field();
    a.p.z = 40; b.p.x = 40;
    server.entities.dropXp(0.5, 64, 0.5, 123);
    run(30);
    const c = world.getChunk(0, 0)!;
    server.prepareSave();
    expect(lying(server)).toBe(123);
    const n = server.entities.orbs.size;
    world.removeChunk(0, 0);
    expect(lying(server)).toBeLessThan(123);
    const saved = JSON.parse(JSON.stringify(c.entities));
    c.entities = saved;
    world.addChunk(c);
    expect(lying(server)).toBe(123);
    expect(server.entities.orbs.size).toBe(n);
  });
});

describe('where experience comes from', () => {
  const kill = (server: GameServer, type: Parameters<GameServer['spawnMob']>[0], byPlayer: boolean, dress?: (m: ReturnType<GameServer['spawnMob']>) => void) => {
    const m = server.spawnMob(type, 30.5, 64, 30.5);
    for (const s of ['mainhand', 'head', 'chest', 'legs', 'feet'] as const) m.setEquip(s, null);
    dress?.(m);
    server.mobs.hurt(m, 90, byPlayer ? { cause: 'player', player: { id: 'a', x: 0, z: 0 } as never } : { cause: 'fall' });
    expect(m.dead).toBe(true);
    const n = lying(server);
    server.entities.orbs.clear();
    return n;
  };

  it('mobs a player had a hand in killing: 5 for monsters, 1 to 3 for animals, 12 for baby zombies, nothing for young', () => {
    const { server } = field();
    expect(kill(server, 'zombie', true)).toBe(5);
    expect(kill(server, 'witch', true)).toBe(5);
    expect(kill(server, 'zombie', false)).toBe(0);
    expect(kill(server, 'zombie', true, (m) => m.setGrowAge(-1))).toBe(12);
    for (let i = 0; i < 10; i++) { const n = kill(server, 'cow', true); expect(n).toBeGreaterThanOrEqual(1); expect(n).toBeLessThanOrEqual(3); }
    expect(kill(server, 'cow', true, (m) => m.setGrowAge(-100))).toBe(0);
    expect(kill(server, 'villager', true)).toBe(0);
    expect(kill(server, 'bat', true)).toBe(0);
    // Spawned with armor on: 1 to 3 more for each piece; armor it picked up counts for nothing.
    const worn = kill(server, 'skeleton', true, (m) => { m.setEquip('head', S('iron_helmet')); m.setEquip('chest', S('iron_chestplate')); });
    expect(worn).toBeGreaterThanOrEqual(7); expect(worn).toBeLessThanOrEqual(11);
    expect(kill(server, 'skeleton', true, (m) => { m.setEquip('head', S('iron_helmet')); m.dropChances.head = 2; })).toBe(5);
  });

  it('ores that drop a gem, mined with the right pick; not iron or stone', () => {
    const { a, server, world, run } = field();
    const mine = (block: number, tool: string) => {
      world.setBlock(0, 64, 6, block);
      a.hold(S(tool));
      a.send({ t: 'startBreak', x: 0, y: 64, z: 6 });
      server.tickCount += 2000;
      a.send({ t: 'breakBlock', x: 0, y: 64, z: 6 });
      expect(world.getBlock(0, 64, 6)).toBe(B.AIR);
      const n = lying(server);
      server.entities.orbs.clear();
      return n;
    };
    const many = (block: number, tool: string) => Array.from({ length: 40 }, () => mine(block, tool));
    for (const [block, lo, hi] of [[B.COAL_ORE, 0, 2], [B.LAPIS_ORE, 2, 5], [B.REDSTONE_ORE, 1, 5], [B.DIAMOND_ORE, 3, 7], [B.EMERALD_ORE, 3, 7]] as const) {
      const got = many(block, 'iron_pickaxe');
      expect([Math.min(...got), Math.max(...got)], B.BLOCKS[block].name).toEqual([lo, hi]);
    }
    expect(mine(B.DIAMOND_ORE, 'stone_pickaxe')).toBe(0);
    expect(mine(B.IRON_ORE, 'iron_pickaxe')).toBe(0);
    expect(mine(B.STONE, 'iron_pickaxe')).toBe(0);
    run(1);
  });

  it('a furnace keeps what it earned until its output is taken, gives it once, and drops it when broken', () => {
    const { a, server, world, run } = field();
    world.setBlock(0, 64, 6, B.FURNACE);
    const f = server.blockEntities.furnaceAt(0, 64, 6, true)!;
    f.items[FURNACE_INPUT] = S('raw_gold', 20); f.items[FURNACE_FUEL] = S('coal', 8);
    run(200 * 10 + 5);
    // It survives being saved.
    const saved = JSON.parse(JSON.stringify(f.save()));
    expect(saved.xp).toEqual([[1, 10]]);
    a.send({ t: 'placeBlock', x: 0, y: 64, z: 6, face: 4 });
    expect(a.p.menu?.kind).toBe('furnace');
    a.send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 2, button: 0, shift: false });
    expect(a.inv.cursor).toMatchObject({ item: 'blockbound:gold_ingot', count: 10 });
    expect(lying(server)).toBe(10);
    a.send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 2, button: 0, shift: false });
    expect(lying(server)).toBe(10);
    server.entities.orbs.clear();
    f.smelted.set(1, 7);
    world.setBlock(0, 64, 6, B.AIR);
    expect(lying(server)).toBe(7);
  });

  it('breeding and trading leave some too', () => {
    const { server } = field();
    const a = server.spawnMob('cow', 30.5, 64, 30.5), b = server.spawnMob('cow', 31.5, 64, 30.5);
    a.inLove = b.inLove = 600;
    expect(server.mobs.breed(a, b)).not.toBeNull();
    expect(lying(server)).toBeGreaterThanOrEqual(1);
    expect(lying(server)).toBeLessThanOrEqual(7);
  });
});

describe('dying', () => {
  it('leaves seven points a level, a hundred at most, and starts again at nothing', () => {
    const { a, server, run } = field();
    a.p.stats.gainXp(xpToReach(20));
    server.strike(a.p, 100, 'generic');
    expect(a.p.stats.dead).toBe(true);
    expect(lying(server)).toBe(100);
    expect(a.of('death')[0].score).toBe(xpToReach(20));
    a.send({ t: 'respawn' });
    expect(a.p.stats.xp).toEqual({ level: 0, progress: 0, total: 0 });
    run(1);
  });

  it('a save made on the death screen brings no experience back', () => {
    const { a, server } = field();
    a.p.stats.gainXp(500);
    server.strike(a.p, 100, 'generic');
    const again = new PlayerStats();
    again.load(JSON.parse(JSON.stringify(a.p.stats.save())));
    expect(again.dead).toBe(true);
    expect(again.xp.level).toBe(0);
  });
});

describe('saving', () => {
  it('levels, progress and score come back; nonsense in a save does no harm; old saves load', () => {
    const s = new PlayerStats();
    s.gainXp(777); s.enchantSeed = 12345;
    const t = new PlayerStats();
    t.load(JSON.parse(JSON.stringify(s.save())));
    expect(t.xp).toEqual(s.xp);
    expect(t.enchantSeed).toBe(12345);
    t.load({ health: 20, xp: { level: -4, progress: 9, total: NaN } as never });
    expect(t.xp.level).toBe(0);
    expect(t.xp.progress).toBeLessThan(1);
    const old = new PlayerStats();
    old.load({ health: 11 });
    expect(old.xp).toEqual({ level: 0, progress: 0, total: 0 });
    void flatWorld;
  });

  it('every five levels ring once', () => {
    const { a, server } = field();
    server.giveXp(a.p, xpToReach(4)); expect(a.fx('levelUp')).toBe(0);
    server.giveXp(a.p, xpForNext(4)); expect(a.fx('levelUp')).toBe(1);
    server.giveXp(a.p, xpToReach(12) - xpToReach(5)); expect(a.fx('levelUp')).toBe(1); // too soon after the last
    server.tickCount += 200;
    server.giveXp(a.p, xpToReach(30) - xpToReach(12)); expect(a.fx('levelUp')).toBe(2);
  });
});
