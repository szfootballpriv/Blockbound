import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import { armorFor, canReplace, finalizeSpawn, pickupSlot, type FinalizeEnv } from '../../src/server/mobs/finalize';
import { DOOR_BREAK_TICKS } from '../../src/server/mobs/monsters';
import type { Mob } from '../../src/server/mobs/Mob';
import * as B from '../../src/world/blocks';
import type { ClientMessage, ServerMessage } from '../../src/game/protocol';
import { Random } from '../../src/world/gen/random';
import { flatWorld } from './helpers';

function setup(difficulty: 'easy' | 'normal' | 'hard' = 'normal', local?: number) {
  const world = flatWorld(2, 64);
  const server = new GameServer(world, { seed: 5, spawn: { x: 0.5, y: 64, z: 0.5 } });
  server.mobs.spawning = false;
  server.setDifficulty(difficulty);
  if (local !== undefined) (server.mobs as unknown as { host: { localDifficulty: () => number } }).host.localDifficulty = () => local;
  const messages: ServerMessage[] = [];
  const p: ServerPlayer = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode: 'survival', send: (m) => { messages.push(structuredClone(m)); } });
  p.onGround = true;
  server.addPlayer(p);
  const send = (m: ClientMessage) => server.handle('p', structuredClone(m));
  return { world, server, p, messages, send };
}
const ticks = (s: GameServer, n: number) => { for (let i = 0; i < n; i++) s.tick(); };
const night = (s: GameServer) => s.setDayTime(18000);
const of = <T extends ServerMessage['t']>(msgs: ServerMessage[], t: T) => msgs.filter((m) => m.t === t) as Extract<ServerMessage, { t: T }>[];

/** Finalize many mobs of a type at a given local difficulty and count what they got. */
function census(type: 'zombie' | 'skeleton' | 'spider', difficulty: 'normal' | 'hard', local: number, n = 4000) {
  const { server } = setup(difficulty, local);
  const out = { armored: 0, pieces: new Map<string, number>(), weapon: 0, pickup: 0, baby: 0, doors: 0, leaders: 0, effects: 0, riders: 0, tiers: new Map<string, number>() };
  for (let i = 0; i < n; i++) {
    const m = server.mobs.spawnFinalized(type, 0.5, 64, 0.5 + (i % 7), 0, 'natural');
    const armor = (['head', 'chest', 'legs', 'feet'] as const).filter((s) => m.equipment[s]);
    if (armor.length) {
      out.armored++;
      for (const s of armor) out.pieces.set(s, (out.pieces.get(s) ?? 0) + 1);
      const tier = m.equipment[armor[0]]!.item.split(':')[1].split('_')[0];
      out.tiers.set(tier, (out.tiers.get(tier) ?? 0) + 1);
    }
    if (type === 'zombie' && m.held) out.weapon++;
    if (m.canPickUpLoot) out.pickup++;
    if (m.baby) out.baby++;
    if (m.canBreakDoors) out.doors++;
    if (m.healthBonus > 1) out.leaders++;
    if (m.effects.size) out.effects++;
    if (m.passengers.length) out.riders++;
    for (const r of [...m.passengers]) server.mobs.remove(r);
    if (m.vehicle) server.mobs.remove(m.vehicle);
    server.mobs.remove(m);
  }
  return out;
}

