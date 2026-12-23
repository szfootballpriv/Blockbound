import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import type { ClientMessage, ServerMessage } from '../../src/game/protocol';
import { Dimensions, type Realm } from '../../src/server/Dimensions';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import { NETHER, OVERWORLD } from '../../src/world/dimensions';
import { cellsOf, framedOpening, unlitOpening, type Axis } from '../../src/world/portalShape';
import type { World } from '../../src/world/World';
import { flatWorld } from './helpers';

const OVER = OVERWORLD.id, HELL = NETHER.id;

/** Two flat worlds that belong together: all of them is loaded unless `open` says no. */
function setup(o: { mode?: 'survival' | 'creative'; radius?: number; saved?: ReturnType<Dimensions['state']>; worlds?: [World, World] } = {}) {
  const [over, hell] = o.worlds ?? [flatWorld(o.radius ?? 5, 64), flatWorld(4, 64, NETHER)];
  const main = new GameServer(over, { seed: 5, portals: o.saved?.[OVER]?.portals }), other = new GameServer(hell, { main, seed: 6, portals: o.saved?.[HELL]?.portals });
  main.mobs.spawning = other.mobs.spawning = false;
  const open = { [OVER]: true, [HELL]: true } as Record<string, boolean>, held: string[] = [];
  const realm = (server: GameServer): Realm => ({ server, chunks: { hold: (n) => { held.push(n); }, letGo: () => undefined, around: () => open[server.world.dimension.id] } });
  const dims = new Dimensions(realm(main), [realm(other)]);
  /** Someone who walked there (whoever joins in a portal is left alone by it). */
  const join = (id = 'p', x = 0.5, y = 64, z = 0.5) => {
    const messages: ServerMessage[] = [];
    const p: ServerPlayer = createServerPlayer({ id, x, y, z, gameMode: o.mode ?? 'survival', send: (m) => { messages.push(structuredClone(m)); } });
    p.onGround = true;
    dims.join(p);
    p.portal.wait = 0;
    return { p, messages, send: (m: ClientMessage) => dims.handle(id, structuredClone(m)) };
  };
  /** The client says that it is there. */
  const settle = (p: ServerPlayer) => dims.handle(p.id, { t: 'move', x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: 0, onGround: true, flying: false, tp: p.teleportId });
  const run = (n: number) => { for (let i = 0; i < n; i++) dims.tick(); };
  return { over, hell, main, other, dims, open, join, settle, run };
}

/** An obsidian frame around an opening whose lowest corner is given; corners only if asked for. */
function frame(w: World, x: number, y: number, z: number, axis: Axis = 'x', width = 2, height = 3, corners = false): void {
  for (let i = -1; i <= width; i++) for (let j = -1; j <= height; j++) {
    const side = i < 0 || i === width, end = j < 0 || j === height;
    if ((!side && !end) || (side && end && !corners)) continue;
    w.setBlock(axis === 'x' ? x + i : x, y + j, axis === 'x' ? z : z + i, B.OBSIDIAN);
  }
}
const count = (w: World, id: number) => { let n = 0; for (const c of w.allChunks()) for (const s of c.sections) if (s) for (const v of s) if (v === id) n++; return n; };

describe('frames', () => {
  it('takes openings from 2x3 to 21x21, either way, corners or not', () => {
    for (const axis of ['x', 'z'] as const) for (const [w, h] of [[2, 3], [4, 5], [21, 21]]) for (const corners of [false, true]) {
      const world = flatWorld(3, 64);
      frame(world, -8, 70, -8, axis, w, h, corners);
      const at = (i: number, j: number): [number, number, number] => (axis === 'x' ? [-8 + i, 70 + j, -8] : [-8, 70 + j, -8 + i]);
      for (const c of [at(0, 0), at(w - 1, h - 1), at(w >> 1, h >> 1)]) expect(unlitOpening(world, ...c), `${axis} ${w}x${h}`).toMatchObject({ x: -8, y: 70, z: -8, axis, w, h });
    }
  });
  it('refuses those too small, too big, with a gap, of something else, or with something inside', () => {
    const tries: [string, number, number, ((w: World) => void)?][] = [
      ['1x3', 1, 3], ['2x2', 2, 2], ['22x3', 22, 3], ['2x22', 2, 22],
      ['gap', 2, 3, (w) => w.setBlock(-9, 71, 0, B.AIR)], ['gap below', 2, 3, (w) => w.setBlock(-8, 69, 0, B.AIR)], ['gap above', 2, 3, (w) => w.setBlock(-7, 73, 0, B.AIR)],
      ['crying obsidian', 2, 3, (w) => w.setBlock(-9, 71, 0, B.CRYING_OBSIDIAN)], ['a torch inside', 2, 3, (w) => w.setBlock(-7, 72, 0, B.TORCH)], ['water inside', 2, 3, (w) => w.setBlock(-7, 71, 0, B.WATER)],
    ];
    for (const [name, w, h, spoil] of tries) {
      const world = flatWorld(2, 64);
      frame(world, -8, 70, 0, 'x', w, h);
      spoil?.(world);
      expect(unlitOpening(world, -8, 70, 0), name).toBeNull();
    }
  });
});

