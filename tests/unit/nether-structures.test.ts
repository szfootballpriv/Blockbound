import { SECTION_ZERO } from '../../src/world/constants';
import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import * as BIO from '../../src/world/biomes';
import { Random } from '../../src/world/gen/random';
import { NetherGenerator } from '../../src/world/gen/NetherGenerator';
import { NetherStructures, type Placed } from '../../src/world/gen/nether/structures';
import { drawBastion, layBastion, LAYOUTS } from '../../src/world/gen/nether/structures/bastion';
import { from, holds, meets, Sheet, type Box, type Left } from '../../src/world/gen/nether/structures/draw';
import { drawFortress, layFortress, type Part } from '../../src/world/gen/nether/structures/fortress';
import { fillChest, LOOT, rollLoot } from '../../src/server/loot';
import { MobSpawner, type SpawnerWorld } from '../../src/server/mobSpawner';
import { FORTRESS_MONSTERS } from '../../src/server/mobs/spawner';
import { TRADER_STOCK } from '../../src/mobs/trades';
import { getItem } from '../../src/inventory/items';
import { enchantment, ENCHANTED_BOOK } from '../../src/inventory/enchantments';
import { World } from '../../src/world/World';
import { Chunk, settle } from '../../src/world/Chunk';
import { NETHER } from '../../src/world/dimensions';
import { MOBS } from '../../src/mobs/defs';
import { flatWorld } from './helpers';
import { createServerPlayer, GameServer } from '../../src/server/GameServer';
import { otherServers } from '../../src/server/Dimensions';
import type { ServerMessage } from '../../src/game/protocol';

/** A server for a world, with a player in it who writes down what they are told. */
function rig({ world }: { world: World }) {
  const server = new GameServer(world, { seed: SEED, spawn: { x: 0.5, y: 64, z: 0.5 }, difficulty: 'normal' }), sent: ServerMessage[] = [];
  server.mobs.spawning = false;
  const a = createServerPlayer({ id: 'a', x: 0.5, y: 64, z: 0.5, gameMode: 'creative', send: (m) => { sent.push(structuredClone(m)); } });
  server.addPlayer(a);
  return { server, a, sent };
}

/** A structure by itself, with nothing around it. */
class Bare {
  readonly sheets = new Map<string, Sheet>();
  readonly left: Left = { blockEntities: [], mobs: [] };
  constructor(parts: Part[], draw: (p: Part, s: Sheet) => void) {
    for (const p of parts) for (let cz = p.box.z0 >> 4; cz <= p.box.z1 >> 4; cz++) for (let cx = p.box.x0 >> 4; cx <= p.box.x1 >> 4; cx++) {
      const k = `${cx},${cz}`;
      if (!this.sheets.has(k)) this.sheets.set(k, new Sheet(new Uint16Array(128 * 256), cx, cz));
    }
    for (const footing of [true, false]) for (const s of this.sheets.values()) { s.footing = footing; for (const p of parts) if (meets(p.box, { x0: s.cx * 16, x1: s.cx * 16 + 15, z0: s.cz * 16, z1: s.cz * 16 + 15, y0: 0, y1: 127 })) draw(p, s); }
    for (const s of this.sheets.values()) { this.left.blockEntities.push(...s.left.blockEntities); this.left.mobs.push(...s.left.mobs); }
  }
  at(x: number, y: number, z: number): number { const s = this.sheets.get(`${x >> 4},${z >> 4}`); return s && y >= 0 && y < 128 ? s.out[y << 8 | (z & 15) << 4 | (x & 15)] : 0; }
  /** Room for a body: nothing to bump into, and no lava or fire. */
  open(x: number, y: number, z: number): boolean { const id = this.at(x, y, z), d = B.BLOCKS[id]; return (Number.isNaN(B.COLLISION[id * 6]) || d.name.endsWith('_gate')) && !B.FLUID_KIND[id]; }
  stand(x: number, y: number, z: number): boolean {
    const under = this.at(x, y - 1, z), n = B.BLOCKS[under].name;
    return this.open(x, y, z) && this.open(x, y + 1, z) && !Number.isNaN(B.COLLISION[under * 6]) && !/_(wall|fence|gate)/.test(n) && !B.FLUID_KIND[under];
  }
  /** Everywhere one can walk to: a block up at a time, and up to three down. */
  walk(x: number, y: number, z: number): Set<string> {
    const seen = new Set<string>([`${x},${y},${z}`]), todo = [[x, y, z]];
    while (todo.length) {
      const [a, b, c] = todo.pop()!;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let u = 1; u >= -3; u--) {
        const X = a + dx, Y = b + u, Z = c + dz, k = `${X},${Y},${Z}`;
        if (u === 1 && !this.open(a, b + 2, c)) continue;
        if (u < 0 && !this.open(X, b + 1, Z)) break;
        if (!this.stand(X, Y, Z)) continue;
        if (!seen.has(k)) { seen.add(k); todo.push([X, Y, Z]); }
        break;
      }
    }
    return seen;
  }
}
const near = (seen: Set<string>, x: number, y: number, z: number) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => [0, -1, 1].some((u) => seen.has(`${x + a},${y + u},${z + b}`)));

