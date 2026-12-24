import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { CRAFTS, CRAFT_TYPES, craftItem, hullSpots, type CraftType } from '../../src/mobs/crafts';
import { MOBS, MOB_TYPES } from '../../src/mobs/defs';
import { hullFits } from '../../src/server/mobs/craft';
import type { Mob } from '../../src/server/mobs/Mob';
import type { ServerMessage } from '../../src/game/protocol';
import { CRAFTING } from '../../src/inventory/recipes';
import { getItem } from '../../src/inventory/items';
import { flatWorld } from './helpers';

/** A sea on the flat world: from (x0, z0) to (x1, z1), `deep` blocks deep, its surface just under y = 64. */
function sea(world: ReturnType<typeof flatWorld>, x0: number, z0: number, x1: number, z1: number, deep = 4) {
  for (let y = 64 - deep; y < 64; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) world.setBlock(x, y, z, B.WATER);
}
const TOP = 64 - 1 / 9;

function setup(deep = 4, area: [number, number, number, number] = [-30, -30, 30, 30], mode: 'survival' | 'creative' = 'survival') {
  const world = flatWorld(3, 64);
  sea(world, ...area, deep);
  const server = new GameServer(world, { seed: 5, spawn: { x: 40, y: 64, z: 40 } });
  server.mobs.spawning = false;
  const heard: ServerMessage[] = [];
  const join = (id: string, x = 0.5, z = 0.5) => {
    const p = createServerPlayer({ id, x, y: 64, z, gameMode: mode, send: (m) => { if (id === 'p') heard.push(m); } });
    p.onGround = true;
    server.addPlayer(p);
    return p;
  };
  return { world, server, heard, join, p: join('p') };
}
const ticks = (s: GameServer, n: number, each?: () => void) => { for (let i = 0; i < n; i++) { each?.(); s.tick(); } };
type P = ReturnType<typeof createServerPlayer>;
const board = (s: GameServer, p: P, m: Mob) => { p.x = m.x; p.y = m.y + 1; p.z = m.z; s.handle(p.id, { t: 'interact', id: m.id } as never); };
const drive = (s: GameServer, id: string, forward: number, strafe = 0, more: object = {}) => s.handle(id, { t: 'ride', forward, strafe, sneak: false, yaw: 0, pitch: 0, ...more } as never);
const launch = (s: GameServer, type: CraftType, x = 0.5, z = 0.5, yaw = 0, y = TOP - CRAFTS[type].draft) => s.mobs.spawn(type, x, y, z, yaw);
const pace = (m: Mob) => Math.hypot(m.vx, m.vz);