describe('lighting and going out', () => {
  const lit = (axis: Axis = 'x') => {
    const s = setup(), { p, send } = s.join('p', 2.5, 64, 2.5);
    frame(s.over, 0, 64, 0, axis);
    p.inventory.setSlot(0, { item: 'blockbound:flint_and_steel', count: 1 });
    send({ t: 'selectSlot', slot: 0 });
    send({ t: 'placeBlock', x: 0, y: 63, z: 0, face: 2, height: 1 });
    return { ...s, p, send, id: axis === 'x' ? B.NETHER_PORTAL_X : B.NETHER_PORTAL_Z };
  };
  it('flint and steel fills the frame, for one use of it', () => {
    for (const axis of ['x', 'z'] as const) {
      const { over, p, id, main } = lit(axis);
      expect(count(over, id)).toBe(6);
      expect(count(over, B.FIRE_AGES[0])).toBe(0);
      expect(p.inventory.slots[0]?.damage).toBe(1);
      expect([...main.portals.list]).toEqual([{ x: 0, y: 64, z: 0, axis, w: 2, h: 3 }]);
    }
  });
  it('a fire that spreads into a frame lights it too, but not in an arena or without a frame', () => {
    const { over, run } = setup();
    frame(over, 0, 64, 0);
    over.setBlock(1, 64, 0, B.FIRE_AGES[3]);
    over.setBlock(6, 64, 6, B.FIRE_AGES[0]);
    run(1);
    expect(count(over, B.NETHER_PORTAL_X)).toBe(6);
    expect(B.FIRE_AGE[over.getBlock(6, 64, 6)]).toBeGreaterThanOrEqual(0);
  });
  it('goes out when any block of the frame goes, but not for a corner', () => {
    for (const [x, y] of [[-1, 65], [2, 64], [0, 63], [1, 67]]) {
      const { over, id, main, run } = lit();
      over.setBlock(x, y, 0, B.AIR);
      run(1);
      expect(count(over, id), `${x},${y}`).toBe(0);
      expect([...main.portals.list]).toEqual([]);
    }
    const { over, id, run } = lit();
    over.setBlock(-1, 63, 0, B.AIR);
    run(1);
    expect(count(over, id)).toBe(6);
  });
  it('goes out as a whole when a piece of the sheet is blown out, and water does not wash it away', () => {
    const a = lit();
    a.over.setBlock(0, 65, 0, B.AIR);
    a.run(1);
    expect(count(a.over, a.id)).toBe(0);
    const b = lit();
    b.over.setBlock(0, 64, 1, B.WATER);
    b.run(60);
    expect(count(b.over, b.id)).toBe(6);
  });
});

