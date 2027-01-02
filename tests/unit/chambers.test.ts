import { beforeAll, describe, expect, it } from 'vitest';
import { OverworldGenerator, CURRENT_GENERATOR } from '../../src/world/gen/TerrainGenerator';
import { exploredBy, type Placed } from '../../src/world/gen/structures/index';
import { Page } from '../../src/world/gen/structures/page';
import type { ChunkGenerator } from '../../src/world/gen/ChunkGenerator';
import * as B from '../../src/world/blocks';
import { STRUCTURE_LOOT } from '../../src/server/structureLoot';

const SEEDS = (process.env.SEEDS ?? '7919,15838,23757').split(',').map(Number);
interface Thing { x: number; y: number; z: number; what: string }
interface Built { p: Placed; things: Thing[]; reached: Set<string>; block(x: number, y: number, z: number): number }

/** Draws the chambers of a world, and walks through them from where they begin. */
function build(seed: number, pick = 0): Built {
  const g = new OverworldGenerator(seed, CURRENT_GENERATOR), f = g.structures!.fields('trial_chambers')!, found: Placed[] = [];
  for (let rz = -2; rz < 2; rz++) for (let rx = -2; rx < 2; rx++) { const p = f.find(rx, rz); if (p) found.push(p); }
  const p = found[pick], chunks = new Map<string, ReturnType<ChunkGenerator['generate']>>(), things: Thing[] = [];
  for (let z = p.box.z0 >> 4; z <= p.box.z1 >> 4; z++) for (let x = p.box.x0 >> 4; x <= p.box.x1 >> 4; x++) chunks.set(`${x},${z}`, g.generate(x, z));
  const block = (x: number, y: number, z: number) => chunks.get(`${x >> 4},${z >> 4}`)?.sections[(y + 64) >> 4]?.[((y + 64) & 15) << 8 | (z & 15) << 4 | x & 15] ?? 0;
  const mine = (x: number, y: number, z: number) => p.parts.some(({ box: b }) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 && z >= b.z0 && z <= b.z1);
  for (const c of chunks.values()) for (const e of c.left?.blockEntities ?? []) {
    if (!mine(e.x, e.y, e.z)) continue;
    const name = B.BLOCKS[block(e.x, e.y, e.z)].name.slice(11), st = B.ST_STATE[block(e.x, e.y, e.z)];
    things.push({ x: e.x, y: e.y, z: e.z, what: e.type === 'data' ? e.data.kind === 'vault' ? (st as { ominous: boolean }).ominous ? 'ominous' : 'vault' : e.data.kind === 'trial' ? `trial ${e.data.mob}` : e.data.kind : e.type === 'chest' ? `${name.replace(/_(floor|wall|north|south|east|west|up|down).*/, '')}:${e.loot}` : e.type });
  }
  // On foot: one step up, any way down that does not hurt, ladders, water.
  const open = (x: number, y: number, z: number) => { const id = block(x, y, z); return !B.IS_SOLID[id] || /door|ladder/.test(B.BLOCKS[id].name); };
  const firm = (x: number, y: number, z: number) => { const id = block(x, y, z); return B.IS_SOLID[id] && !/_wall|door|ladder/.test(B.BLOCKS[id].name); };
  const hangs = (x: number, y: number, z: number) => /ladder|water/.test(B.BLOCKS[block(x, y, z)].name);
  const reached = new Set<string>(), line: [number, number, number][] = [];
  const go = (x: number, y: number, z: number) => { const k = `${x},${y},${z}`; if (!reached.has(k) && open(x, y, z) && open(x, y + 1, z) && mine(x, y, z)) { reached.add(k); line.push([x, y, z]); } };
  const from = p.parts[0].box, mx = (from.x0 + from.x1) >> 1, mz = (from.z0 + from.z1) >> 1;
  for (let dx = -3; dx <= 3 && !line.length; dx++) for (let dz = -3; dz <= 3 && !line.length; dz++) if (firm(mx + dx, p.heart[1] - 2, mz + dz)) go(mx + dx, p.heart[1] - 1, mz + dz);
  for (let i = 0; i < line.length; i++) {
    const [x, y, z] = line[i], stands = firm(x, y - 1, z) || hangs(x, y, z) || hangs(x, y - 1, z);
    if (!stands) { go(x, y - 1, z); continue; }
    if (hangs(x, y, z)) go(x, y + 1, z);
    if (hangs(x, y - 1, z)) go(x, y - 1, z);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (open(x + dx, y, z + dz)) { let d = 0; while (d < 5 && !firm(x + dx, y - 1 - d, z + dz) && !hangs(x + dx, y - d, z + dz)) d++; if (d < 5) go(x + dx, y, z + dz); } else if (open(x, y + 2, z) && firm(x + dx, y, z + dz)) go(x + dx, y + 1, z + dz);
    }
  }
  return { p, things, reached, block };
}