describe('monster equipment by local difficulty', () => {
  it('none of it below local difficulty 2 (special multiplier 0)', () => {
    const c = census('zombie', 'normal', 1.5, 1000);
    expect(c.armored).toBe(0);
    expect(c.pickup).toBe(0);
    expect(c.doors).toBe(0);
    expect(c.leaders).toBe(0);
    // Babies and weapons do not depend on it.
    expect(c.baby).toBeGreaterThan(20);
    expect(c.weapon).toBeGreaterThan(0);
  });

  it('at full multiplier: 15% armored from the boots up, 55% pick up loot, 10% break doors, 5% leaders', () => {
    const c = census('zombie', 'hard', 6.75);
    const n = 4000;
    expect(c.armored / n).toBeGreaterThan(0.12);
    expect(c.armored / n).toBeLessThan(0.18);
    // Boots are always first; helmets rarest.
    expect(c.pieces.get('feet')).toBe(c.armored);
    expect(c.pieces.get('head') ?? 0).toBeLessThan(c.pieces.get('legs')!);
    // Mostly leather, copper and gold, sometimes better.
    expect((c.tiers.get('leather') ?? 0) + (c.tiers.get('copper') ?? 0) + (c.tiers.get('golden') ?? 0)).toBeGreaterThan(c.armored * 0.6);
    expect(c.pickup / n).toBeGreaterThan(0.5);
    expect(c.pickup / n).toBeLessThan(0.6);
    // 10% plus leaders (who always can).
    expect(c.doors / n).toBeGreaterThan(0.11);
    expect(c.doors / n).toBeLessThan(0.18);
    expect(c.leaders / n).toBeGreaterThan(0.03);
    expect(c.leaders / n).toBeLessThan(0.07);
    // 5% weapons on Hard.
    expect(c.weapon / n).toBeGreaterThan(0.035);
    expect(c.weapon / n).toBeLessThan(0.065);
  });

  it('armor pieces stop after each one with 25% chance, 10% on Hard', () => {
    const normal = census('zombie', 'normal', 6.75);
    const hard = census('zombie', 'hard', 6.75);
    const full = (c: ReturnType<typeof census>) => (c.pieces.get('head') ?? 0) / c.armored;
    // P(all four) = 0.75^3 = 0.42 on Normal, 0.9^3 = 0.73 on Hard.
    expect(full(normal)).toBeGreaterThan(0.3);
    expect(full(normal)).toBeLessThan(0.55);
    expect(full(hard)).toBeGreaterThan(0.6);
  });

  it('skeletons always carry a bow; spiders on Hard may have an effect; 1 spider in 100 carries a skeleton', () => {
    const { server } = setup();
    expect(server.mobs.spawn('skeleton', 0.5, 64, 0.5).held).toBe('blockbound:bow');
    const s = census('skeleton', 'hard', 6.75, 1000);
    expect(s.pickup / 1000).toBeGreaterThan(0.45);
    const sp = census('spider', 'hard', 6.75);
    // 10% get one of speed, strength, regeneration, invisibility.
    expect(sp.effects / 4000).toBeGreaterThan(0.07);
    expect(sp.effects / 4000).toBeLessThan(0.13);
    expect(sp.riders).toBeGreaterThan(15);
    expect(sp.riders).toBeLessThan(75);
    expect(census('spider', 'normal', 6.75, 1000).effects).toBe(0);
  });

  it('a leader has more health, and it is saved', () => {
    const { server } = setup();
    const z = server.mobs.spawn('zombie', 0.5, 64, 0.5);
    z.healthBonus = 2.5; z.canBreakDoors = true; z.followBonus = 1.8;
    z.health = 40;
    const back = server.mobs.load(z.save())!;
    expect(back.maxHealth).toBe(50);
    expect(back.health).toBe(40);
    expect(back.canBreakDoors).toBe(true);
    expect(back.followRange).toBeCloseTo(35 * 1.8);
  });

  it('a spawn egg finalizes the mob too', () => {
    const { server } = setup();
    const env: FinalizeEnv = {
      rand: () => 0, difficulty: () => 'hard', localDifficulty: () => 6.75,
      spawnFinalized: (t, x, y, z, yaw) => server.mobs.spawn(t, x, y, z, yaw), chickensNear: () => [],
    };
    // rand 0 takes every chance: a baby, armor of tier 0+3 (iron), a sword, a leader. The first jockey roll
    // (ride a chicken nearby) passes with no chicken around, so - as in vanilla - no second roll for a new one.
    const z = server.mobs.spawn('zombie', 0.5, 64, 0.5);
    finalizeSpawn(z, env, 'egg');
    expect(z.baby).toBe(true);
    expect(z.vehicle).toBeNull();
    expect(z.equipment.feet?.item).toBe(armorFor('feet', 3));
    expect(z.held).toBe('blockbound:iron_sword');
    expect(z.healthBonus).toBe(2);
    expect(z.canBreakDoors).toBe(true);
  });
});

