import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { OverworldGenerator } from '../../src/world/gen/OverworldGenerator';
import { createGenerator } from '../../src/world/gen/TerrainGenerator';
import { exploredBy, readExplored, writeExplored, type Placed, type Structures } from '../../src/world/gen/structures/index';
import { KINDS } from '../../src/world/gen/structures/kinds';
import { Page } from '../../src/world/gen/structures/page';
import { STRUCTURE_LOOT } from '../../src/server/structureLoot';
import type { GeneratedChunk } from '../../src/world/gen/ChunkGenerator';

/** The first few of a kind near the origin of a world. */
function some(s: Structures, name: string, want: number, reach = 720, like?: (p: Placed) => boolean): Placed[] {
  const k = s.kind(name)!, f = s.fields(name)!, out: Placed[] = [];
  if (k.rings) { for (const [x, z] of s.ring(name)) { const p = f.find(x, z); if (p) out.push(p); if (out.length >= want) break; } return out; }
  const R = Math.min(100, Math.ceil(reach / k.spacing));
  for (let r = 0; r <= R; r++) for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x += Math.abs(z) === r ? 1 : Math.max(1, 2 * r)) { const p = f.find(x, z); if (p && (!like || like(p))) { out.push(p); if (out.length >= want) return out; } }
  return out;
}
const at = (c: GeneratedChunk, x: number, y: number, z: number): number => { const s = c.sections[(y + 64) >> 4]; return s ? s[((y + 64) & 15) << 8 | (z & 15) << 4 | (x & 15)] : 0; };
const same = (a: GeneratedChunk, b: GeneratedChunk): boolean => a.sections.every((s, i) => { const t = b.sections[i]; if (!s || !t) return !s?.some((v) => v) && !t?.some((v) => v); return s.every((v, j) => v === t[j]); }) && JSON.stringify(a.left) === JSON.stringify(b.left);

describe.each([5, 6])('where structures stand, version %i', (version) => {
  const g = new OverworldGenerator(1234, version), s = g.structures!;
  it.each(KINDS.filter((k) => (k.since ?? 0) <= version).map((k) => [k.name, k] as const))('%s: found, in its biomes, the same for every maker, and apart', (name, k) => {
    const all = some(s, name, 6), other = new OverworldGenerator(1234, version).structures!;
    expect(all.length).toBeGreaterThan(0);
    // Asked in another order, by a maker that has made nothing else.
    for (const p of [...all].reverse()) {
      const [rank, at2] = p.key.split('|'), [x, z] = at2.split(',').map(Number), q = other.region(+rank, x, z)!;
      expect(q.box).toEqual(p.box); expect(q.heart).toEqual(p.heart); expect(q.variant).toBe(p.variant); expect(q.parts.map((o) => o.box)).toEqual(p.parts.map((o) => o.box));
      expect(p.box.y0).toBeGreaterThan(-64);
      expect(p.box.y1).toBeLessThan(256);
      // Never farther from where it begins than it says, or chunks at its rim would not know of it.
      const [cx, cz] = k.rings || k.spacing === 1 ? [x, z] : [null, null];
      if (cx !== null) for (const [v, m] of [[p.box.x0, cx], [p.box.x1, cx], [p.box.z0, cz!], [p.box.z1, cz!]]) expect(Math.abs(v - (m * 16 + 8))).toBeLessThanOrEqual(k.reach + 8);
    }
  });
  it('no two of them meet, whichever kinds they are', () => {
    const near: Placed[] = [];
    for (let z = -40; z < 40; z += 4) for (let x = -40; x < 40; x += 4) for (const p of s.near(x, z)) if (!near.some((o) => o.key === p.key)) near.push(p);
    expect(near.length).toBeGreaterThan(10);
    for (const a of near) for (const b of near) if (a.key !== b.key && a.box.x0 <= b.box.x1 && a.box.x1 >= b.box.x0 && a.box.z0 <= b.box.z1 && a.box.z1 >= b.box.z0) for (const p of a.parts) for (const q of b.parts) if (!p.ground && !q.ground) {
      const hit = p.box.x0 <= q.box.x1 && p.box.x1 >= q.box.x0 && p.box.y0 <= q.box.y1 && p.box.y1 >= q.box.y0 && p.box.z0 <= q.box.z1 && p.box.z1 >= q.box.z0;
      expect(hit, `${a.name} at ${a.heart} and ${b.name} at ${b.heart}`).toBe(false);
    }
  }, 30000);
  it('another seed has others', () => { const o = new OverworldGenerator(99, version).structures!; expect(some(o, 'village', 1)[0]?.heart).not.toEqual(some(s, 'village', 1)[0].heart); });
});