describe('the great trial chambers', () => {
  let all: Built[];
  beforeAll(() => { Page.lost = 0; all = SEEDS.map((s, i) => build(s, i % 4)); }, 60000);

  it('are as large as in Java, with as many spawners and vaults', () => {
    expect(Page.lost).toBe(0);
    for (const { p, things } of all) {
      const n = (w: RegExp) => things.filter((t) => w.test(t.what)).length, at = p.heart.join();
      expect(Math.max(p.box.x1 - p.box.x0, p.box.z1 - p.box.z0), at).toBeGreaterThan(100);
      expect(p.box.y0).toBeGreaterThan(-61);
      expect(n(/^trial /), at).toBeGreaterThanOrEqual(12);
      expect(n(/^trial breeze/), at).toBeGreaterThanOrEqual(1);
      expect(n(/^vault/), at).toBeGreaterThanOrEqual(13);
      expect(n(/^ominous/), at).toBeGreaterThanOrEqual(4);
      expect(n(/^pot/), at).toBeGreaterThan(30);
      expect(n(/^chest/), at).toBeGreaterThanOrEqual(4);
      expect(n(/^barrel/), at).toBeGreaterThanOrEqual(8);
      // One kind of each sort in the whole of it.
      expect(new Set(things.filter((t) => t.what.startsWith('trial ')).map((t) => t.what)).size, at).toBeLessThanOrEqual(4);
      for (const t of things) { const loot = /:(.*)/.exec(t.what); if (loot) expect(STRUCTURE_LOOT[loot[1]], loot[1]).toBeDefined(); }
    }
  });

  it('are the same whichever chunk is made first', () => {
    const { p, block } = all[0], other = new OverworldGenerator(SEEDS[0], CURRENT_GENERATOR), places: [number, number][] = [];
    for (let z = p.box.z1 >> 4; z >= p.box.z0 >> 4; z -= 2) for (let x = p.box.x1 >> 4; x >= p.box.x0 >> 4; x -= 3) places.push([x, z]);
    for (const [cx, cz] of places) {
      const c = other.generate(cx, cz);
      let differs = 0;
      for (let y = p.box.y0; y <= p.box.y1; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) if ((c.sections[(y + 64) >> 4]?.[((y + 64) & 15) << 8 | z << 4 | x] ?? 0) !== block(cx * 16 + x, y, cz * 16 + z)) differs++;
      expect(differs, `${cx},${cz}`).toBe(0);
    }
  });

  it('every vault, spawner, chest and pot can be walked to', () => {
    const lost: string[] = [];
    for (const { p, things, reached } of all) {
      const far = things.filter((t) => t.what !== 'pot' && !t.what.startsWith('dispenser')).filter((t) => {
        for (let dy = -2; dy <= 1; dy++) for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) if (reached.has(`${t.x + dx},${t.y + dy},${t.z + dz}`)) return false;
        return true;
      });
      const room = (t: Thing) => p.parts.find(({ box: b }) => t.x >= b.x0 && t.x <= b.x1 && t.y >= b.y0 && t.y <= b.y1 && t.z >= b.z0 && t.z <= b.z1)!;
      lost.push(...far.map((t) => `${room(t).name}: ${t.what} at ${t.x},${t.y},${t.z} (${t.y - room(t).box.y0} up)`));
      for (const q of p.parts) { let n = 0; for (let y = q.box.y0; y <= q.box.y1 && !n; y++) for (let x = q.box.x0; x <= q.box.x1; x++) for (let z = q.box.z0; z <= q.box.z1; z++) if (reached.has(`${x},${y},${z}`)) n++; if (!n) lost.push(`${q.name} cannot be entered`); }
    }
    expect(lost).toEqual([]);
  });
});

describe('worlds from before', () => {
  it('keep the chambers somebody has been in as they were, and get great ones elsewhere', () => {
    const was = new OverworldGenerator(7919, 6), plain = was.structures!.fields('trial_chambers')!, old = plain.find(0, 0)!, other = plain.find(1, 1)!;
    expect(old).not.toBeNull();
    const meta = { dimension: 'blockbound:overworld', seed: 7919, generator: 6 }, explored = exploredBy(meta, [[old.heart[0] >> 4, old.heart[2] >> 4]])!;
    expect(explored).toMatch(/^t:-?\d+,-?\d+$/);
    const now = new OverworldGenerator(7919, 6, explored).structures!.fields('trial_chambers')!;
    expect(now.find(0, 0)!.parts.map((q) => q.box)).toEqual(old.parts.map((q) => q.box));
    expect(now.find(1, 1)!.parts.map((q) => q.box)).not.toEqual(other.parts.map((q) => q.box));
    // Settled once; a world nobody has saved a chunk of has only great ones, and a new one is not asked.
    expect(exploredBy({ ...meta, explored }, [[500, 500]])).toBe(explored);
    expect(exploredBy(meta, [])).toBe('');
    expect(exploredBy({ ...meta, generator: 7 }, [[1, 1]])).toBeUndefined();
  });
});