describe('chicken jockeys', () => {
  it('a baby zombie rides a nearby chicken, which then lays no eggs and may despawn', () => {
    const { server } = setup();
    const chicken = server.mobs.spawn('chicken', 2.5, 64, 0.5);
    const env: FinalizeEnv = {
      rand: (() => { const seq = [0.5, 0, 0]; let i = 0; return () => (i < seq.length ? seq[i++] : 0.99); })(),
      difficulty: () => 'normal', localDifficulty: () => 1, spawnFinalized: () => { throw new Error('no'); },
      chickensNear: () => server.mobs.mobsNear(2.5, 64, 0.5, 5, 3, 5),
    };
    const z = server.mobs.spawn('zombie', 1.5, 64, 0.5);
    finalizeSpawn(z, env, 'natural');
    expect(z.baby).toBe(true);
    expect(z.vehicle).toBe(chicken);
    expect(chicken.chickenJockey).toBe(true);
    expect(chicken.persistent).toBe(false);
    chicken.eggTime = 1;
    ticks(server, 5);
    expect([...server.entities.items.values()].some((e) => e.stack.item === 'blockbound:egg')).toBe(false);
    // Saved together: the rider inside its mount.
    const back = server.mobs.load(chicken.save())!;
    expect(back.chickenJockey).toBe(true);
    expect(back.passengers[0]?.type).toBe('zombie');
  });
});

describe('picking up items', () => {
  const R = () => { const q = new Random(3); return () => q.next(); };
  it('follows vanilla canReplaceCurrentItem', () => {
    const s = (item: string, damage = 0) => ({ item: `blockbound:${item}`, count: 1, damage });
    expect(canReplace(s('stone_sword'), null, 'mainhand')).toBe(true);
    expect(canReplace(s('iron_sword'), s('stone_sword'), 'mainhand')).toBe(true);
    expect(canReplace(s('stone_sword'), s('iron_sword'), 'mainhand')).toBe(false);
    expect(canReplace(s('wooden_sword'), s('iron_shovel'), 'mainhand')).toBe(true); // any sword beats a non-sword
    expect(canReplace(s('iron_pickaxe'), s('dirt'), 'mainhand')).toBe(true); // a tool beats a block
    expect(canReplace(s('dirt'), s('iron_pickaxe'), 'mainhand')).toBe(false);
    expect(canReplace(s('iron_sword', 0), s('iron_sword', 50), 'mainhand')).toBe(true); // less worn
    expect(canReplace(s('iron_helmet'), s('leather_helmet'), 'head')).toBe(true);
    expect(canReplace(s('golden_helmet'), s('iron_helmet'), 'head')).toBe(false); // same defense, so less worn wins
    expect(canReplace(s('diamond_helmet'), s('iron_helmet'), 'head')).toBe(true);
    expect(R()() >= 0).toBe(true);
  });

  it('a zombie that can pick up loot takes a sword off the ground, keeps it on death, and stays', () => {
    const { server, messages } = setup();
    night(server);
    const z = server.mobs.spawn('zombie', 6.5, 64, 6.5);
    z.noAi = true;
    server.entities.spawnItem(6.5, 64, 6.5, { item: 'blockbound:iron_sword', count: 1 }, [0, 0, 0], 0);
    ticks(server, 2); // the player sees the item first
    z.canPickUpLoot = true;
    ticks(server, 2);
    expect(z.held).toBe('blockbound:iron_sword');
    expect(z.dropChances.mainhand).toBe(2);
    expect(z.persistent).toBe(true);
    expect(server.entities.items.size).toBe(0);
    expect(of(messages, 'itemPickup').some((m) => m.mobId === z.id)).toBe(true);
    // A worse sword is left alone.
    server.entities.spawnItem(6.5, 64, 6.5, { item: 'blockbound:wooden_sword', count: 1 }, [0, 0, 0], 0);
    ticks(server, 3);
    expect(server.entities.items.size).toBe(1);
    expect(z.held).toBe('blockbound:iron_sword');
    // Killed by anything, it drops what it picked up, unworn.
    server.entities.items.clear();
    server.mobs.hurt(z, 100, { cause: 'generic' });
    expect([...server.entities.items.values()].some((e) => e.stack.item === 'blockbound:iron_sword' && !e.stack.damage)).toBe(true);
  });

  it('takes a whole stack in its hand, but only one piece of armor; ignores items still on pickup delay', () => {
    const { server } = setup();
    const z = server.mobs.spawn('zombie', 6.5, 64, 6.5);
    z.noAi = true; z.canPickUpLoot = true;
    expect(pickupSlot(z, { item: 'blockbound:dirt', count: 30 })).toEqual({ slot: 'mainhand', count: 30 });
    expect(pickupSlot(z, { item: 'blockbound:iron_boots', count: 1 })).toEqual({ slot: 'feet', count: 1 });
    server.entities.spawnItem(6.5, 64, 6.5, { item: 'blockbound:dirt', count: 30 }, [0, 0, 0], 40);
    ticks(server, 3);
    expect(z.held).toBeNull();
    ticks(server, 40);
    expect(z.equipment.mainhand).toEqual({ item: 'blockbound:dirt', count: 30 });
  });

  it('a skeleton that picks up a sword stops shooting and fights hand to hand', () => {
    const { server, p } = setup();
    night(server);
    const s = server.mobs.spawn('skeleton', 6.5, 64, 0.5);
    s.canPickUpLoot = true;
    server.entities.spawnItem(6.5, 64, 0.5, { item: 'blockbound:stone_sword', count: 1 }, [0, 0, 0], 0);
    ticks(server, 3);
    expect(s.held).toBe('blockbound:stone_sword');
    // Its bow drops (8.5% chance less 0.1: never) - vanilla keeps the roll; the bow is simply gone or on the ground.
    s.target = 'p';
    const hp = p.stats.health;
    for (let i = 0; i < 200 && p.stats.health === hp; i++) server.tick();
    expect(p.stats.health).toBeLessThan(hp);
    expect(server.entities.arrows.size).toBe(0);
  });

  it('old skeletons saved without equipment still get their bow', () => {
    const { server } = setup();
    const s = server.mobs.spawn('skeleton', 0.5, 64, 0.5);
    const saved = s.save();
    delete saved.equipment;
    expect(server.mobs.load(saved)!.held).toBe('blockbound:bow');
  });
});