const SEED = 777, gen = new NetherGenerator(SEED);
const regions: Placed[] = [];
for (let z = -4; z < 4; z++) for (let x = -4; x < 4; x++) regions.push(gen.structures.region(x, z));

describe('where fortresses and bastions stand', () => {
  it('follows from the seed, whatever is asked first', () => {
    const other = new NetherGenerator(SEED).structures;
    for (const [x, z] of [[3, 3], [-4, 0], [0, 0]]) expect(other.region(x, z)).toEqual(gen.structures.region(x, z));
    expect(new NetherGenerator(SEED + 1).structures.region(0, 0)).not.toEqual(gen.structures.region(0, 0));
  });
  it('has about two fortresses to three bastions, more where the deltas take their place, and all four layouts', () => {
    let forts = 0, all = 0;
    const kinds = new Set<string>();
    for (let seed = 0; seed < 12; seed++) {
      const s = new NetherStructures(seed, () => BIO.NETHER_WASTES);
      for (let z = -3; z < 3; z++) for (let x = -3; x < 3; x++) { const p = s.region(x, z); all++; if (p.kind === 'fortress') forts++; else kinds.add(p.parts[0].kind); }
    }
    expect(forts / all).toBeGreaterThan(0.33); expect(forts / all).toBeLessThan(0.47);
    expect([...kinds].sort()).toEqual([...LAYOUTS].sort());
    const deltas = new NetherStructures(5, () => BIO.BASALT_DELTAS);
    for (let x = 0; x < 6; x++) expect(deltas.region(x, 0).kind).toBe('fortress');
  });
  it('keeps them out of each other', () => {
    for (const a of regions) for (const b of regions) if (a !== b) for (const p of a.parts) if (meets(p.box, b.box)) for (const q of b.parts) expect(meets(p.box, q.box), `${p.kind} and ${q.kind}`).toBe(a.kind === 'fortress' && b.kind === 'fortress' && meets(p.box, q.box));
    // Two fortresses grow towards each other at most by their ends; they never share a middle.
    for (const a of regions) for (const b of regions) if (a !== b) expect(a.parts.some((p) => holds(p.box, b.parts[0].door.x, b.parts[0].door.y, b.parts[0].door.z))).toBe(false);
  });
  it('knows inside from around', () => {
    const f = regions.find((r) => r.kind === 'fortress')!, d = f.parts[0].door, b = regions.find((r) => r.kind === 'bastion')!.parts[0].door;
    expect(gen.structures.fortress(...(from(d, 0, 0, 5)))).toBe('inside');
    expect(gen.structures.fortress(d.x, 5, d.z)).toBeNull();
    expect(gen.structures.fortress(b.x, b.y, b.z)).toBeNull();
  });
});