describe('travelling', () => {
  const portalAt = (s: ReturnType<typeof setup>, x: number, z: number, axis: Axis = 'x') => { frame(s.over, x, 64, z, axis); expect(s.main.portals.light(x, 64, z)).toBe(true); };
  /** Is a player in one piece: feet on something or in a portal, body in nothing solid. */
  const safe = (w: World, p: { x: number; y: number; z: number }) => {
    for (const dx of [-0.29, 0.29]) for (const dz of [-0.29, 0.29]) for (const dy of [0.01, 1.7]) {
      const id = w.getBlock(Math.floor(p.x + dx), Math.floor(p.y + dy), Math.floor(p.z + dz));
      if (B.IS_SOLID[id] || B.FLUID_KIND[id]) return false;
    }
    return B.IS_SOLID[w.getBlock(Math.floor(p.x), Math.floor(p.y - 0.01), Math.floor(p.z))] === 1;
  };
  it('takes 4 seconds in survival and none in creative, comes out an eighth as far, and stays there until one steps out', () => {
    for (const mode of ['survival', 'creative'] as const) {
      const s = setup({ mode, radius: 7 });
      portalAt(s, 80, 40);
      const { p } = s.join('p', 81, 64, 40.5);
      s.run(0);
      expect(s.dims.of('p')!.server.world.dimension.id).toBe(OVER);
      if (mode === 'survival') { s.run(79); expect(s.dims.of('p')!.server.world.dimension.id).toBe(OVER); }
      s.run(4);
      expect(s.dims.of('p')!.server.world.dimension.id, mode).toBe(HELL);
      expect(Math.hypot(p.x - 10, p.z - 5)).toBeLessThan(4);
      expect(safe(s.hell, p)).toBe(true);
      expect(count(s.hell, B.NETHER_PORTAL_X)).toBe(6);
      s.settle(p);
      s.run(300);
      expect(s.dims.of('p')!.server.world.dimension.id).toBe(HELL); // still in the portal: nothing happens
      expect(p.stats.health).toBe(20);
    }
  });
  it('leads back to where one came from, again and again, with one portal on each side', () => {
    const s = setup({ mode: 'creative', radius: 7 });
    portalAt(s, 80, 40, 'z');
    const { p } = s.join('p', 80.5, 64, 41.2);
    for (let i = 0; i < 6; i++) {
      s.run(30);
      expect(s.dims.of('p')!.server.world.dimension.id).toBe(i % 2 ? OVER : HELL);
      s.settle(p);
      expect(p.x).toBeCloseTo(i % 2 ? 80.5 : p.x, 5);
      const { x, z } = p;
      p.x += 3; s.run(15); Object.assign(p, { x, z }); // out of it and in again
    }
    expect([...s.main.portals.list].length).toBe(1);
    expect([...s.other.portals.list].length).toBe(1);
    expect(count(s.hell, B.NETHER_PORTAL_Z)).toBe(6);
  });
  it('several at once share one new portal', () => {
    const s = setup({ mode: 'creative', radius: 7 });
    portalAt(s, 80, 40);
    s.open[HELL] = false;
    const all = ['a', 'b', 'c'].map((id, i) => s.join(id, 80.6 + i * 0.3, 64, 40.5).p);
    s.run(40);
    for (const p of all) expect(s.dims.travelling(p.id)).toBe(true);
    s.open[HELL] = true;
    s.run(1);
    for (const p of all) expect(s.other.players.has(p.id)).toBe(true);
    expect(count(s.hell, B.NETHER_PORTAL_X)).toBe(6);
  });
  it('portals far from each other lead to portals of their own; near ones share', () => {
    const s = setup({ radius: 12 });
    portalAt(s, 170, 0); portalAt(s, -170, 0); portalAt(s, -170, 40);
    const exit = (x: number, z: number) => { const { p } = s.join(`${x},${z}`, x + 1, 64, z + 0.5); p.portal.time = 200; s.run(14); expect(s.dims.of(p.id)!.server.world.dimension.id).toBe(HELL); return p; };
    const a = exit(170, 0), b = exit(-170, 0), c = exit(-170, 40);
    expect([...s.other.portals.list].length).toBe(2);
    expect(a.x).toBeGreaterThan(10); expect(b.x).toBeLessThan(-10);
    expect(Math.hypot(b.x - c.x, b.z - c.z)).toBeLessThan(1);
  });
  it('makes room in solid rock, and a floor over lava', () => {
    for (const fill of [B.NETHERRACK, B.LAVA]) {
      const s = setup({ mode: 'creative' });
      for (const c of s.hell.allChunks()) for (let y = 1; y < 127; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) c.set(x, y, z, fill === B.LAVA && y > 60 ? B.AIR : fill);
      portalAt(s, 16, 16);
      const { p } = s.join('p', 17, 64, 16.5);
      s.run(14);
      expect(s.dims.of('p')!.server.world.dimension.id).toBe(HELL);
      expect(safe(s.hell, p), String(fill)).toBe(true);
      const [q] = [...s.other.portals.list];
      expect(framedOpening(s.hell, q.x, q.y, q.z, q.axis)).toMatchObject({ w: 2, h: 3, lit: 6 });
      for (const off of [-1, 1]) for (let i = 0; i < 2; i++) {
        expect(B.IS_SOLID[s.hell.getBlock(q.x + i, q.y - 1, q.z + off)]).toBe(1);
        for (const j of [0, 1]) expect(s.hell.getBlock(q.x + i, q.y + j, q.z + off)).toBe(B.AIR);
      }
    }
  });
  it('a portal broken on the other side is forgotten, and one is built anew', () => {
    const s = setup({ mode: 'creative' });
    portalAt(s, 0, 0);
    const { p } = s.join('p', 1, 64, 0.5);
    s.run(14);
    s.settle(p);
    const [q] = [...s.other.portals.list];
    for (const c of [...cellsOf(q)]) s.hell.setBlock(...c, B.AIR);
    s.run(1);
    expect([...s.other.portals.list]).toEqual([]);
    const second = s.join('q', 1, 64, 0.5).p;
    s.run(14);
    expect(s.dims.of(second.id)!.server.world.dimension.id).toBe(HELL);
    expect([...s.other.portals.list].length).toBe(1);
  });
});