describe('helmets in the sun', () => {
  it('a helmet keeps a zombie from burning and wears away instead, then it burns', () => {
    const { server } = setup();
    server.setDayTime(6000);
    const z = server.mobs.spawn('zombie', 6.5, 64, 6.5);
    z.noAi = true;
    z.setEquip('head', { item: 'blockbound:leather_helmet', count: 1, damage: 40 });
    ticks(server, 400);
    expect(z.fire).toBe(0);
    const worn = z.equipment.head?.damage ?? 55;
    expect(worn).toBeGreaterThan(40);
    for (let i = 0; i < 4000 && z.equipment.head; i++) server.tick();
    expect(z.equipment.head).toBeUndefined();
    for (let i = 0; i < 400 && z.fire === 0; i++) server.tick();
    expect(z.fire).toBeGreaterThan(0);
  });
});

describe('what a mob can see', () => {
  const see = (name: string | null, x = 4.5) => {
    const { server, world } = setup();
    const m = server.mobs.spawn('zombie', 4.5, 64, 2.5);
    m.baby = false;
    const id = name === null ? 0 : B.BLOCKS.findIndex((b) => b.name === `blockbound:${name}`);
    expect(id).toBeGreaterThanOrEqual(0);
    world.setBlock(4, 65, 4, id); // at eye height, on the way
    return server.mobs.canSee(m, x, 65.7, 8);
  };
  it('is blocked by the shape of a block, not by its whole cell', () => {
    expect(see(null)).toBe(true);
    expect(see('stone')).toBe(false);
    // A shut door across the way hides what is behind it; an open one only what is behind its edge.
    expect(see('oak_door_upper_north_left')).toBe(false);
    expect(see('oak_door_upper_north_left_open')).toBe(true);
    // Over a carpet and past a fence post, but not through the post.
    expect(see('white_carpet')).toBe(true);
    expect(see('oak_fence')).toBe(false);
    expect(see('oak_fence', 5.6)).toBe(true);
  });

  it('keeps a zombie at a shut door while a window shows it the player', () => {
    for (let seed = 0; seed < 5; seed++) {
      const { server, world, p } = setup('hard');
      night(server);
      const find = (n: string) => B.BLOCKS.findIndex((b) => b.name === `blockbound:${n}`);
      for (let x = -2; x <= 4; x++) for (let z = -2; z <= 4; z++) for (let y = 0; y < 3; y++) {
        if (y < 2 && x > -2 && x < 4 && z > -2 && z < 4) continue;
        if (z === -2 && ((x === 0 && y < 2) || ((x === 1 || x === 2) && y === 1))) continue;
        world.setBlock(x, 64 + y, z, B.COBBLESTONE);
      }
      world.setBlock(0, 64, -2, find('oak_door')); world.setBlock(0, 65, -2, find('oak_door_upper_north_left'));
      Object.assign(p, { x: 2.8, z: -0.4 });
      ticks(server, seed);
      const m = server.mobs.spawn('zombie', 2.5, 64, -3.5);
      m.baby = false; m.canBreakDoors = true;
      for (let t = 0; t < 400 && world.getBlock(0, 64, -2) !== 0; t++) { p.stats.health = 20; server.tick(); }
      expect(world.getBlock(0, 64, -2)).toBe(0);
    }
  });
});