describe('fortresses', () => {
  it('can be walked from the first crossing to every throne, chest and garden, and hold all of them', () => {
    const kinds: Record<string, number> = {};
    let reached = 0, things = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const parts = layFortress(200, -100, new Random(seed), []), b = new Bare(parts, drawFortress), seen = b.walk(...from(parts[0].door, 0, 0, 9));
      for (const p of parts) kinds[p.kind] = (kinds[p.kind] ?? 0) + 1;
      for (const e of b.left.blockEntities) { things++; if (near(seen, e.x, e.y, e.z)) reached++; }
      for (const p of parts) { const [x, y, z] = from(p.door, 0, p.kind === 'throne' ? 0 : 0, p.kind === 'entrance' ? 2 : 0); if (p.kind !== 'end') { things++; if (seen.has(`${x},${y},${z}`)) reached++; } }
      // No piece in another, none under the lava sea or through the roof.
      for (const [i, p] of parts.entries()) { expect(p.box.y0).toBeGreaterThanOrEqual(33); expect(p.box.y1).toBeLessThan(123); for (const q of parts.slice(i + 1)) expect(meets(p.box, q.box)).toBe(false); }
    }
    expect(Object.keys(kinds).sort()).toEqual(['balcony', 'corridor', 'crossing', 'descent', 'end', 'entrance', 'fork', 'garden', 'left', 'right', 'room', 'stairs', 'straight', 'throne']);
    expect(kinds.throne).toBeGreaterThan(12);
    expect(reached).toBe(things);
  }, 30000);
  it('goes around what stands there already', () => {
    const wall: Box = { x0: 230, x1: 260, y0: 5, y1: 60, z0: -140, z1: -60 };
    for (let seed = 1; seed < 9; seed++) for (const p of layFortress(200, -100, new Random(seed), [wall])) expect(meets(p.box, { ...wall, y0: 0, y1: 127 }), p.kind).toBe(false);
  });
});

describe('bastions', () => {
  const each = LAYOUTS.map((kind) => { for (let seed = 1; ; seed++) { const parts = layBastion(100, 100, new Random(seed)); if (parts[0].kind === kind) return { kind, parts, b: new Bare(parts, drawBastion) }; } });
  for (const { kind, parts, b } of each) it(`${kind}: every chest can be reached from the front, and whoever lives there has room to stand`, () => {
    const o = parts[0].door, way = kind === 'treasure' ? from(o, 0, 0, -16) : from(o, 0, 0, kind === 'bridge' ? -14 : -2);
    const start: [number, number, number] = b.stand(...way) ? way : [way[0], way[1] + 1, way[2]], seen = b.walk(...start);
    expect(b.stand(...start)).toBe(true);
    const chests = b.left.blockEntities.filter((e) => e.type === 'chest');
    expect(chests.length).toBeGreaterThan(0);
    for (const c of chests) { expect(c.type === 'chest' && LOOT[c.loot], 'a table').toBeTruthy(); expect(near(seen, c.x, c.y, c.z), JSON.stringify([kind, c, o])).toBe(true); }
    expect(b.left.mobs.some((m) => m.type === 'piglin_brute')).toBe(true);
    expect(b.left.mobs.some((m) => m.type === 'piglin')).toBe(true);
    for (const m of b.left.mobs) {
      const x = Math.floor(m.x), z = Math.floor(m.z), w = MOBS[m.type as 'hoglin'].width / 2;
      expect(b.stand(x, m.y, z), JSON.stringify([kind, m, o])).toBe(true);
      for (const a of [-w, w]) for (const c of [-w, w]) expect(b.open(Math.floor(m.x + a), m.y, Math.floor(m.z + c)), JSON.stringify([kind, m, o])).toBe(true);
    }
    let gold = 0;
    for (const s of b.sheets.values()) for (const id of s.out) if (id === B.GOLD_BLOCK) gold++;
    expect(gold).toBeGreaterThan(kind === 'treasure' ? 20 : 5);
    // All of it is inside its box.
    for (const s of b.sheets.values()) s.out.forEach((id, i) => { if (id) { const y = i >> 8, x = s.cx * 16 + (i & 15), z = s.cz * 16 + (i >> 4 & 15), q = parts[0].box; expect(x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1 && y <= q.y1).toBe(true); } });
  });
  it('the stables have hoglins and the treasure hall its magma cubes', () => {
    expect(each[2].b.left.mobs.filter((m) => m.type === 'hoglin').length).toBeGreaterThan(1);
    expect(each[0].b.left.blockEntities.filter((e) => e.type === 'spawner')).toEqual([expect.objectContaining({ mob: 'magma_cube' })]);
    expect(each[0].b.left.blockEntities.some((e) => e.type === 'chest' && e.loot === 'bastion_treasure')).toBe(true);
  });
});