describe('all three', () => {
  it('are things to make and to put down, not living kinds with eggs', () => {
    for (const t of CRAFT_TYPES) {
      expect(MOB_TYPES).not.toContain(t);
      expect(getItem(craftItem(t))).toMatchObject({ use: 'craft', craft: t, maxStack: 1 });
      const r = CRAFTING.find((q) => JSON.stringify(q).includes(`"${craftItem(t)}"`));
      expect(r, t).toBeTruthy();
      expect(MOBS[t].mount!.seats).toBe(CRAFTS[t].seats.length);
    }
  });

  it.each(CRAFT_TYPES)('%s: floats at its water line, dropped from above or let go below', (type) => {
    const { server } = setup(6);
    for (const y of [TOP + 1, TOP - 1.2]) {
      const m = launch(server, type, 0.5, 0.5, 0, y);
      ticks(server, 200);
      expect(TOP - m.y).toBeGreaterThan(CRAFTS[type].draft - 0.12);
      expect(TOP - m.y).toBeLessThan(CRAFTS[type].draft + 0.12);
      expect(m.craft!.afloat).toBe(true);
      server.mobs.mobs.delete(m.id);
    }
    // Only a submarine left deep down stays there.
    const m = launch(server, type, 0.5, 0.5, 0, TOP - 4);
    ticks(server, 200);
    if (type === 'submarine') expect(m.y).toBeCloseTo(TOP - 4, 1); else expect(m.y).toBeGreaterThan(TOP - 0.7);
  });

  it.each(CRAFT_TYPES)('%s: drives ahead, slows down, goes astern, and turns both ways', (type) => {
    const { server, p } = setup(6), d = CRAFTS[type], m = launch(server, type, 0.5, 25);
    board(server, p, m);
    expect(m.riders).toEqual(['p']);
    let fastest = 0;
    ticks(server, 55, () => { drive(server, 'p', 1); fastest = Math.max(fastest, pace(m)); });
    expect(m.z).toBeLessThan(18);
    expect(m.x).toBeCloseTo(0.5, 3);
    expect(fastest).toBeGreaterThan(d.top * 0.8);
    expect(fastest).toBeLessThan(d.top * 1.02);
    const [x, , z] = [m.x, m.y, m.z];
    expect(Math.hypot(p.x - x, p.z - z)).toBeLessThan(1.5); // whoever steers goes along
    ticks(server, 160, () => drive(server, 'p', 0));
    expect(pace(m)).toBeLessThan(0.01);
    const at = m.z;
    ticks(server, 40, () => drive(server, 'p', -1));
    expect(m.z).toBeGreaterThan(at + 1);
    ticks(server, 80, () => drive(server, 'p', 0));
    const yaw = m.yaw;
    ticks(server, 10, () => drive(server, 'p', 0.5, 1));
    expect(m.yaw).toBeGreaterThan(yaw + 0.05); // to the left
    ticks(server, 40, () => drive(server, 'p', 0.5, -1));
    expect(m.yaw).toBeLessThan(yaw);
  });

  it.each(CRAFT_TYPES)('%s: comes to rest at the shore, never inside it, and backs off again', (type) => {
    const { server, p, world } = setup(6, [-12, -12, 12, 12]), m = launch(server, type, 0.5, 5.5);
    board(server, p, m);
    let inside = 0;
    ticks(server, 160, () => { drive(server, 'p', 1, Math.sin(m.age / 9)); if (!hullFits(world, CRAFTS[type], m.x, m.y, m.z, m.yaw)) inside++; });
    expect(inside).toBe(0);
    for (const s of hullSpots(CRAFTS[type])) {
      const x = m.x - Math.sin(m.yaw) * s, z = m.z - Math.cos(m.yaw) * s;
      if (m.y < 64) expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThan(14);
    }
    const from = [m.x, m.z];
    ticks(server, 60, () => drive(server, 'p', -1));
    expect(Math.hypot(m.x - from[0], m.z - from[1])).toBeGreaterThan(0.8);
  });

  it.each(CRAFT_TYPES)('%s: on land it hardly moves', (type) => {
    const { server, p } = setup(2, [20, 20, 22, 22]), m = launch(server, type, 0.5, 0.5, 0, 64);
    board(server, p, m);
    ticks(server, 100, () => drive(server, 'p', 1));
    expect(m.y).toBeCloseTo(64, 3);
    expect(Math.hypot(m.x - 0.5, m.z - 0.5)).toBeLessThan(6);
  });

  it.each(CRAFT_TYPES)('%s: takes as many as it has seats; the next moves up when the first gets out', (type) => {
    const { server, p, join } = setup(6), m = launch(server, type), n = CRAFTS[type].seats.length;
    board(server, p, m);
    const crew = Array.from({ length: n }, (_, i) => join(`q${i}`));
    for (const q of crew) board(server, q, m);
    expect(m.riders).toEqual(['p', ...crew.slice(0, n - 1).map((q) => q.id)]);
    // Only the first one's hands are on the helm.
    ticks(server, 20, () => drive(server, crew[0].id, 1));
    expect(pace(m)).toBeLessThan(0.02);
    ticks(server, 1, () => drive(server, 'p', 0, 0, { sneak: true }));
    expect(p.riding).toBeNull();
    expect(m.riders[0]).toBe('q0');
    ticks(server, 20, () => drive(server, 'q0', 1));
    expect(pace(m)).toBeGreaterThan(0.1);
    server.removePlayer('q0');
    expect(m.riders).not.toContain('q0');
  });

  it.each(CRAFT_TYPES)('%s: comes back from a save where it was, with its damage, name and load', (type) => {
    const { server } = setup(6), m = launch(server, type, 3.5, 4.5, 1);
    m.customName = 'Nora';
    m.craft!.hull = 30;
    if (m.craft!.hold) m.craft!.hold.items[53] = { item: 'blockbound:diamond', count: 7 };
    const saved = m.save();
    const again = setup(6).server;
    again.mobs.load(JSON.parse(JSON.stringify(saved)));
    const b = [...again.mobs.mobs.values()].find((q) => q.type === type)!;
    expect([b.x, b.z, b.yaw, b.customName, b.craft!.hull]).toEqual([m.x, m.z, m.yaw, 'Nora', 30]);
    if (type === 'expedition_boat') expect(b.craft!.hold!.items[53]).toMatchObject({ item: 'blockbound:diamond', count: 7 });
    // Nobody about for a long time: it is still there.
    ticks(again, 400);
    expect(b.alive).toBe(true);
  });

  it.each(CRAFT_TYPES)('%s: is broken by blows and falls to pieces that can be picked up; mends if left alone', (type) => {
    const { server, p } = setup(6), m = launch(server, type);
    if (m.craft!.hold) m.craft!.hold.items[0] = { item: 'blockbound:apple', count: 3 };
    p.x = m.x + 2; p.z = m.z; p.y = 64;
    const hit = () => { p.attackTicker = 100; server.handle('p', { t: 'attack', id: m.id } as never); };
    hit(); ticks(server, 1);
    expect(m.alive).toBe(true);
    expect(m.craft!.hull).toBeGreaterThan(0);
    ticks(server, 60);
    expect(m.craft!.hull).toBe(0);
    for (let i = 0; i < 40 && m.alive; i++) { hit(); ticks(server, 1); }
    expect(m.alive).toBe(false);
    const left = [...server.entities.items.values()].map((e) => `${e.stack.item} ${e.stack.count}`);
    expect(left).toContain(`${craftItem(type)} 1`);
    if (type === 'expedition_boat') expect(left).toContain('blockbound:apple 3');
  });

  it('are put down on water where one looks, once, and used up', () => {
    for (const type of CRAFT_TYPES) {
      const { server, p } = setup(6, [-12, -30, 12, -2]);
      p.inventory.slots[p.inventory.selected] = { item: craftItem(type), count: 1 };
      p.x = 0.5; p.z = -0.5;
      server.handle('p', { t: 'useItem', yaw: 0, pitch: -0.55 } as never);
      ticks(server, 60);
      const all = [...server.mobs.mobs.values()].filter((m) => m.craft);
      expect(all.map((m) => m.type), type).toEqual([type]);
      expect(all[0].craft!.afloat).toBe(true);
      expect(all[0].z).toBeLessThan(-2);
      expect(p.inventory.slots[p.inventory.selected]).toBeNull();
    }
  });
});

