import { SECTION_ZERO } from '../../src/world/constants';
import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import type { ClientMessage, ServerMessage } from '../../src/game/protocol';
import { createServerPlayer, GameServer, type ServerPlayer } from '../../src/server/GameServer';
import { Dimensions, otherServers, type Realm } from '../../src/server/Dimensions';
import { NETHER, OVERWORLD } from '../../src/world/dimensions';
import { NetherGenerator } from '../../src/world/gen/NetherGenerator';
import { from, holds } from '../../src/world/gen/nether/structures/draw';
import type { Placed } from '../../src/world/gen/nether/structures';
import { Chunk, settle } from '../../src/world/Chunk';
import { decodeChunk, encodeChunk } from '../../src/save/chunkCodec';
import { packEncoded, unpackEncoded } from '../../src/net/chunkPacket';
import { flatWorld } from './helpers';
import { S } from './fighters';

/** The Nether as a whole: its things found where they grow and live and used together, and nothing doubled or lost by coming, going and saving. */
const SEED = 777, gen = new NetherGenerator(SEED);
const chunkAt = (cx: number, cz: number) => { const g = gen.generate(cx, cz), c = new Chunk(cx, cz, g.sections, g.biomes, undefined, false); c.relight(); settle(c, g.fluidTicks, g.left); return c; };
const find = (test: (p: Placed) => boolean): Placed => { for (let r = 0; r < 8; r++) for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) { if (Math.max(Math.abs(x), Math.abs(z)) !== r) continue; const p = gen.structures.region(x, z); if (test(p)) return p; } throw new Error('none'); };

/** Both worlds, the overworld flat, the Nether real; chunks come when they are asked for. */
function worlds() {
  const main = new GameServer(flatWorld(3, 64), { seed: SEED, difficulty: 'normal' }), hell = otherServers(main, SEED)[0], held = new Set<string>();
  main.mobs.spawning = hell.mobs.spawning = false;
  const load = (x: number, z: number, r: number) => { for (let cz = (Math.floor(z) >> 4) - r; cz <= (Math.floor(z) >> 4) + r; cz++) for (let cx = (Math.floor(x) >> 4) - r; cx <= (Math.floor(x) >> 4) + r; cx++) if (!hell.world.hasChunk(cx, cz)) hell.world.addChunk(chunkAt(cx, cz)); };
  const realm = (server: GameServer): Realm => ({ server, chunks: { hold: (n, x, z, r) => { held.add(n); if (server === hell) load(x, z, r); }, letGo: (n) => { held.delete(n); }, around: () => true } });
  const dims = new Dimensions(realm(main), [realm(hell)]);
  const join = (id: string) => {
    const sent: ServerMessage[] = [], p = createServerPlayer({ id, x: 0.5, y: 64, z: 0.5, gameMode: 'survival', send: (m) => { sent.push(structuredClone(m)); } });
    p.onGround = true; p.portal.wait = 1e9;
    dims.join(p);
    return { p, sent, send: (m: ClientMessage) => dims.handle(id, structuredClone(m)) };
  };
  const run = (n: number) => { for (let i = 0; i < n; i++) dims.tick(); };
  const go = (p: ServerPlayer, to: string, x: number, y: number, z: number) => {
    dims.travel(p, { to, x, y, z, reach: 1, arrive: () => ({ x, y, z }) });
    for (let i = 0; i < 40 && dims.travelling(p.id); i++) dims.tick();
    dims.handle(p.id, { t: 'move', x: p.x, y: p.y, z: p.z, yaw: 0, pitch: 0, onGround: true, flying: false, tp: p.teleportId });
  };
  return { main, hell, dims, held, load, join, run, go };
}
const has = (p: ServerPlayer, item: string) => p.inventory.slots.reduce((n, s) => n + (s?.item === `blockbound:${item}` ? s.count : 0), 0);
const take = (p: ServerPlayer, item: string) => { const i = p.inventory.slots.findIndex((s) => s?.item === `blockbound:${item}`); expect(i, item).toBeGreaterThanOrEqual(0); expect(p.inventory.removeFromSlot(i, 1)).toBe(1); return S(item); };

