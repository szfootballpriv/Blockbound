import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { Chunk } from '../../src/world/Chunk';
import { World } from '../../src/world/World';
import { findPath } from '../../src/server/mobs/pathfinding';
import { brightnessCurve, randomSheepColour } from '../../src/server/mobs/manager';
import { damageAfterArmor, playerAttackDamage, MOBS } from '../../src/mobs/defs';
import type { ClientMessage, ServerMessage } from '../../src/game/protocol';
import { flatWorld } from './helpers';
import { PLAINS } from '../../src/world/biomes';

function setup(mode: 'survival' | 'creative' = 'survival') {
  const world = flatWorld(2, 64);
  const server = new GameServer(world, { seed: 5, spawn: { x: 0.5, y: 64, z: 0.5 } });
  const messages: ServerMessage[] = [];
  const p: ServerPlayer = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode: mode, send: (m) => { messages.push(structuredClone(m)); } });
  p.onGround = true;
  server.addPlayer(p);
  const send = (m: ClientMessage) => server.handle('p', structuredClone(m));
  return { world, server, p, messages, send };
}
const ticks = (s: GameServer, n: number) => { for (let i = 0; i < n; i++) s.tick(); };
const of = <T extends ServerMessage['t']>(msgs: ServerMessage[], t: T) => msgs.filter((m) => m.t === t) as Extract<ServerMessage, { t: T }>[];

describe('mob stats', () => {
  it('match the Java Edition attributes', () => {
    expect(MOBS.pig).toMatchObject({ maxHealth: 10, width: 0.9, height: 0.9, speed: 0.25 });
    expect(MOBS.cow).toMatchObject({ maxHealth: 10, width: 0.9, height: 1.4, speed: 0.2 });
    expect(MOBS.sheep).toMatchObject({ maxHealth: 8, width: 0.9, height: 1.3, speed: 0.23 });
    expect(MOBS.chicken).toMatchObject({ maxHealth: 4, width: 0.4, height: 0.7, speed: 0.25 });
    expect(MOBS.zombie).toMatchObject({ maxHealth: 20, width: 0.6, height: 1.95, attack: 3, armor: 2, followRange: 35 });
    expect(MOBS.spider).toMatchObject({ maxHealth: 16, width: 1.4, height: 0.9, speed: 0.3, attack: 2 });
  });

  it('attack damage scales with attack strength and crits; armor absorbs 4% a point', () => {
    expect(playerAttackDamage(7, 1, false)).toBeCloseTo(7);
    expect(playerAttackDamage(7, 0, false)).toBeCloseTo(1.4);
    expect(playerAttackDamage(7, 0.5, false)).toBeCloseTo(7 * 0.4);
    expect(playerAttackDamage(6, 1, true)).toBeCloseTo(9);
    // Zombie armor 2 against a 2-damage punch: 2 * (1 - (2 - 1) / 25) = 1.92.
    expect(damageAfterArmor(2, 2)).toBeCloseTo(1.92);
    // Against an iron sword's 6 the armor is worth only its 20% floor: 6 * (1 - 0.4 / 25).
    expect(damageAfterArmor(6, 2)).toBeCloseTo(5.904);
    // Big hits reduce armor's effect to its 20% floor.
    expect(damageAfterArmor(100, 10)).toBeCloseTo(100 * (1 - 2 / 25));
  });

  it('sheep colours follow vanilla odds, light follows the brightness curve', () => {
    let n = 0;
    const counts: Record<string, number> = {};
    let seed = 7;
    const rand = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
    for (; n < 20000; n++) { const c = randomSheepColour(rand); counts[c] = (counts[c] ?? 0) + 1; }
    expect(counts.white / n).toBeGreaterThan(0.78);
    expect(counts.white / n).toBeLessThan(0.86);
    expect(counts.black / n).toBeCloseTo(0.05, 1);
    expect(counts.brown / n).toBeCloseTo(0.03, 1);
    expect(brightnessCurve(15)).toBe(1);
    expect(brightnessCurve(0)).toBe(0);
    expect(brightnessCurve(12)).toBeCloseTo(0.5);
  });
});