describe('the motor boat', () => {
  it('does not turn where its hull has no room, and is not wedged by trying', () => {
    // A canal two blocks wide.
    const { server, p, world } = setup(3, [-1, -20, 0, 20]), m = launch(server, 'motor_boat', 0, 0);
    board(server, p, m);
    ticks(server, 60, () => drive(server, 'p', 0, 1));
    expect(Math.abs(m.yaw)).toBeLessThan(0.8);
    expect(hullFits(world, CRAFTS.motor_boat, m.x, m.y, m.z, m.yaw)).toBe(true);
    ticks(server, 60, () => drive(server, 'p', 1, -Math.sign(m.yaw) * 0.5));
    expect(Math.abs(m.z)).toBeGreaterThan(3);
  });

  it('runs through lily pads, and leaves them', () => {
    const { server, p, world } = setup(3), m = launch(server, 'motor_boat', 0.5, 10.5);
    world.setBlock(0, 64, 0, B.LILY_PAD);
    board(server, p, m);
    ticks(server, 60, () => drive(server, 'p', 1));
    expect(m.z).toBeLessThan(-3);
    expect(world.getBlock(0, 64, 0)).toBe(B.AIR);
  });
});

describe('the iron expedition boat', () => {
  it('breaks its way through ice that stops the motor boat', () => {
    for (const [type, through] of [['expedition_boat', true], ['motor_boat', false]] as const) {
      const { server, p, world } = setup(4), m = launch(server, type, 0.5, 20.5);
      for (let z = 0; z <= 6; z++) for (let x = -30; x <= 30; x++) world.setBlock(x, 63, z, B.ICE);
      board(server, p, m);
      ticks(server, 200, () => drive(server, 'p', 1));
      if (through) expect(m.z).toBeLessThan(0); else expect(m.z).toBeGreaterThan(6);
    }
  });

  it('opens its hold to whoever is aboard, and keeps what is put there', () => {
    const { server, p } = setup(6), m = launch(server, 'expedition_boat');
    board(server, p, m);
    server.handle('p', { t: 'openInventory' } as never);
    expect(p.menu).toBeTruthy();
    expect(m.craft!.hold!.items).toHaveLength(54);
  });

  it('is firm underfoot for someone who stands on its deck', () => {
    const { server } = setup(6), m = launch(server, 'expedition_boat');
    ticks(server, 20);
    const backs = server.mobs.backsNear({ id: 'x', x: m.x, y: m.y + CRAFTS.expedition_boat.deck, z: m.z });
    expect(backs.length).toBe(hullSpots(CRAFTS.expedition_boat).length);
    expect(backs[0].top).toBeCloseTo(m.y + 1.05, 6);
  });
});