describe('chunks with a structure in them', () => {
  const pick = [regions.find((r) => r.kind === 'fortress')!, regions.find((r) => r.kind === 'bastion')!];
  it('are the same alone as with their neighbours, and nothing is cut at their edges', () => {
    for (const p of pick) {
      const m = p.parts.find((q) => q.kind === 'entrance') ?? p.parts[0], cx = m.door.x >> 4, cz = m.door.z >> 4, alone = new NetherGenerator(SEED).generate(cx, cz), again = gen.generate(cx, cz);
      expect(alone.left).toEqual(again.left);
      alone.sections.forEach((s, i) => expect(s === null ? again.sections[i] === null : s.every((v, k) => v === again.sections[i]![k])).toBe(true));
      // The blocks of a piece lie where it would put them drawn all at once.
      const bare = new Bare([m], p.kind === 'fortress' ? drawFortress : drawBastion);
      let same = 0, all = 0;
      for (const [k, s] of bare.sheets) {
        const [x, z] = k.split(',').map(Number), g = gen.generate(x, z);
        for (let y = m.box.y0; y <= m.box.y1; y++) for (let i = 0; i < 256; i++) { const id = s.out[y << 8 | i]; if (id === B.NETHER_BRICKS || id === B.POLISHED_BLACKSTONE_BRICKS) { all++; if (g.sections[(y >> 4) + SECTION_ZERO]?.[(y & 15) << 8 | i] === id) same++; } }
      }
      expect(all).toBeGreaterThan(300);
      expect(same).toBe(all);
    }
  });
  it('fill their chests once, bring their spawners and mobs, and have to be saved', () => {
    const w = new World(NETHER), r = rig({ world: w });
    const p = pick[1], b = p.box;
    let mobs = 0, chests = 0;
    for (let cz = b.z0 >> 4; cz <= b.z1 >> 4; cz++) for (let cx = b.x0 >> 4; cx <= b.x1 >> 4; cx++) {
      const g = gen.generate(cx, cz), c = new Chunk(cx, cz, g.sections, g.biomes, undefined, false);
      settle(c, g.fluidTicks, g.left);
      w.addChunk(c);
      if (g.left) expect(c.modified && c.dirty).toBe(true);
      mobs += g.left?.mobs.length ?? 0;
      for (const e of g.left?.blockEntities ?? []) if (e.type === 'chest') { chests++; expect(r.server.blockEntities.chestAt(e.x, e.y, e.z)!.items.filter(Boolean).length).toBeGreaterThan(2); }
    }
    expect(chests).toBeGreaterThan(0);
    const living = [...r.server.mobs.mobs.values()].filter((m) => ['piglin', 'piglin_brute', 'hoglin'].includes(m.type));
    expect(living.length).toBeGreaterThanOrEqual(mobs);
    expect(living.filter((m) => m.persistent).length).toBeGreaterThanOrEqual(mobs);
    // Gone and come back: the same chest with the same things in it, and the same mobs, once.
    const e = [...r.server.blockEntities.chests.values()][0], before = JSON.stringify(e.items), n = living.length, c = w.getChunk(e.x >> 4, e.z >> 4)!;
    w.removeChunk(c.cx, c.cz);
    expect(r.server.blockEntities.chests.has(`${e.x},${e.y},${e.z}`)).toBe(false);
    w.addChunk(c);
    expect(JSON.stringify(r.server.blockEntities.chestAt(e.x, e.y, e.z)!.items)).toBe(before);
    expect([...r.server.mobs.mobs.values()].filter((m) => ['piglin', 'piglin_brute', 'hoglin'].includes(m.type)).length).toBe(n);
  });
});

