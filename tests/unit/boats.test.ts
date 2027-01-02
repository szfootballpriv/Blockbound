import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { BOAT_TYPES, BOAT_WOODS, CRAFTS, boatOf, boatType } from '../../src/mobs/crafts';
import { MOBS } from '../../src/mobs/defs';
import type { Mob } from '../../src/server/mobs/Mob';
import { CRAFTING } from '../../src/inventory/recipes';
import { getItem } from '../../src/inventory/items';
import { flatWorld } from './helpers';

const TOP = 64 - 1 / 9;
function setup(floor: number | null = B.WATER) {
  const world = flatWorld(4, 64);
  if (floor !== null) for (let y = floor === B.WATER ? 60 : 63; y < 64; y++) for (let z = -50; z <= 50; z++) for (let x = -50; x <= 50; x++) world.setBlock(x, y, z, floor);
  const server = new GameServer(world, { seed: 5, spawn: { x: 60, y: 64, z: 60 } });
  server.mobs.spawning = false;
  const join = (id: string, mode: 'survival' | 'creative' = 'survival') => {
    const p = createServerPlayer({ id, x: 0.5, y: 64, z: 0.5, gameMode: mode, send: () => undefined });
    p.onGround = true; server.addPlayer(p);
    return p;
  };
  return { world, server, join, p: join('p') };
}
const ticks = (s: GameServer, n: number, each?: () => void) => { for (let i = 0; i < n; i++) { each?.(); s.tick(); } };
const board = (s: GameServer, p: ReturnType<typeof createServerPlayer>, m: Mob) => { p.x = m.x; p.y = m.y + 1; p.z = m.z; return s.handle(p.id, { t: 'interact', id: m.id } as never); };
const drive = (s: GameServer, id: string, forward: number, strafe = 0) => s.handle(id, { t: 'ride', forward, strafe, sneak: false, yaw: 0, pitch: 0 } as never);
const boat = (s: GameServer, type = 'oak_boat', x = 0.5, z = 0.5, y = TOP - 0.3) => s.mobs.spawn(type as 'oak_boat', x, y, z, 0);
const pace = (m: Mob) => Math.hypot(m.vx, m.vz);

