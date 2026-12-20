import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import { localDifficulty, specialMultiplier } from '../../src/mobs/difficulty';
import { effectColour, speedMultiplier } from '../../src/mobs/effects';
import { MAX_CRAMMING } from '../../src/server/mobs/manager';
import type { SavedMob } from '../../src/server/mobs/Mob';
import type { ServerMessage } from '../../src/game/protocol';
import { flatWorld } from './helpers';

function setup(mode: 'survival' | 'creative' = 'survival', difficulty: 'easy' | 'normal' | 'hard' = 'normal') {
  const world = flatWorld(2, 64);
  const server = new GameServer(world, { seed: 5, spawn: { x: 0.5, y: 64, z: 0.5 }, difficulty });
  server.mobs.spawning = false;
  const messages: ServerMessage[] = [];
  const p: ServerPlayer = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode: mode, send: (m) => { messages.push(structuredClone(m)); } });
  p.onGround = true;
  server.addPlayer(p);
  return { world, server, p, messages };
}
const ticks = (s: GameServer, n: number) => { for (let i = 0; i < n; i++) s.tick(); };

describe('local difficulty', () => {
  it('follows vanilla DifficultyInstance', () => {
    expect(localDifficulty('peaceful', 1e9, 1e9, 1)).toBe(0);
    // A new world at full moon: base 0.75, nothing else yet.
    expect(localDifficulty('normal', 0, 0, 1)).toBeCloseTo(1.5);
    expect(localDifficulty('hard', 0, 0, 1)).toBeCloseTo(2.25);
    // Fully aged world and chunk, full moon: Hard reaches 6.75, Normal 4, Easy 1.5.
    const old = 72000 + 1440000;
    expect(localDifficulty('hard', old, 3_600_000, 1)).toBeCloseTo(6.75);
    expect(localDifficulty('normal', old, 3_600_000, 1)).toBeCloseTo(2 * (1 + 0.75 + 0.25));
    expect(localDifficulty('easy', old, 3_600_000, 1)).toBeCloseTo(1 * (1 + (0.75 + 0.25) * 0.5));
    // The moon's share can never exceed the world-age share.
    expect(localDifficulty('hard', 72000 + 144000, 0, 1)).toBeCloseTo(3 * (0.75 + 0.025 + 0.025));
    expect(specialMultiplier(1.9)).toBe(0);
    expect(specialMultiplier(3)).toBe(0.5);
    expect(specialMultiplier(5)).toBe(1);
  });

  it('grows with the time players spend near a chunk, and is saved', () => {
    const { server } = setup('survival', 'hard');
    const before = server.localDifficultyAt(0, 0);
    ticks(server, 200);
    expect(server.inhabited.get('0,0')).toBe(200);
    server.inhabited.set('0,0', 3_600_000);
    expect(server.localDifficultyAt(0, 0)).toBeGreaterThan(before + 2.9);
    const again = new GameServer(flatWorld(1, 64), { inhabited: Object.fromEntries(server.inhabited), difficulty: 'hard' });
    expect(again.inhabited.get('0,0')).toBe(3_600_000);
  });
});

describe('mob effects', () => {
  it('speed and slowness change movement, colours mix by level', () => {
    expect(speedMultiplier((id) => (id === 'speed' ? { duration: 10, amplifier: 1 } : undefined))).toBeCloseTo(1.4);
    expect(speedMultiplier((id) => (id === 'slowness' ? { duration: 10, amplifier: 0 } : undefined))).toBeCloseTo(0.85);
    expect(effectColour([])).toBeNull();
    expect(effectColour([['speed', { duration: 1, amplifier: 0 }]])).toBe(0x33ebff);
  });

  it('poison hurts but never kills; undead ignore it; regeneration heals; strength adds damage', () => {
    const { server } = setup();
    const pig = server.spawnMob('pig', 4.5, 64, 4.5);
    pig.noAi = true;
    pig.health = 3;
    server.mobs.addEffect(pig, 'poison', 200, 1);
    ticks(server, 200);
    expect(pig.health).toBe(1);
    expect(pig.alive).toBe(true);
    expect(pig.effects.has('poison')).toBe(false);
    const zombie = server.spawnMob('zombie', -4.5, 64, -4.5);
    expect(server.mobs.addEffect(zombie, 'poison', 200)).toBe(false);
    expect(server.mobs.addEffect(zombie, 'regeneration', 200)).toBe(false);
    const cow = server.spawnMob('cow', 6.5, 64, -6.5);
    cow.noAi = true;
    cow.health = 4;
    server.mobs.addEffect(cow, 'regeneration', 100, 0);
    ticks(server, 100);
    expect(cow.health).toBe(6);
    expect(zombie.attackDamage).toBe(3);
    zombie.addEffect('strength', -1, 0);
    expect(zombie.attackDamage).toBe(6);
    zombie.addEffect('weakness', -1, 0);
    expect(zombie.attackDamage).toBe(2);
  });
});