describe.each([5, 6])('what they are made of, version %i', (version) => {
  it.each(KINDS.filter((k) => (k.since ?? 0) <= version).map((k) => k.name))('%s: drawn the same whichever chunk comes first, of blocks there are, and its chests know what is in them', (name) => {
    Page.lost = 0;
    const g = new OverworldGenerator(1234, version), h = new OverworldGenerator(1234, version), [p] = some(g.structures!, name, 1), [cx, cz] = [Math.floor(p.heart[0] / 16), Math.floor(p.heart[2] / 16)];
    const around: [number, number][] = [];
    for (let z = Math.max(cz - 2, p.box.z0 >> 4); z <= Math.min(cz + 2, p.box.z1 >> 4); z++) for (let x = Math.max(cx - 2, p.box.x0 >> 4); x <= Math.min(cx + 2, p.box.x1 >> 4); x++) around.push([x, z]);
    const first = new Map(around.map(([x, z]) => [`${x},${z}`, g.generate(x, z)]));
    // Every other one again, from the last to the first, by another maker.
    for (const [x, z] of [...around].reverse().filter((_, i) => i % 3 === 0)) expect(same(h.generate(x, z), first.get(`${x},${z}`)!), `${x},${z}`).toBe(true);
    expect(Page.lost).toBe(0);
    for (const [k, c] of first) {
      const [x, z] = k.split(',').map(Number);
      for (const e of c.left?.blockEntities ?? []) {
        expect(e.x >> 4).toBe(x); expect(e.z >> 4).toBe(z);
        const block = at(c, e.x, e.y, e.z);
        if (e.type === 'chest') { expect(B.CHEST_STATE[block] || /barrel|dispenser/.test(B.BLOCKS[block].name), `${e.x},${e.y},${e.z} is ${B.BLOCKS[block].name}`).toBeTruthy(); if (!/ruined_portal/.test(e.loot)) expect(STRUCTURE_LOOT[e.loot], e.loot).toBeTruthy(); }
        if (e.type === 'spawner') expect(B.BLOCKS[block].name).toBe('blockbound:spawner');
        if (e.type === 'data' && e.data.kind === 'trial') { expect(B.ST_STATE[block]?.kind).toBe('trial_spawner'); expect(e.data.mob).not.toBe(''); }
        if (e.type === 'data' && e.data.kind === 'vault') expect(B.ST_STATE[block]?.kind).toBe('vault');
      }
    }
  });
});

describe('worlds from before', () => {
  it('get nothing where somebody has been, and the land there stays as it was', () => {
    for (const version of [2, 3, 4]) {
      const plain = createGenerator('blockbound:overworld', 1234, version), chunks: [number, number][] = [[0, 0], [3, 5], [-7, 2]];
      const explored = writeExplored(chunks), g = createGenerator('blockbound:overworld', 1234, version, explored) as OverworldGenerator;
      for (const [x, z] of chunks) expect(same(g.generate(x, z), plain.generate(x, z)), `${version}: ${x},${z}`).toBe(true);
      const f = readExplored(explored)!;
      for (const p of some(g.structures!, 'village', 3)) for (let z = p.box.z0 >> 6; z <= p.box.z1 >> 6; z++) for (let x = p.box.x0 >> 6; x <= p.box.x1 >> 6; x++) expect(f.has(`${x},${z}`)).toBe(false);
      expect(some(g.structures!, 'village', 1).length).toBe(1);
    }
  });
  it('are asked about once, and only those that need it', () => {
    const meta = { dimension: 'blockbound:overworld', inhabited: { '40,40': 20 }, spawn: { x: 8, z: 8 } };
    const e = exploredBy({ ...meta, generator: 4 }, [[100, 100]], { x: -800, z: 0 })!;
    const f = readExplored(e)!;
    for (const [x, z] of [[0, 0], [10, 10], [25, 25], [-13, 0]]) expect(f.has(`${x},${z}`), `${x},${z}`).toBe(true);
    expect(f.has('60,60')).toBe(false);
    expect(exploredBy({ ...meta, generator: 4, explored: '1,1' }, [])).toBe('1,1');
    expect(exploredBy({ ...meta, generator: 5 }, [])).toBeUndefined();
    expect(exploredBy({ ...meta, generator: 1 }, [])).toBeUndefined();
    expect(exploredBy({ ...meta, generator: 104 }, [])).toBeUndefined();
  });
  it('there is no structure in the versions before without being told', () => { expect((createGenerator('blockbound:overworld', 5, 4) as OverworldGenerator).structures).toBeNull(); });
});

describe.each([5, 6])('villages, version %i', (version) => {
  it.each(['plains', 'desert', 'savanna', 'snowy', 'taiga'])('%s: with beds, work, a bell and people', (kind) => {
    for (const seed of [1234]) {
      const g = new OverworldGenerator(seed, version), found = some(g.structures!, 'village', 1, version === 5 ? 420 : 900, (p) => p.variant === kind);
      expect(found.length).toBe(1);
      for (const p of found) {
        let beds = 0, folk = 0, bells = 0, work = 0, doors = 0;
        for (let z = p.box.z0 >> 4; z <= p.box.z1 >> 4; z++) for (let x = p.box.x0 >> 4; x <= p.box.x1 >> 4; x++) {
          const c = g.generate(x, z);
          folk += (c.left?.mobs ?? []).filter((m) => m.type === 'villager').length;
          for (const sec of c.sections) if (sec) for (const v of sec) { if (!v) continue; const b = B.BLOCKS[v]; if (b.bedPart === 'head') beds++; else if (B.ST_STATE[v]?.kind === 'bell') bells++; else if (/composter|lectern|loom|smoker|blast_furnace|stonecutter|grindstone|smithing_table|fletching_table|cartography_table|brewing_stand|barrel/.test(b.name)) work++; else if (/_door/.test(b.name)) doors++; }
        }
        expect(bells, kind).toBe(1); expect(beds, kind).toBeGreaterThanOrEqual(5); expect(folk, kind).toBeGreaterThanOrEqual(5); expect(work, kind).toBeGreaterThanOrEqual(3); expect(doors, kind).toBeGreaterThan(4);
      }
    }
  }, 30000);
});