describe('what else goes through', () => {
  it('mobs, items and experience, once, and not back for 15 seconds', () => {
    const s = setup();
    frame(s.over, 0, 64, 0); s.main.portals.light(0, 64, 0);
    const pig = s.main.mobs.spawn('pig', 1, 64, 0.5, 0); pig.noAi = true; pig.persistent = true; pig.customName = 'Hamlet';
    s.main.entities.spawnItem(0.5, 64, 0.5, { item: 'blockbound:diamond', count: 7 }, [0, 0, 0]);
    s.main.entities.dropXp(1.2, 64, 0.5, 3);
    for (const o of s.main.entities.orbs.values()) o.vx = o.vy = o.vz = 0;
    s.open[HELL] = false;
    s.run(5);
    expect(s.main.mobs.mobs.size).toBe(1); // still here while the other side loads
    s.open[HELL] = true;
    s.run(2);
    expect(s.main.mobs.mobs.size).toBe(0); expect(s.main.entities.items.size).toBe(0);
    const [there] = [...s.other.mobs.mobs.values()];
    expect(there.customName).toBe('Hamlet');
    expect([...s.other.entities.items.values()].map((e) => e.stack)).toEqual([{ item: 'blockbound:diamond', count: 7 }]);
    expect([...s.other.entities.orbs.values()].reduce((n, o) => n + o.value * o.count, 0)).toBe(3);
    s.run(290);
    expect(s.other.mobs.mobs.size).toBe(1);
    expect(s.main.mobs.mobs.size).toBe(0);
  });
  it('a horse takes its rider along, and they ride on over there', () => {
    const s = setup();
    frame(s.over, 0, 64, 0, 'x', 4, 5); s.main.portals.light(0, 64, 0);
    const { p, messages } = s.join('p', 2, 64, 3.5);
    const h = s.main.mobs.spawn('horse', 2, 64, 3.5, 0); h.owner = 'p'; h.steed!.temper = 100; h.steed!.saddle = { item: 'blockbound:saddle', count: 1 }; h.persistent = true;
    expect(s.main.getOn(p, h)).toBe(true);
    h.z = 0.5;
    s.run(3);
    expect(s.dims.of('p')!.server.world.dimension.id).toBe(HELL);
    expect(s.main.mobs.mobs.size).toBe(0);
    s.settle(p);
    s.run(2);
    const [there] = [...s.other.mobs.mobs.values()];
    expect(there.steed!.saddle?.item).toBe('blockbound:saddle');
    expect(p.riding).toBe(there.id);
    expect(messages.filter((m) => m.t === 'mount').at(-1)).toMatchObject({ id: there.id });
  });
});

describe('saving', () => {
  it('knows its portals again, takes no nonsense, and finds those the list missed', () => {
    const s = setup({ mode: 'creative' });
    frame(s.over, 0, 64, 0, 'z', 3, 4); s.main.portals.light(0, 64, 0);
    s.join('p', 0.5, 64, 1); s.run(14);
    const state = JSON.parse(JSON.stringify(s.dims.state()));
    expect(state[OVER].portals).toEqual([[0, 64, 0, 'z', 3, 4]]);
    expect(state[HELL].portals.length).toBe(1);
    const again = setup({ saved: state });
    expect([...again.main.portals.list]).toEqual([...s.main.portals.list]);
    const bad = setup({ saved: { [OVER]: { portals: [null, [1, 2], [0, 64, 0, 'y', 2, 3], [0, 64, 0, 'x', 99, 3], [0.5, 64, 0, 'x', 2, 3]] } } as never });
    expect([...bad.main.portals.list]).toEqual([]);
    // The chunks are there, but the list is not.
    const w = flatWorld(0, 64), c = w.getChunk(0, 0)!;
    frame(w, 4, 64, 4); for (const at of cellsOf({ x: 4, y: 64, z: 4, axis: 'x', w: 2, h: 3 })) w.setBlock(...at, B.NETHER_PORTAL_X);
    const late = setup();
    late.over.removeChunk(0, 0);
    late.over.addChunk(c);
    expect([...late.main.portals.list]).toEqual([{ x: 4, y: 64, z: 4, axis: 'x', w: 2, h: 3 }]);
  });
});