describe('boats and rafts', () => {
  it('there are eleven, each also with a chest, made as in Java', () => {
    expect(BOAT_TYPES.length).toBe(22);
    expect(boatOf('bamboo_chest_raft')).toEqual({ wood: 'bamboo', chest: true, raft: true });
    expect(boatOf('motor_boat')).toBeNull();
    expect(MOBS.dark_oak_chest_boat.displayName).toBe('Dark Oak Boat with Chest');
    for (const w of BOAT_WOODS) for (const chest of [false, true]) {
      const t = boatType(w, chest);
      expect(getItem(`blockbound:${t}`), t).toMatchObject({ maxStack: 1, craft: t, fuel: 1200 });
      expect(CRAFTING.some((r) => JSON.stringify(r).includes(`"blockbound:${t}"`)), t).toBe(true);
      expect(CRAFTS[t].seats.length).toBe(chest ? 1 : 2);
    }
  });
  it('floats with two thirds of it under; one that is all under water goes to the bottom', () => {
    const { server } = setup();
    for (const y of [TOP + 2, TOP - 0.3]) {
      const m = boat(server, 'birch_boat', 0.5, 0.5, y);
      ticks(server, 120);
      expect(TOP - m.y, String(y)).toBeCloseTo(0.5625 * 0.65, 1);
      server.mobs.remove(m);
    }
    const m = boat(server, 'birch_boat', 0.5, 0.5, TOP - 1.5);
    ticks(server, 60);
    expect(m.y).toBeCloseTo(60, 2);
  });
  it('is rowed at 8 blocks a second, 40 on ice and more on blue ice, and 2 on grass', () => {
    for (const [floor, speed] of [[B.WATER, 8], [B.ICE, 40 * (1 - 0.98 ** 40)], [B.blockIdByName('blockbound:blue_ice'), 72.7 * (1 - 0.989 ** 40)], [null, 2]] as const) {
      const { server, p } = setup(floor), m = boat(server, 'oak_boat', 0.5, 45, floor === B.WATER ? TOP - 0.3 : 64);
      board(server, p, m);
      expect(p.riding).toBe(m.id);
      let top = 0;
      ticks(server, floor === B.WATER || floor === null ? 60 : 40, () => { drive(server, 'p', 1); top = Math.max(top, pace(m) * 20); });
      expect(Math.abs(top / speed - 1), `${floor}: ${top}`).toBeLessThan(0.05);
      expect(m.craft!.oars).toBe(3);
      drive(server, 'p', 0, 1); server.tick();
      expect(m.craft!.oars).toBe(2);
    }
  });
  it('turns on the spot with one oar, ten degrees a tick at most', () => {
    const { server, p } = setup(), m = boat(server);
    board(server, p, m);
    ticks(server, 60, () => drive(server, 'p', 0, 1));
    expect(m.craft!.spin).toBeCloseTo(10 * Math.PI / 180, 2);
    expect(pace(m)).toBeLessThan(0.06);
  });
  it('takes in a pig that it touches, then a player who rows with it behind; one alone sits in the middle', () => {
    const { server, p } = setup(), m = boat(server), pig = server.mobs.spawn('pig', 1, 64, 0.5, 0);
    ticks(server, 3);
    expect(pig.vehicle).toBe(m);
    expect(Math.hypot(pig.x - m.x, pig.z - m.z)).toBeLessThan(0.05);
    board(server, p, m);
    expect(p.riding).toBe(m.id);
    ticks(server, 20, () => drive(server, 'p', 1));
    expect(pig.z - m.z).toBeCloseTo(0.6, 1);
    expect(p.z - m.z).toBeCloseTo(-0.2, 1);
    const q = server.mobs.spawn('cow', m.x + 1, 64, m.z, 0);
    ticks(server, 3);
    expect(q.vehicle).toBeNull();
    // Squids and cod stay out of it, and so does whoever comes when it is steered.
    const other = boat(server, 'oak_boat', -20, 0.5), cod = server.mobs.spawn('cod', -20, 63.4, 0.5, 0);
    ticks(server, 3);
    expect(cod.vehicle).toBeNull();
    expect(other.passengers.length).toBe(0);
  });
  it('falls apart after enough blows, and leaves itself and what was in its chest', () => {
    const { server, p } = setup(), m = boat(server, 'cherry_chest_boat');
    m.craft!.hold!.items[4] = { item: 'blockbound:apple', count: 3 };
    server.mobs.hurt(m, 1, { cause: 'player', player: { id: 'p', x: 0, z: 5 } } as never);
    expect(m.alive).toBe(true);
    for (let i = 0; i < 5; i++) server.mobs.hurt(m, 1, { cause: 'player', player: { id: 'p', x: 0, z: 5 } } as never);
    expect(m.alive).toBe(false);
    expect([...server.entities.items.values()].map((e) => `${e.stack.count} ${e.stack.item}`).sort()).toEqual(['1 blockbound:cherry_chest_boat', '3 blockbound:apple']);
    void p;
  });
  it('is put down where one looks, and its chest opens with the sneak key', () => {
    const { server, p } = setup();
    for (let z = -2; z < 3; z++) for (let x = -1; x < 2; x++) server.world.setBlock(x, 63, z, B.STONE);
    p.inventory.setSlot(0, { item: 'blockbound:spruce_chest_boat', count: 1 }); p.inventory.select(0);
    server.handle('p', { t: 'useItem', yaw: 0, pitch: -0.42 } as never);
    const m = [...server.mobs.mobs.values()].find((o) => o.type === 'spruce_chest_boat')!;
    expect(m).toBeTruthy();
    expect(m.z).toBeLessThan(-2);
    expect(p.inventory.slots[0]).toBeNull();
    p.sneaking = true;
    p.x = m.x; p.z = m.z + 1.5;
    server.handle('p', { t: 'interact', id: m.id } as never);
    expect(p.riding).toBeNull();
    expect(p.menu).toBeTruthy();
  });
  it('comes back from a save with its load and the animal in it', () => {
    const { server } = setup(), m = boat(server, 'jungle_boat'), pig = server.mobs.spawn('pig', m.x, 64, m.z, 0);
    pig.mount(m);
    const s = JSON.parse(JSON.stringify(m.save()));
    server.mobs.remove(pig); server.mobs.remove(m);
    const n = server.mobs.load(s)!;
    expect(n.type).toBe('jungle_boat');
    expect(n.passengers.map((o) => o.type)).toEqual(['pig']);
  });
  it('sinks with whoever is in it after three seconds under water', () => {
    const { server, p } = setup(), m = boat(server);
    board(server, p, m);
    m.y = 60.2;
    ticks(server, 3);
    for (let y = 60; y < 68; y++) for (let z = -3; z <= 3; z++) for (let x = -3; x <= 3; x++) server.world.setBlock(x, y, z, B.WATER);
    let n = 0;
    ticks(server, 80, () => { if (p.riding !== null) n++; });
    expect(p.riding).toBeNull();
  });
});