describe('living off the Nether', () => {
  it('wart from a fortress, rods from its blazes and cream from its cubes make the potion that lets one walk in lava', () => {
    const w = worlds(), { hell } = w, fort = find((p) => p.parts.some((q) => q.kind === 'garden') && p.parts.some((q) => q.kind === 'throne'));
    const { p, send } = w.join('a'), tough = () => { p.stats.health = 20; p.stats.fire = 0; };
    // The garden: ripe wart is broken and picked up.
    const garden = fort.parts.find((q) => q.kind === 'garden')!, [gx, gy, gz] = from(garden.door, 0, 0, 6);
    w.go(p, NETHER.id, gx + 0.5, gy + 1, gz + 0.5);
    w.load(gx, gz, 1);
    const beds: [number, number, number][] = [];
    for (let x = garden.box.x0; x <= garden.box.x1; x++) for (let z = garden.box.z0; z <= garden.box.z1; z++) for (let y = garden.box.y0; y <= garden.box.y1; y++) if (B.NETHER_WART.includes(hell.world.getBlock(x, y, z))) beds.push([x, y, z]);
    expect(beds.length).toBe(20);
    for (const [x, y, z] of beds) expect(hell.world.getBlock(x, y - 1, z)).toBe(B.SOUL_SAND);
    const ripe = beds.filter((b) => hell.world.getBlock(...b) === B.NETHER_WART[3]);
    expect(ripe.length).toBeGreaterThan(0);
    for (const [x, y, z] of ripe) {
      hell.teleport(p, x + 0.5, y, z + 0.5); p.onGround = true;
      send({ t: 'move', x: p.x, y: p.y, z: p.z, yaw: 0, pitch: -1.5, onGround: true, flying: false, tp: p.teleportId });
      send({ t: 'startBreak', x, y, z, face: 2 } as ClientMessage); send({ t: 'breakBlock', x, y, z } as ClientMessage);
      tough(); w.run(30);
    }
    expect(has(p, 'nether_wart')).toBeGreaterThanOrEqual(ripe.length * 2);
    // The throne: what comes out of the spawner is fought, and leaves rods.
    const throne = fort.parts.find((q) => q.kind === 'throne')!, [tx, ty, tz] = from(throne.door, 0, 3, 3), [sx, sy, sz] = from(throne.door, 0, 3, 5);
    w.load(tx, tz, 1);
    p.inventory.slots[8] = S('diamond_sword'); p.inventory.selected = 8;
    const cage = hell.blockEntities.spawners.get(`${sx},${sy},${sz}`)!;
    expect(cage.mob).toBe('blaze');
    const fight = (type: string, tries: number, enough: () => boolean) => {
      for (let i = 0; i < tries && !enough(); i++) {
        for (const m of [...hell.mobs.mobs.values()].filter((m) => m.type === type && !m.dead).slice(0, 1)) {
          hell.teleport(p, m.x + 1, m.y, m.z); send({ t: 'move', x: p.x, y: p.y, z: p.z, yaw: 0, pitch: 0, onGround: true, flying: false, tp: p.teleportId });
          p.attackTicker = 100; send({ t: 'attack', id: m.id });
        }
        tough(); w.run(12);
        for (const e of hell.entities.items.values()) { e.x = p.x; e.y = p.y; e.z = p.z; }
      }
    };
    hell.teleport(p, tx + 0.5, ty, tz + 0.5);
    w.run(25);
    expect([...hell.mobs.mobs.values()].filter((m) => m.type === 'blaze').length).toBeGreaterThan(0);
    const wait = () => { if (![...hell.mobs.mobs.values()].some((m) => m.type === 'blaze' && !m.dead)) { hell.teleport(p, tx + 0.5, ty, tz + 0.5); cage.delay = 0; } return has(p, 'blaze_rod') >= 2; };
    fight('blaze', 600, wait);
    expect(has(p, 'blaze_rod')).toBeGreaterThanOrEqual(2);
    for (const m of [...hell.mobs.mobs.values()]) if (m.type === 'blaze') hell.mobs.remove(m);
    // Magma cubes, which live there as well: big ones, for the tiny leave no cream.
    fight('magma_cube', 400, () => { if (![...hell.mobs.mobs.values()].some((m) => m.type === 'magma_cube' && !m.dead)) { const m = hell.mobs.spawn('magma_cube', tx + 0.5, ty, tz + 0.5); m.persistent = true; hell.mobs.setSlimeSize(m, 4); } return has(p, 'magma_cream') > 0; });
    expect(has(p, 'magma_cream')).toBeGreaterThan(0);
    // One rod to make the stand of, one to powder for it, at home.
    take(p, 'blaze_rod'); take(p, 'blaze_rod');
    w.go(p, OVERWORLD.id, 0.5, 64, 0.5);
    expect(w.main.players.has('a')).toBe(true);
    w.main.world.setBlock(2, 64, 0, B.BREWING_STAND);
    const stand = w.main.blockEntities.standAt(2, 64, 0)!, water = S('water_potion');
    stand.items[0] = water; stand.items[3] = take(p, 'nether_wart'); stand.items[4] = S('blaze_powder');
    w.run(402);
    expect(stand.items[0]!.item).toBe('blockbound:awkward_potion');
    stand.items[3] = take(p, 'magma_cream');
    w.run(402);
    expect(stand.items[0]!.item).toBe('blockbound:fire_resistance_potion');
    // Drunk, and into the lava with it.
    p.inventory.slots[0] = stand.items[0]; stand.items[0] = null; p.inventory.selected = 0;
    send({ t: 'startUse', hand: 'main' } as ClientMessage);
    w.run(40);
    expect(p.inventory.slots[0]?.item).toBe('blockbound:glass_bottle');
    w.main.world.setBlock(0, 63, 0, B.LAVA); w.main.world.setBlock(0, 62, 0, B.LAVA);
    w.main.teleport(p, 0.5, 62.2, 0.5);
    send({ t: 'move', x: p.x, y: p.y, z: p.z, yaw: 0, pitch: 0, onGround: true, flying: false, tp: p.teleportId });
    p.stats.health = 20;
    w.run(60);
    expect(p.stats.health).toBe(20);
  }, 30_000);
});