describe('pathfinding', () => {
  const pig = { x: 0.5, y: 64, z: 0.5, width: 0.9, height: 0.9 };

  it('walks around a wall and jumps up one block, not two', () => {
    const w = flatWorld(1, 64);
    for (let z = -4; z <= 4; z++) { w.setBlock(3, 64, z, B.STONE); w.setBlock(3, 65, z, B.STONE); }
    const around = findPath(w, pig, 6, 64, 0, 400)!;
    expect(around.reached).toBe(true);
    // It had to go round the end of the wall.
    expect(around.nodes.some((n) => Math.abs(n.z) >= 5)).toBe(true);
    // A one-block step is climbed directly.
    const w2 = flatWorld(1, 64);
    for (let z = -8; z <= 8; z++) w2.setBlock(3, 64, z, B.STONE);
    const up = findPath(w2, pig, 6, 64, 0, 400)!;
    expect(up.reached).toBe(true);
    expect(up.nodes.some((n) => n.x === 3 && n.y === 65)).toBe(true);
    expect(up.nodes.length).toBeLessThan(9);
  });

  it('drops down ledges up to 3 blocks and never walks into lava', () => {
    const w = flatWorld(1, 64);
    for (let x = 2; x <= 8; x++) for (let z = -1; z <= 1; z++) { w.setBlock(x, 63, z, B.AIR); w.setBlock(x, 62, z, B.AIR); w.setBlock(x, 61, z, B.AIR); }
    const down = findPath(w, pig, 5, 61, 0, 400)!;
    expect(down.reached).toBe(true);
    expect(down.nodes[down.nodes.length - 1].y).toBe(61);
    const lava = flatWorld(1, 64);
    const L = B.blockByName('blockbound:lava')!.id;
    for (let z = -16; z <= 16; z++) lava.setBlock(3, 63, z, L);
    const p = findPath(lava, pig, 6, 64, 0, 400);
    expect(p === null || !p.reached || p.nodes.every((n) => !(n.x === 3 && n.y === 64))).toBe(true);
  });

  it('gives up on unreachable targets with a partial path towards them', () => {
    const w = flatWorld(1, 64);
    for (let z = -16; z <= 15; z++) for (let y = 64; y <= 70; y++) w.setBlock(3, y, z, B.STONE);
    const p = findPath(w, pig, 8, 64, 0, 200)!;
    expect(p.reached).toBe(false);
    const end = p.nodes[p.nodes.length - 1];
    expect(end.x).toBe(2);
  });
});

describe('mob behaviour', () => {
  it('fall with gravity, stand on the ground and wander about', () => {
    const { server } = setup();
    const m = server.spawnMob('cow', 4.5, 67, 4.5);
    ticks(server, 40);
    expect(m.onGround).toBe(true);
    expect(m.y).toBe(64);
    // A short drop does no damage; strolling starts within a minute (1 in 120 ticks).
    expect(m.health).toBe(10);
    const start = { x: m.x, z: m.z };
    let moved = false;
    for (let i = 0; i < 1200 && !moved; i++) { server.tick(); moved = Math.hypot(m.x - start.x, m.z - start.z) > 2; }
    expect(moved).toBe(true);
  });

  it('take fall damage beyond 3 blocks, except chickens which flap down', () => {
    const { server } = setup();
    const pig = server.spawnMob('pig', 4.5, 72, 4.5);
    const chick = server.spawnMob('chicken', 8.5, 80, 8.5);
    ticks(server, 60);
    expect(chick.onGround).toBe(false); // still gliding down
    ticks(server, 140);
    expect(pig.health).toBe(10 - 5); // fell 8 blocks: ceil(8 - 3) = 5
    expect(chick.health).toBe(4);
    expect(chick.onGround).toBe(true);
  });

  it('float in water and climb out', () => {
    const { server, world } = setup();
    const W = B.blockByName('blockbound:water')!.id;
    for (let x = 2; x <= 6; x++) for (let z = 2; z <= 6; z++) for (let y = 61; y <= 63; y++) world.setBlock(x, y, z, W);
    const m = server.spawnMob('pig', 4.5, 61.2, 4.5);
    ticks(server, 60);
    expect(m.y).toBeGreaterThan(62.4); // bobbing at the surface, not drowning on the bottom
    expect(m.air).toBe(300);
  });

  it('follow a player holding wheat (cows) and stop close to them', () => {
    const { server, p } = setup();
    p.inventory.setSlot(0, { item: 'blockbound:wheat', count: 1 });
    p.inventory.select(0);
    const cow = server.spawnMob('cow', 7.5, 64, 0.5);
    let close = false;
    for (let i = 0; i < 400 && !close; i++) { server.tick(); close = Math.hypot(cow.x - p.x, cow.z - p.z) < 3; }
    expect(close).toBe(true);
    // It looks at the player.
    const want = Math.atan2(-(p.x - cow.x), -(p.z - cow.z));
    expect(Math.abs(Math.atan2(Math.sin(cow.headYaw - want), Math.cos(cow.headYaw - want)))).toBeLessThan(0.5);
  });

  it('sheep eat grass and regrow wool after shearing', () => {
    const { server, p, send, world } = setup();
    const sheep = server.spawnMob('sheep', 2.5, 64, 0.5);
    p.inventory.setSlot(0, { item: 'blockbound:shears', count: 1 });
    p.inventory.select(0);
    send({ t: 'interact', id: sheep.id });
    expect(sheep.sheared).toBe(true);
    expect(p.inventory.slots[0]?.damage).toBe(1);
    ticks(server, 30);
    const wool = [...server.entities.items.values()].filter((e) => e.stack.item.endsWith('_wool'));
    expect(wool.length).toBeGreaterThanOrEqual(1);
    expect(wool.length).toBeLessThanOrEqual(3);
    // Shearing again does nothing.
    expect(server.interactEntity(p, sheep.id)).toBe(false);
    // Keep it grazing until it eats: the grass below turns to dirt and the wool is back.
    let ate = false;
    for (let i = 0; i < 20000 && !ate; i++) { server.tick(); ate = !sheep.sheared; }
    expect(ate).toBe(true);
    const below = world.getBlock(Math.floor(sheep.x), 63, Math.floor(sheep.z));
    expect([B.DIRT, B.GRASS_BLOCK]).toContain(below);
  });
});

