import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { armoured, CHARGE_TICKS, headAt } from '../../src/server/mobs/wither';
import type { ServerMessage } from '../../src/game/protocol';
import { flatWorld } from './helpers';

const id = (n: string) => B.blockIdByName(`blockbound:${n}`);
function setup(o: { difficulty?: 'peaceful' | 'easy' | 'normal' | 'hard'; mode?: 'survival' | 'creative'; x?: number } = {}) {
  const world = flatWorld(4, 64);
  const server = new GameServer(world, { seed: 5, spawn: { x: 40, y: 64, z: 40 }, difficulty: o.difficulty ?? 'normal' });
  server.mobs.spawning = false;
  const got: ServerMessage[] = [];
  const p = createServerPlayer({ id: 'p', x: o.x ?? 12.5, y: 64, z: 0.5, gameMode: o.mode ?? 'creative', send: (m) => { got.push(m); } });
  p.onGround = true;
  server.addPlayer(p);
  const run = (n: number, until?: () => boolean) => { for (let i = 0; i < n; i++) { server.tick(); if (until?.()) return i; } return n; };
  const withers = () => [...server.mobs.mobs.values()].filter((m) => m.type === 'wither');
  const bars = () => got.filter((m) => m.t === 'boss') as Extract<ServerMessage, { t: 'boss' }>[];
  const heard = (n: string) => got.some((m) => m.t === 'sound' && m.name === n);
  const spawn = (x = 0.5, y = 66) => server.mobs.spawn('wither', x, y, 0.5);
  /** The body, and all but one of the skulls; the last is set by the player. */
  const body = (soil: string) => {
    for (const [x, y] of [[0, 64], [-1, 65], [0, 65], [1, 65]]) world.setBlock(x, y, 0, id(soil));
    world.setBlock(-1, 66, 0, id('wither_skeleton_skull')); world.setBlock(0, 66, 0, id('wither_skeleton_skull'));
  };
  const last = () => {
    p.x = 3.5; p.z = 0.5; p.y = 65;
    p.inventory.slots[0] = { item: 'blockbound:wither_skeleton_skull', count: 1 }; p.inventory.selected = 0;
    server.handle('p', { t: 'placeBlock', x: 1, y: 65, z: 0, face: 2 });
  };
  return { world, server, p, got, run, withers, bars, heard, spawn, body, last };
}