describe('coming, going and saving', () => {
  it('sixty journeys there and back leave nothing behind: one player, no held chunks, nothing growing', () => {
    const w = worlds(), { p } = w.join('a'), other = w.join('b'), base = find((q) => q.kind === 'bastion').parts[0].door;
    p.inventory.slots[3] = S('diamond', 7); p.stats.xp.level = 5;
    const spots: [string, number, number, number][] = [[NETHER.id, base.x + 0.5, 100, base.z + 0.5], [OVERWORLD.id, 0.5, 64, 0.5]];
    const size = () => ({ mobs: [w.main, w.hell].map((s) => s.mobs.mobs.size), items: [w.main, w.hell].map((s) => s.entities.items.size), chests: w.hell.blockEntities.chests.size, spawners: w.hell.blockEntities.spawners.size, chunks: w.hell.world.chunkCount ?? [...w.hell.world.allChunks()].length });
    let first: ReturnType<typeof size> | null = null;
    for (let i = 0; i < 60; i++) for (const [to, x, y, z] of spots) {
      p.stats.health = 20;
      w.go(p, to, x, y, z);
      expect([...w.dims.players()].map((q) => q.id).sort()).toEqual(['a', 'b']);
      expect(p.dimension).toBe(to);
      if (to === NETHER.id && i === 0) first = size();
    }
    w.run(400);
    const last = size();
    expect(last.chunks).toBe(first!.chunks); expect(last.chests).toBe(first!.chests); expect(last.spawners).toBe(first!.spawners);
    expect(last.mobs[1]).toBeLessThanOrEqual(first!.mobs[1]);
    expect(has(p, 'diamond')).toBe(7);
    expect(w.held.size).toBe(0);
    expect(p.tracked.size).toBeLessThan(50);
    // The one who stayed never heard of anybody else's mobs over there.
    const there = new Set([...w.hell.mobs.mobs.keys()]);
    for (const m of other.sent) if (m.t === 'mobAdd') expect(there.has(m.mob.id) && !w.main.mobs.mobs.has(m.mob.id) && ['piglin', 'piglin_brute', 'hoglin', 'blaze'].includes(m.mob.mob)).toBe(false);
  }, 30_000);
  it('a bastion and a fortress unloaded, saved and loaded thirty times stay what they are', () => {
    const w = worlds(), { hell } = w, keys: [number, number][] = [];
    for (const p of [find((q) => q.kind === 'bastion'), find((q) => q.kind === 'fortress')]) {
      const d = p.parts[0].door;
      for (let z = -2; z <= 2; z++) for (let x = -2; x <= 2; x++) keys.push([(d.x >> 4) + x, (d.z >> 4) + z]);
    }
    for (const [x, z] of keys) if (!hell.world.hasChunk(x, z)) hell.world.addChunk(chunkAt(x, z));
    const census = () => {
      const out: Record<string, number> = {}, add = (k: string, n = 1) => { out[k] = (out[k] ?? 0) + n; };
      for (const m of hell.mobs.mobs.values()) if (m.persistent) add(`mob ${m.type}`);
      for (const c of hell.blockEntities.chests.values()) for (const s of c.items) if (s) add(s.item, s.count);
      for (const s of hell.blockEntities.spawners.values()) add(`spawner ${s.mob}`);
      return out;
    };
    const before = census(), blocks = keys.map(([x, z]) => [...hell.world.getChunk(x, z)!.sections.map((s) => s?.reduce((a, b) => (a * 31 + b) | 0, 7) ?? 0)].join());
    expect(Object.keys(before).length).toBeGreaterThan(8);
    for (let i = 0; i < 30; i++) for (const [x, z] of keys) {
      const c = hell.world.getChunk(x, z)!;
      hell.world.removeChunk(x, z);
      const again = decodeChunk(unpackEncoded(packEncoded(encodeChunk(c), true)), false);
      hell.world.addChunk(again);
    }
    expect(census()).toEqual(before);
    expect(keys.map(([x, z]) => [...hell.world.getChunk(x, z)!.sections.map((s) => s?.reduce((a, b) => (a * 31 + b) | 0, 7) ?? 0)].join())).toEqual(blocks);
  }, 30_000);
  it('is as sound a million blocks out as in the middle', () => {
    for (const [cx, cz] of [[62500, -62500], [-62500, 3], [187000, 187000]]) {
      const a = gen.generate(cx, cz), b = new NetherGenerator(SEED).generate(cx, cz);
      expect(a.sections.map((s) => s?.length ?? 0)).toEqual(b.sections.map((s) => s?.length ?? 0));
      expect(a.sections.every((s, i) => !s || s.every((v, k) => v === b.sections[i]![k]))).toBe(true);
      let solid = 0, open = 0;
      for (let y = 40; y < 100; y++) for (let i = 0; i < 256; i++) { if (a.sections[(y >> 4) + SECTION_ZERO]?.[(y & 15) << 8 | i]) solid++; else open++; }
      expect(solid + open).toBe(60 * 256);
      expect(a.sections[SECTION_ZERO]![0]).toBe(B.BEDROCK);
      const p = gen.structures.region(Math.floor(cx / 27), Math.floor(cz / 27));
      expect(p.parts.every((q) => holds(p.box, q.box.x0, q.box.y0, q.box.z0))).toBe(true);
    }
  });
});