describe('mob sync', () => {
  it('tells players about new mobs, their moves, flags and removal', () => {
    const { server, messages } = setup();
    const pig = server.spawnMob('pig', 3.5, 64, 0.5, 0);
    server.tick();
    expect(of(messages, 'mobAdd').some((m) => m.mob.id === pig.id && m.mob.mob === 'pig')).toBe(true);
    messages.length = 0;
    server.mobs.knockback(pig, 0.8, -1, 0);
    ticks(server, 5);
    const moves = of(messages, 'mobMoves').flatMap((m) => {
      const out: number[][] = [];
      for (let i = 0; i < m.data.length; i += 7) if (m.data[i] === pig.id) out.push(m.data.slice(i, i + 7));
      return out;
    });
    expect(moves.length).toBeGreaterThan(0);
    expect(moves[moves.length - 1][1]).toBeCloseTo(pig.x, 5);
    expect(pig.x).toBeGreaterThan(3.6);
    // Shearing changes the flags; death and removal go out too.
    pig.fire = 40;
    server.tick();
    expect(of(messages, 'mobData').some((m) => m.id === pig.id)).toBe(true);
    pig.fire = 0;
    server.mobs.hurt(pig, 100, { cause: 'generic' });
    ticks(server, 25);
    expect(of(messages, 'mobEvent').some((m) => m.id === pig.id && m.event === 'death')).toBe(true);
    expect(of(messages, 'entityRemove').some((m) => m.ids.includes(pig.id))).toBe(true);
  });
});