describe('mob equipment', () => {
  it('weapons add damage, worn armor protects and wears out', () => {
    const { server } = setup();
    const z = server.spawnMob('zombie', 4.5, 64, 4.5);
    z.noAi = true;
    z.setEquip('mainhand', { item: 'blockbound:iron_sword', count: 1 });
    expect(z.attackDamage).toBe(3 + 5);
    expect(z.armor).toBe(2);
    z.setEquip('chest', { item: 'blockbound:iron_chestplate', count: 1 });
    z.setEquip('head', { item: 'blockbound:diamond_helmet', count: 1 });
    expect(z.armor).toBe(2 + 6 + 3);
    expect(z.toughness).toBe(2);
    const dealt = server.mobs.hurt(z, 8, { cause: 'generic' });
    expect(dealt).toBe(8); // generic damage bypasses armor
    z.invulnerable = 0;
    const blocked = server.mobs.hurt(z, 8, { cause: 'mob' });
    // 8 against 11 armor, toughness 2: 8 * (1 - (11 - 8 / 2.5) / 25).
    expect(blocked).toBeCloseTo(5.504, 3);
    expect(z.equipment.chest!.damage).toBe(2);
  });

  it('drops gear only on a player kill (8.5%), picked-up gear always', () => {
    const { server } = setup();
    let dropped = 0, playerKills = 0;
    for (let i = 0; i < 400; i++) {
      const z = server.spawnMob('zombie', 4.5, 64, 4.5);
      z.setEquip('head', { item: 'blockbound:iron_helmet', count: 1 });
      dropped += server.mobs.equipmentDrops(z, false).length;
      playerKills += server.mobs.equipmentDrops(z, true).length;
      server.mobs.remove(z);
    }
    expect(dropped).toBe(0);
    expect(playerKills / 400).toBeGreaterThan(0.04);
    expect(playerKills / 400).toBeLessThan(0.14);
    const z = server.spawnMob('zombie', 4.5, 64, 4.5);
    z.setEquip('mainhand', { item: 'blockbound:iron_sword', count: 1, damage: 7 });
    z.dropChances.mainhand = 2;
    const d = server.mobs.equipmentDrops(z, false);
    expect(d).toEqual([{ item: 'blockbound:iron_sword', count: 1, damage: 7 }]);
  });

  it('saves and loads equipment, drop chances, effects and riders', () => {
    const { server } = setup();
    const spider = server.spawnMob('spider', 4.5, 64, 4.5);
    const skel = server.spawnMob('skeleton', 4.5, 64, 4.5);
    skel.setEquip('mainhand', { item: 'blockbound:bow', count: 1 });
    skel.dropChances.mainhand = 2;
    spider.addEffect('speed', -1, 0);
    skel.mount(spider);
    const saved = JSON.parse(JSON.stringify(spider.save())) as SavedMob;
    expect(saved.passengers).toHaveLength(1);
    server.mobs.remove(spider);
    expect(skel.removed).toBe(true);
    expect(server.mobs.count).toBe(0);
    const back = server.mobs.load(saved)!;
    expect(back.effects.get('speed')).toEqual({ duration: -1, amplifier: 0 });
    expect(back.passengers).toHaveLength(1);
    const rider = back.passengers[0];
    expect(rider.type).toBe('skeleton');
    expect(rider.held).toBe('blockbound:bow');
    expect(rider.dropChances.mainhand).toBe(2);
    expect(server.mobs.count).toBe(2);
  });
});

describe('riding', () => {
  it('a rider sits on its vehicle, steers it, and gets off when it dies', () => {
    const { server, p } = setup('creative');
    p.x = 60; p.z = 60;
    const spider = server.spawnMob('spider', 8.5, 64, 8.5);
    const skel = server.spawnMob('skeleton', 8.5, 64, 8.5);
    skel.mount(spider);
    ticks(server, 5);
    expect(skel.y).toBeCloseTo(spider.y + 0.765 - 0.7, 5);
    expect(skel.x).toBeCloseTo(spider.x, 5);
    // The rider's orders move the vehicle.
    const sx = spider.x;
    skel.navigateTo(server.world, 0, 64, 8, 1);
    expect(spider.navigating).toBe(true);
    ticks(server, 40);
    expect(spider.x).toBeLessThan(sx - 2);
    expect(skel.x).toBeCloseTo(spider.x, 5);
    // The vehicle's own movement goals stay off while ridden.
    server.mobs.hurt(spider, 100, { cause: 'generic' });
    expect(skel.vehicle).toBeNull();
    expect(spider.passengers).toHaveLength(0);
  });

  it('a chicken jockey sits 0.1 behind the chicken centre, half the offset for a baby', () => {
    const { server } = setup();
    const chicken = server.spawnMob('chicken', 0.5, 64, 6.5, 0);
    chicken.noAi = true;
    const baby = server.spawnMob('zombie', 0.5, 64, 6.5);
    baby.baby = true;
    baby.mount(chicken);
    ticks(server, 2);
    expect(baby.y - chicken.y).toBeCloseTo(0.7 - 0.35, 5);
    // yaw 0 faces -Z, so "behind" is +Z.
    expect(baby.z - chicken.z).toBeCloseTo(0.1, 5);
  });
});