describe('the submarine', () => {
  it('dives and rises with its keys, hangs in the water between, and does not leap out', () => {
    const { server, p } = setup(20), m = launch(server, 'submarine');
    board(server, p, m);
    ticks(server, 80, () => drive(server, 'p', 0, 0, { down: true }));
    const deep = m.y;
    expect(deep).toBeLessThan(TOP - 9);
    expect(m.craft!.under).toBe(true);
    ticks(server, 100, () => drive(server, 'p', 0));
    expect(Math.abs(m.y - deep)).toBeLessThan(1.5);
    const hang = m.y;
    ticks(server, 60, () => drive(server, 'p', 0));
    expect(Math.abs(m.y - hang)).toBeLessThan(0.05);
    let high = -99;
    ticks(server, 160, () => { drive(server, 'p', 0, 0, { jump: true }); high = Math.max(high, m.y); });
    expect(TOP - m.y).toBeCloseTo(CRAFTS.submarine.draft, 0);
    expect(high).toBeLessThan(TOP - 0.4);
  });

  it('travels under water with air for those inside; outside one drowns', () => {
    const { server, p, join } = setup(12), m = launch(server, 'submarine', 0.5, 25), swimmer = join('s', 10.5, 10.5);
    board(server, p, m);
    swimmer.y = 54;
    ticks(server, 60, () => drive(server, 'p', 0, 0, { down: true }));
    ticks(server, 150, () => drive(server, 'p', m.z > -20 ? 1 : 0));
    expect(m.z).toBeLessThan(-10);
    ticks(server, 300, () => drive(server, 'p', 0));
    expect(p.riding).toBe(m.id);
    expect(p.stats.air).toBe(300);
    expect(p.stats.health).toBe(20);
    expect(swimmer.stats.air).toBeLessThan(300);
  });

  it('lies on the bottom without sinking into it, and lets one out there', () => {
    const { server, p, world } = setup(10), m = launch(server, 'submarine');
    board(server, p, m);
    ticks(server, 160, () => drive(server, 'p', 0, 0, { down: true }));
    expect(m.y).toBeGreaterThanOrEqual(54 - 1e-6);
    expect(m.y).toBeLessThan(54.2);
    ticks(server, 1, () => drive(server, 'p', 0, 0, { sneak: true }));
    expect(p.riding).toBeNull();
    expect(B.IS_SOLID[world.getBlock(Math.floor(p.x), Math.floor(p.y + 0.01), Math.floor(p.z))]).toBeFalsy();
    ticks(server, 40);
    expect(p.stats.air).toBeLessThan(300);
  });
});

it('nobody in creative mode has to pick up what they knock to pieces', () => {
  const { server, p } = setup(6, [-30, -30, 30, 30], 'creative'), m = launch(server, 'motor_boat');
  p.x = m.x + 2; p.z = m.z;
  server.handle('p', { t: 'attack', id: m.id } as never);
  ticks(server, 2);
  expect(m.alive).toBe(false);
  expect(server.entities.items.size).toBe(0);
});