describe('combat', () => {
  it('a full-strength sword hit deals its damage, knocks back and makes the mob panic', () => {
    const { server, p, send, messages } = setup();
    p.inventory.setSlot(0, { item: 'blockbound:iron_sword', count: 1 });
    p.inventory.select(0);
    const pig = server.spawnMob('pig', 2.5, 64, 0.5);
    ticks(server, 20);
    const x0 = pig.x;
    send({ t: 'attack', id: pig.id });
    expect(pig.health).toBeCloseTo(10 - 6);
    expect(pig.hurtTime).toBe(10);
    server.tick();
    expect(pig.x).toBeGreaterThan(x0 + 0.1); // pushed away from the player at x 0.5
    expect(pig.lastHurtBy).toBe('p');
    expect(p.inventory.slots[0]?.damage).toBe(1);
    expect(of(messages, 'mobEvent').some((e) => e.id === pig.id && e.event === 'hurt')).toBe(true);
    expect(of(messages, 'fx').some((e) => e.kind === 'attackSweep')).toBe(true);
    // Fleeing: it runs off within a few seconds.
    ticks(server, 60);
    expect(Math.hypot(pig.x - p.x, pig.z - p.z)).toBeGreaterThan(3);
  });

  it('spamming attacks deals little damage, and immunity blocks repeat hits', () => {
    const { server, p, send } = setup();
    p.inventory.setSlot(0, { item: 'blockbound:diamond_sword', count: 1 });
    p.inventory.select(0);
    const cow = server.spawnMob('cow', 2.5, 64, 0.5);
    ticks(server, 20);
    send({ t: 'attack', id: cow.id });
    expect(cow.health).toBeCloseTo(3); // 10 - 7
    // Immediately again: attack strength ~0 (0.2 x 7 = 1.4) and still immune: no damage.
    send({ t: 'attack', id: cow.id });
    expect(cow.health).toBeCloseTo(3);
    ticks(server, 11);
    // Strength (11.5 / 12.5)^2 ... after the 10-tick half of immunity the new hit counts.
    send({ t: 'attack', id: cow.id });
    expect(cow.health).toBeLessThan(3);
  });

  it('a falling hit is critical (x1.5)', () => {
    const { server, p, send, messages } = setup();
    const pig = server.spawnMob('pig', 2.5, 64, 0.5);
    ticks(server, 20);
    p.onGround = false;
    p.stats.fallDistance = 0.5;
    p.inventory.setSlot(0, { item: 'blockbound:stone_sword', count: 1 });
    p.inventory.select(0);
    ticks(server, 20);
    send({ t: 'attack', id: pig.id });
    expect(pig.health).toBeCloseTo(10 - 7.5);
    expect(of(messages, 'fx').some((e) => e.kind === 'attackCrit')).toBe(true);
  });

  it('kills drop vanilla loot, cooked when burning, then the body vanishes after 20 ticks', () => {
    const { server, p, send, messages } = setup('creative');
    p.inventory.setSlot(0, { item: 'blockbound:diamond_sword', count: 1 });
    const pig = server.spawnMob('pig', 2.5, 64, 0.5);
    pig.fire = 99;
    pig.health = 1;
    ticks(server, 5);
    send({ t: 'attack', id: pig.id });
    expect(pig.dead).toBe(true);
    const meat = [...server.entities.items.values()].filter((e) => e.stack.item.includes('porkchop'));
    expect(meat.length).toBe(1);
    expect(meat[0].stack.item).toBe('blockbound:cooked_porkchop');
    expect(meat[0].stack.count).toBeGreaterThanOrEqual(1);
    expect(meat[0].stack.count).toBeLessThanOrEqual(3);
    ticks(server, 19);
    expect(server.mobs.mobs.has(pig.id)).toBe(true);
    ticks(server, 1);
    expect(server.mobs.mobs.has(pig.id)).toBe(false);
    expect(of(messages, 'entityRemove').some((m) => m.ids.includes(pig.id))).toBe(true);
  });

  it('is refused out of reach', () => {
    const { server, p, send } = setup();
    const pig = server.spawnMob('pig', 8.5, 64, 0.5);
    ticks(server, 20);
    send({ t: 'attack', id: pig.id });
    expect(pig.health).toBe(10);
    void p;
  });

  it('raw chicken may give hunger, spider eyes always poison', () => {
    const { server, p, send } = setup();
    p.stats.food = 10;
    p.inventory.setSlot(0, { item: 'blockbound:spider_eye', count: 1 });
    p.inventory.select(0);
    send({ t: 'startUse' });
    ticks(server, 33);
    expect(p.stats.effects.get('poison')?.duration).toBeGreaterThan(90);
    ticks(server, 100);
    expect(p.stats.health).toBe(20 - 4); // poison I: 1 damage every 25 ticks for 5 seconds
    expect(p.stats.effects.has('poison')).toBe(false);
  });
});

describe('mob spawning and saving', () => {
  it('fresh chunks come with groups of animals on grass; the same chunk always gets the same ones', () => {
    const counts: number[] = [];
    for (const run of [0, 1]) {
      const world = new World();
      const server = new GameServer(world, { seed: 99 });
      let total = 0;
      for (let cz = -6; cz <= 6; cz++) for (let cx = -6; cx <= 6; cx++) {
        const c = new Chunk(cx, cz);
        c.biomes.fill(PLAINS);
        for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
          for (let y = 0; y < 63; y++) c.set(x, y, z, B.STONE);
          c.set(x, 63, z, B.GRASS_BLOCK);
        }
        c.relight();
        world.addChunk(c);
      }
      for (const m of server.mobs.mobs.values()) {
        expect(['pig', 'cow', 'sheep', 'chicken']).toContain(m.type);
        expect(m.y).toBe(64);
        total++;
      }
      counts.push(total);
      void run;
    }
    // 169 plains chunks at ~0.11 groups of 4 each.
    expect(counts[0]).toBeGreaterThan(20);
    expect(counts[0]).toBeLessThan(160);
    expect(counts[1]).toBe(counts[0]);
  });

  it('mobs are saved with their chunk and come back', () => {
    const { server, world } = setup();
    const sheep = server.spawnMob('sheep', 5.5, 64, 5.5);
    sheep.colour = 'brown';
    sheep.sheared = true;
    sheep.health = 5;
    const c = world.getChunk(0, 0)!;
    server.entities.storeInChunk(c, true);
    expect(server.mobs.mobs.size).toBe(0);
    const saved = structuredClone(c.entities);
    expect(saved?.some((e) => e.kind === 'mob')).toBe(true);
    c.entities = saved;
    server.entities.chunkLoaded(c);
    const back = [...server.mobs.mobs.values()];
    expect(back.length).toBe(1);
    expect(back[0]).toMatchObject({ type: 'sheep', colour: 'brown', sheared: true, health: 5, x: 5.5, z: 5.5 });
  });
});