describe('the Wither', () => {
  for (const soil of ['soul_sand', 'soul_soil']) it(`is built of ${soil} and three skulls, and gathers strength for eleven seconds`, () => {
    const s = setup();
    s.body(soil);
    expect(s.withers()).toHaveLength(0);
    s.world.setBlock(1, 66, 0, id('wither_skeleton_skull'));
    const w = s.server.mobs.buildWither(1, 66, 0)!;
    expect(w).toBeTruthy();
    for (const [x, y] of [[0, 64], [-1, 65], [0, 65], [1, 65], [-1, 66], [0, 66], [1, 66]]) expect(s.world.getBlock(x, y, 0)).toBe(B.AIR);
    expect(w.health).toBeCloseTo(100, 0);
    s.run(2);
    expect(s.server.mobs.hurt(w, 50, { cause: 'player', player: { id: 'p', x: s.p.x, z: s.p.z } })).toBe(0);
    expect(s.bars().at(-1)).toMatchObject({ id: `mob:${w.id}`, bar: { name: 'Wither', colour: 'purple', dark: true } });
    expect(s.bars().at(-1)!.bar!.health).toBeLessThan(0.05);
    s.run(CHARGE_TICKS + 2);
    expect(w.wither!.charge).toBe(0);
    expect(w.health).toBe(300);
    expect(s.heard('entity.wither.spawn')).toBe(true);
    expect(s.got.some((m) => m.t === 'explosion' && m.power === 7)).toBe(true);
    expect(s.world.getBlock(0, 63, 0)).toBe(B.AIR); // it left a hole
  });
  it('comes when a player sets the last skull', () => {
    const s = setup();
    s.body('soul_sand');
    s.last();
    expect(s.withers()).toHaveLength(1);
  });
  it('does not come on Peaceful, nor out of a body with something beside its foot', () => {
    const s = setup({ difficulty: 'peaceful' });
    s.body('soul_sand');
    s.world.setBlock(1, 66, 0, id('wither_skeleton_skull'));
    expect(s.server.mobs.buildWither(1, 66, 0)).toBeNull();
    const t = setup();
    t.body('soul_sand');
    t.world.setBlock(1, 66, 0, id('wither_skeleton_skull'));
    t.world.setBlock(1, 64, 0, B.STONE);
    expect(t.server.mobs.buildWither(1, 66, 0)).toBeNull();
  });
  it('shoots skulls that hurt and wither, from all three heads, and hovers over whom it hunts', () => {
    const s = setup({ mode: 'survival' });
    const w = s.spawn(), from = new Set<number>();
    let top = 0, withered = false;
    s.run(260, () => {
      for (const t of s.server.entities.thrown.values()) if (t.age <= 1 && t.owner === w.id) for (const i of [0, 1, 2]) { const [x, y, z] = headAt(w, i); if (Math.hypot(t.x - x, t.y - y, t.z - z) < 1.2) from.add(i); }
      top = Math.max(top, w.y); withered ||= s.p.stats.effects.has('wither');
      return s.p.stats.dead;
    });
    expect(from.size).toBeGreaterThanOrEqual(2);
    expect(s.p.stats.health).toBeLessThan(20);
    expect(withered).toBe(true);
    expect(top).toBeGreaterThan(67.5);
  });
  it('hunts animals, spares the dead, and leaves a rose where it killed', () => {
    const s = setup();
    const w = s.spawn();
    const cow = s.server.mobs.spawn('cow', 7.5, 64, 0.5), husk = s.server.mobs.spawn('zombie', -7.5, 64, 0.5);
    husk.noAi = cow.noAi = true;
    s.run(600, () => !cow.alive);
    expect(cow.alive).toBe(false);
    expect(w.target === `mob:${husk.id}`).toBe(false);
    let rose = [...s.server.entities.items.values()].some((e) => e.stack.item === 'blockbound:wither_rose');
    for (let x = 0; x < 28; x++) for (let z = -12; z < 12; z++) for (let y = 61; y < 66; y++) rose ||= s.world.getBlock(x, y, z) === B.WITHER_ROSE;
    expect(rose).toBe(true);
  });
  it('breaks what is about it a second after a blow, but not bedrock', () => {
    const s = setup();
    const w = s.spawn(0.5, 64);
    s.world.setBlock(1, 65, 0, id('obsidian')); s.world.setBlock(-1, 65, 0, B.BEDROCK);
    w.vy = 0;
    s.server.mobs.hurt(w, 5, { cause: 'player', player: { id: 'p', x: s.p.x, z: s.p.z } });
    const y = w.y;
    for (let i = 0; i < 22; i++) { w.x = 0.5; w.z = 0.5; w.y = y; w.vx = w.vy = w.vz = 0; s.server.tick(); }
    expect(s.world.getBlock(1, 65, 0)).toBe(B.AIR);
    expect(s.world.getBlock(-1, 65, 0)).toBe(B.BEDROCK);
    expect([...s.server.entities.items.values()].some((e) => e.stack.item === 'blockbound:obsidian')).toBe(true);
  });
  it('turns arrows away at half its health, takes no effects and heals', () => {
    const s = setup();
    const w = s.spawn();
    expect(s.server.mobs.hurt(w, 10, { cause: 'arrow' })).toBeGreaterThan(0);
    w.health = 150; w.invulnerable = 0;
    expect(armoured(w)).toBe(true);
    expect(s.server.mobs.hurt(w, 10, { cause: 'arrow' })).toBe(0);
    expect(s.server.mobs.hurt(w, 10, { cause: 'player', player: { id: 'p', x: s.p.x, z: s.p.z } })).toBeGreaterThan(0);
    expect(s.server.mobs.addEffect(w, 'poison', 200, 0)).toBe(false);
    const h = w.health;
    s.run(60);
    expect(w.health).toBeGreaterThan(h + 1);
  });
  it('drops a nether star that no blast destroys, 50 experience, and its bar goes', () => {
    const s = setup();
    const w = s.spawn();
    s.run(3);
    s.server.mobs.hurt(w, 1000, { cause: 'player', player: { id: 'p', x: s.p.x, z: s.p.z } });
    const star = () => [...s.server.entities.items.values()].find((e) => e.stack.item === 'blockbound:nether_star');
    expect(star()).toBeTruthy();
    s.run(2);
    expect(s.bars().at(-1)!.bar).toBeNull();
    s.server.explode({ x: star()!.x, y: star()!.y + 0.5, z: star()!.z, power: 6, cause: 'explosion' });
    expect(star()).toBeTruthy();
    expect(s.server.mobs.xpReward(w)).toBe(50);
  });
  it('is kept with how far it has got, and never goes away of itself', () => {
    const s = setup();
    const w = s.spawn();
    w.wither!.charge = 100;
    const kept = JSON.parse(JSON.stringify(w.save()));
    s.server.mobs.remove(w);
    const back = s.server.mobs.load(kept)!;
    expect(back.wither!.charge).toBe(100);
    expect(back.persistent).toBe(true);
  });
  it('a blue skull breaks obsidian, a black one does not', () => {
    for (const [ball, broke] of [['blue', true], ['skull', false]] as const) {
      const s = setup();
      s.world.setBlock(0, 70, 0, id('obsidian'));
      const t = s.server.entities.spawnThrown('blockbound:wither_skull', 0.5, 74, 0.5);
      t.fireball = ball; t.vy = -0.5;
      s.run(60, () => t.removed);
      expect(s.world.getBlock(0, 70, 0) === B.AIR, ball).toBe(broke);
    }
  });
});