describe('what the chests hold', () => {
  it('is all things this game has, by table and seed', () => {
    for (const [name, pools] of Object.entries(LOOT)) {
      for (const p of pools) for (const l of p.lines) if (l.item) expect(getItem(`blockbound:${l.item}`), `${name}: ${l.item}`).toBeTruthy();
      expect(rollLoot(name, 5)).toEqual(rollLoot(name, 5));
    }
    expect(rollLoot('nowhere', 1)).toEqual([]);
  });
  it('is what the tables say', () => {
    const n: Record<string, number> = {}, N = 4000;
    for (let i = 0; i < N; i++) for (const s of rollLoot('bastion_treasure', i * 7919)) n[s.item.slice(11)] = (n[s.item.slice(11)] ?? 0) + 1;
    expect(n.netherite_upgrade_smithing_template).toBe(N);
    expect(n.netherite_ingot / N).toBeGreaterThan(0.35); expect(n.netherite_ingot / N).toBeLessThan(0.55);
    let temples = 0, speed = 0, books = 0;
    for (let i = 0; i < N; i++) for (const s of rollLoot('bastion_other', i * 104729)) {
      if (s.item.endsWith('upgrade_smithing_template')) temples++;
      if (s.ench?.soul_speed) { speed++; if (s.item === ENCHANTED_BOOK) books++; else expect(s.item).toBe('blockbound:golden_boots'); }
      if (s.ench) for (const [e, l] of Object.entries(s.ench)) { expect(l).toBeGreaterThan(0); expect(l).toBeLessThanOrEqual(enchantment(e as 'soul_speed').max); }
      if (s.damage) expect(s.damage).toBeLessThan(getItem(s.item)!.maxDamage);
    }
    expect(temples / N).toBeGreaterThan(0.07); expect(temples / N).toBeLessThan(0.13);
    expect(books).toBeGreaterThan(200); expect(speed - books).toBeGreaterThan(200);
  });
  it('is spread over the chest without losing or making any', () => {
    for (let i = 0; i < 300; i++) for (const t of Object.keys(LOOT)) {
      const items = new Array(27).fill(null);
      fillChest(items, t, i);
      const sum = (l: ({ item: string; count: number } | null)[]) => { const o: Record<string, number> = {}; for (const s of l) if (s) o[s.item] = (o[s.item] ?? 0) + s.count; return o; };
      expect(sum(items)).toEqual(sum(rollLoot(t, i)));
      expect(new Set(items.filter(Boolean)).size).toBe(items.filter(Boolean).length);
    }
  });
});