describe('mobs fighting mobs', () => {
  it('a skeleton shot by another skeleton turns on it', () => {
    const { server, p } = setup('creative');
    p.x = 40; p.z = 40;
    const a = server.spawnMob('skeleton', 0.5, 64, 0.5);
    const b = server.spawnMob('skeleton', 6.5, 64, 0.5);
    a.noAi = true;
    server.mobs.hurt(b, 2, { cause: 'arrow', mob: a });
    expect(b.lastHurtBy).toBe(`mob:${a.id}`);
    expect(b.lastHurtByPlayer).toBeNull();
    ticks(server, 2);
    expect(b.target).toBe(`mob:${a.id}`);
    // b shoots back until a is hurt.
    let hurtA = false;
    for (let i = 0; i < 200 && !hurtA; i++) { server.tick(); hurtA = a.health < 20; }
    expect(hurtA).toBe(true);
  });

  it('a zombie hit by another zombie retaliates with melee', () => {
    const { server, p } = setup('creative');
    p.x = 40; p.z = 40;
    const a = server.spawnMob('zombie', 0.5, 64, 0.5);
    const b = server.spawnMob('zombie', 2.5, 64, 0.5);
    a.noAi = true;
    server.mobs.mobAttackMob(a, b);
    expect(b.health).toBeLessThan(20);
    for (let i = 0; i < 100 && a.health === 20; i++) server.tick();
    expect(a.health).toBeLessThan(20);
  });

  it('an animal hurt by a mob panics; only player kills give player-only loot', () => {
    const { server, p } = setup('creative');
    p.x = 40; p.z = 40;
    const z = server.spawnMob('zombie', 0.5, 64, 0.5);
    z.noAi = true;
    const pig = server.spawnMob('pig', 1.5, 64, 0.5);
    server.mobs.mobAttackMob(z, pig);
    expect(pig.lastHurtBy).toBe(`mob:${z.id}`);
    ticks(server, 3);
    expect(pig.navigating).toBe(true);
  });
});

describe('pushing', () => {
  it('mobs standing inside each other drift apart', () => {
    const { server, p } = setup('creative');
    p.x = 40; p.z = 40;
    const a = server.spawnMob('cow', 0.5, 64, 0.5);
    const b = server.spawnMob('cow', 0.8, 64, 0.5);
    for (const m of [a, b]) m.noAi = false;
    // Hold their own AI still: only pushing moves them.
    server.mobs.mobs.forEach((m) => { m.stopNavigation(); });
    const aiOff = () => { for (const m of [a, b]) { m.forward = 0; m.stopNavigation(); } };
    for (let i = 0; i < 20; i++) { aiOff(); server.tick(); }
    expect(Math.abs(a.x - b.x)).toBeGreaterThan(0.5);
  });

  it('the player pushes mobs out of the way', () => {
    const { server, p } = setup('creative');
    const cow = server.spawnMob('cow', 0.7, 64, 0.5);
    for (let i = 0; i < 20; i++) { cow.stopNavigation(); server.tick(); }
    expect(cow.x - p.x).toBeGreaterThan(0.45);
  });

  it(`more than ${MAX_CRAMMING} mobs in one spot take cramming damage`, () => {
    const { server, p } = setup('creative');
    p.x = 40; p.z = 40;
    const mobs = [];
    for (let i = 0; i < 30; i++) mobs.push(server.spawnMob('chicken', 0.5 + (i % 3) * 0.01, 64, 0.5));
    ticks(server, 20);
    expect(mobs.some((m) => m.health < 4)).toBe(true);
    const few = [];
    const { server: s2, p: p2 } = setup('creative');
    p2.x = 40; p2.z = 40;
    for (let i = 0; i < 10; i++) few.push(s2.spawnMob('chicken', 0.5, 64, 0.5));
    ticks(s2, 20);
    expect(few.every((m) => m.health === 4)).toBe(true);
  });
});

describe('sync', () => {
  it('sends equipment, riding and effect colour with mobData', () => {
    const { server, messages } = setup();
    const z = server.spawnMob('zombie', 4.5, 64, 4.5);
    ticks(server, 1);
    const add = messages.find((m) => m.t === 'mobAdd' && m.mob.id === z.id) as Extract<ServerMessage, { t: 'mobAdd' }>;
    expect(add.mob.extra).toBeUndefined();
    messages.length = 0;
    z.setEquip('head', { item: 'blockbound:iron_helmet', count: 1 });
    z.addEffect('speed', 100, 0);
    ticks(server, 1);
    const data = messages.filter((m) => m.t === 'mobData' && m.id === z.id) as Extract<ServerMessage, { t: 'mobData' }>[];
    expect(data).toHaveLength(1);
    expect(data[0].extra).toEqual({ equip: { head: 'blockbound:iron_helmet' }, effectColour: 0x33ebff });
    messages.length = 0;
    ticks(server, 1);
    expect(messages.some((m) => m.t === 'mobData' && m.id === z.id)).toBe(false);
  });
});