describe('zombies breaking doors', () => {
  function doorScene(difficulty: 'normal' | 'hard') {
    const s = setup(difficulty);
    const { world, server, p } = s;
    night(server);
    // A wall across x = 3 with a closed oak door at z = 0; the player is behind it.
    for (let z = -8; z <= 8; z++) for (let y = 64; y <= 67; y++) world.setBlock(3, y, z, B.blockIdByName('blockbound:stone'));
    const closed = { kind: 'oak', half: 'lower', facing: 'east', hinge: 'left', open: false } as const;
    world.setBlock(3, 64, 0, B.doorBlock(closed));
    world.setBlock(3, 65, 0, B.doorBlock({ ...closed, half: 'upper' }));
    p.x = 0.5; p.z = 0.5;
    const z = server.mobs.spawn('zombie', 7.5, 64, 0.5);
    z.canBreakDoors = true;
    z.target = 'p';
    return { ...s, z };
  }

  it('on Hard a door-breaking zombie hammers for 12 seconds, cracking it, then it goes without a drop', () => {
    const { world, server, messages, z } = doorScene('hard');
    let broke = -1;
    for (let i = 0; i < 600; i++) { server.tick(); if (world.getBlock(3, 64, 0) === B.AIR) { broke = i; break; } }
    expect(broke).toBeGreaterThan(DOOR_BREAK_TICKS - 1);
    expect(world.getBlock(3, 65, 0)).toBe(B.AIR);
    expect(server.entities.items.size).toBe(0);
    const cracks = of(messages, 'blockCrack').filter((m) => m.id === z.id);
    expect(new Set(cracks.map((m) => m.stage)).size).toBeGreaterThanOrEqual(10);
    expect(cracks.at(-1)?.stage).toBe(-1);
    expect(of(messages, 'fx').some((m) => m.kind === 'doorBang')).toBe(true);
    expect(of(messages, 'fx').some((m) => m.kind === 'doorBreak')).toBe(true);
    expect(of(messages, 'blockBreakFx').length).toBeGreaterThan(0);
  });

  it('not on Normal, and not by a zombie that cannot break doors', () => {
    const a = doorScene('normal');
    ticks(a.server, 600);
    expect(B.DOOR_STATE[a.world.getBlock(3, 64, 0)]).toBeDefined();
    const b = doorScene('hard');
    b.z.canBreakDoors = false;
    ticks(b.server, 600);
    expect(B.DOOR_STATE[b.world.getBlock(3, 64, 0)]).toBeDefined();
  });

  it('gives up when the door opens', () => {
    const { world, server, z } = doorScene('hard');
    for (let i = 0; i < 300 && !of([], 'fx').length; i++) { server.tick(); if ((z as Mob).horizontalCollision && Math.abs(z.x - 3.5) < 1.6) break; }
    ticks(server, 40);
    const st = B.DOOR_STATE[world.getBlock(3, 64, 0)]!;
    world.setBlock(3, 64, 0, B.doorBlock({ ...st, open: true }));
    world.setBlock(3, 65, 0, B.doorBlock({ ...st, half: 'upper', open: true }));
    ticks(server, 400);
    expect(B.DOOR_STATE[world.getBlock(3, 64, 0)]).toBeDefined();
  });
});