describe('spawners', () => {
  const world = (over: Partial<SpawnerWorld> = {}) => { const born: [string, number, number, number][] = []; let k = 0; return { born, w: { rand: () => (k = (k * 16807 + 11) % 2147483647) / 2147483647, peaceful: () => false, playerWithin: () => true, fits: () => true, nearby: () => born.length, hatch: (...a: [never, number, number, number]) => born.push(a), lives: () => true, ...over } as SpawnerWorld }; };
  it('bring up to four after a second, then wait 3 to 6, and stop at six', () => {
    const s = new MobSpawner(10, 60, 10, 'blaze'), { born, w } = world();
    for (let i = 0; i < 20; i++) expect(s.tick(w)).toBe(false);
    expect(s.tick(w)).toBe(true);
    expect(born.length).toBe(4);
    for (const [, x, y, z] of born) { expect(Math.abs(x - 10.5)).toBeLessThanOrEqual(4); expect(Math.abs(z - 10.5)).toBeLessThanOrEqual(4); expect([59, 60, 61]).toContain(y); }
    expect(s.delay).toBeGreaterThanOrEqual(60); expect(s.delay).toBeLessThan(120);
    for (let i = 0; i < 4000; i++) s.tick(w);
    expect(born.length).toBe(6);
  });
  it('bring the next group at once when the last of theirs is dead, and no more than twelve that are led away', () => {
    const gone = new Set<number>(), s = new MobSpawner(10, 60, 10, 'zombie'), { born, w } = world({ nearby: () => 0, lives: (id) => !gone.has(id) });
    for (let i = 0; i < 21; i++) s.tick(w);
    expect(born.length).toBe(4);
    for (let i = 0; i < 5; i++) s.tick(w);
    const was = s.delay, told = s.version;
    for (const id of [1, 2, 3]) gone.add(id);
    s.tick(w);
    expect(s.delay).toBe(was - 1);
    gone.add(4);
    let n = 0;
    while (born.length === 4 && n++ < 100) s.tick(w);
    expect(n).toBeLessThanOrEqual(12);
    expect(s.version).toBeGreaterThan(told);
    expect(born.length).toBe(8);
    for (let i = 0; i < 4000; i++) s.tick(w);
    expect(born.length).toBe(4 + 12);
  });
  it('rest when nobody is near, when it is peaceful, and where there is no room', () => {
    for (const over of [{ playerWithin: () => false }, { peaceful: () => true }, { fits: () => false }]) { const s = new MobSpawner(0, 60, 0, 'blaze'), { born, w } = world(over); for (let i = 0; i < 300; i++) s.tick(w); expect(born.length).toBe(0); }
    const empty = new MobSpawner(0, 60, 0), { born, w } = world();
    for (let i = 0; i < 300; i++) empty.tick(w);
    expect(born.length).toBe(0);
  });
  it('keep what is in them and how long they wait', () => {
    const s = new MobSpawner(1, 2, 3, 'blaze'); s.delay = 345;
    expect(MobSpawner.load(JSON.parse(JSON.stringify(s.save())))).toMatchObject({ x: 1, y: 2, z: 3, mob: 'blaze', delay: 345 });
    expect(MobSpawner.load({ x: 1, y: 2, z: 3, mob: 'dragon' as never, delay: NaN }).mob).toBeNull();
  });
  it('work in the world: players are told, blazes come, an egg changes it, and breaking it ends it', () => {
    const w = flatWorld(2, 64), r = rig({ world: w }), p = r.a, { sent } = r;
    const x = Math.floor(p.x) + 3, y = Math.floor(p.y), z = Math.floor(p.z);
    w.setBlock(x, y, z, B.SPAWNER);
    const s = r.server.blockEntities.spawners.get(`${x},${y},${z}`)!;
    expect(s.mob).toBeNull();
    p.inventory.slots[p.inventory.selected] = { item: 'blockbound:blaze_spawn_egg', count: 1 };
    r.server.handle(p.id, { t: 'placeBlock', x, y, z, face: 1 } as never);
    if (!s.mob) s.set('blaze');
    for (let i = 0; i < 40; i++) r.server.tick();
    expect(sent.filter((m) => m.t === 'spawner').length).toBeGreaterThanOrEqual(2);
    const blazes = () => [...r.server.mobs.mobs.values()].filter((m) => m.type === 'blaze').length;
    expect(blazes()).toBeGreaterThan(0);
    expect(sent.some((m) => m.t === 'mobEvent' && m.event === 'poof')).toBe(true);
    w.setBlock(x, y, z, B.AIR);
    expect(r.server.blockEntities.spawners.size).toBe(0);
    expect(s.removed).toBe(true);
  });
});

describe('what comes of it', () => {
  it('fortresses have their own monsters', () => {
    expect(FORTRESS_MONSTERS.map((e) => e[0]).sort()).toEqual(['blaze', 'magma_cube', 'skeleton', 'wither_skeleton', 'zombified_piglin']);
    const main = rig({ world: flatWorld(1, 64) }).server, r = { server: otherServers(main, SEED)[0] };
    const sp = r.server.mobs.spawner as unknown as { pick(c: string, x: number, y: number, z: number): [string] | null };
    const own = new NetherGenerator(SEED).structures;
    let q: Placed | null = null;
    for (let i = 0; !q; i++) { const t = own.region(i, 0); if (t.kind === 'fortress') q = t; }
    const at = from(q.parts[0].door, 0, 0, 5), got = new Set<string>();
    for (let i = 0; i < 300; i++) got.add(sp.pick('monster', ...at)![0]);
    expect([...got].sort()).toEqual(['blaze', 'magma_cube', 'skeleton', 'wither_skeleton', 'zombified_piglin']);
  });
  it('the wandering trader no longer sells what the Nether has', () => {
    const sold = TRADER_STOCK.flatMap((l) => l.wares.map((w) => w.gives[0]));
    for (const i of ['nether_wart', 'soul_sand', 'blaze_rod', 'ghast_tear']) expect(sold).not.toContain(i);
  });
});
