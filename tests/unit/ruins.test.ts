import { SECTION_ZERO } from '../../src/world/constants';
import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { getItem } from '../../src/inventory/items';
import { OverworldGenerator } from '../../src/world/gen/OverworldGenerator';
import { NetherGenerator } from '../../src/world/gen/NetherGenerator';
import { CURRENT_GENERATOR, createGenerator, type GeneratedChunk } from '../../src/world/gen/TerrainGenerator';
import type { Ruin, Ruins } from '../../src/world/gen/ruins';
import { LOOT, rollLoot } from '../../src/server/loot';
import { CURRENT } from '../../src/world/bubbles';

/** Ruined portals and underwater magma: what generator version 3 adds. */
type Gen = { generate(cx: number, cz: number): GeneratedChunk; ruins: Ruins | null };
const SEED = 777, over = new OverworldGenerator(SEED, 3), hell = new NetherGenerator(SEED, 3);
const look = (g: Gen) => {
  const made = new Map<string, GeneratedChunk>();
  const chunk = (cx: number, cz: number) => { const k = `${cx},${cz}`; let c = made.get(k); if (!c) made.set(k, c = g.generate(cx, cz)); return c; };
  return { chunk, get: (x: number, y: number, z: number) => chunk(x >> 4, z >> 4).sections[(y >> 4) + SECTION_ZERO]?.[(y & 15) << 8 | (z & 15) << 4 | (x & 15)] ?? B.AIR };
};
const all = (r: Ruins, n = 6): Ruin[] => { const out: Ruin[] = []; for (let z = -n; z < n; z++) for (let x = -n; x < n; x++) { const p = r.region(x, z); if (p) out.push(p); } return out; };
/** Everything in the box of a ruin. */
const count = (g: Gen, p: Ruin) => { const v = look(g), n = new Map<number, number>(); for (let x = p.x; x <= p.x1; x++) for (let z = p.z; z <= p.z1; z++) for (let y = p.y; y < p.y + p.design.h; y++) { const id = v.get(x, y, z); n.set(id, (n.get(id) ?? 0) + 1); } return { n, v, of: (...ids: number[]) => ids.reduce((a, i) => a + (n.get(i) ?? 0), 0) }; };

describe('ruined portals', () => {
  it('stand in both worlds, in every region, 15 chunks apart at least', () => {
    const a = all(over.ruins!), b = all(hell.ruins!);
    expect(a.length).toBeGreaterThan(130); // of 144; a few find no ground
    expect(b.length).toBeGreaterThan(30);
    for (const list of [a, b]) for (const p of list) for (const q of list) if (p !== q) expect(Math.max(Math.abs(p.x - q.x), Math.abs(p.z - q.z))).toBeGreaterThan(14 * 16);
    expect(new Set(a.map((p) => p.setup.place))).toEqual(new Set(['surface', 'sunk', 'seabed', 'mountain', 'deep']));
    const great = [...all(over.ruins!, 14)].filter((p) => p.great).length / all(over.ruins!, 14).length; expect(great).toBeGreaterThan(0.02); expect(great).toBeLessThan(0.09);
  }, 30_000);
  it('have a broken frame, one chest, and netherrack', () => {
    for (const [g, list] of [[over, all(over.ruins!, 2)], [hell, all(hell.ruins!, 4).slice(0, 12)]] as const) for (const p of list) {
      const c = count(g, p), chests = [...c.n].filter(([id]) => B.CHEST_STATE[id]).reduce((a, [, n]) => a + n, 0);
      expect(chests).toBe(1); expect(c.of(B.OBSIDIAN, B.CRYING_OBSIDIAN)).toBeGreaterThan(7); expect(c.of(B.NETHERRACK, B.MAGMA_BLOCK)).toBeGreaterThan(8);
      // Its chest is the one the server is told to fill.
      const told: { x: number; y: number; z: number; loot: string }[] = [];
      for (let x = p.x >> 4; x <= p.x1 >> 4; x++) for (let z = p.z >> 4; z <= p.z1 >> 4; z++) for (const e of c.v.chunk(x, z).left?.blockEntities ?? []) if (e.type === 'chest' && e.loot === 'ruined_portal') told.push(e);
      expect(told.length).toBe(1); expect(B.CHEST_STATE[c.v.get(told[0].x, told[0].y, told[0].z)]).toBeTruthy();
    }
  }, 60_000);
  it('are of blackstone in the Nether and of stone above', () => {
    const p = all(hell.ruins!, 6)[0], c = count(hell, p); expect(c.of(B.POLISHED_BLACKSTONE_BRICKS, B.CRACKED_POLISHED_BLACKSTONE_BRICKS)).toBeGreaterThan(3); expect(c.of(B.STONE_BRICKS, B.CRACKED_STONE_BRICKS, B.MOSSY_STONE_BRICKS)).toBe(0);
    const q = all(over.ruins!).find((r) => r.setup.place === 'surface')!, d = count(over, q); expect(d.of(B.STONE_BRICKS, B.CRACKED_STONE_BRICKS, B.MOSSY_STONE_BRICKS)).toBeGreaterThan(3); expect(d.of(B.POLISHED_BLACKSTONE_BRICKS)).toBe(0);
  });
  it('rest on the ground when they stand on it, and on the sea floor in the sea', () => {
    for (const p of all(over.ruins!)) {
      const s = over.surfaceAt((p.x + p.x1) >> 1, (p.z + p.z1) >> 1);
      if (p.setup.place === 'surface' || p.setup.place === 'seabed') { expect(p.y).toBeLessThanOrEqual(s + 3); expect(p.y).toBeGreaterThan(s - 24); } else if (p.setup.place === 'deep') expect(p.y + p.design.h).toBeLessThanOrEqual(s + 4); // the middle may be a column over
    }
    const sea = all(over.ruins!).find((p) => p.setup.place === 'seabed' && p.y < 50)!, c = count(over, sea); expect(c.of(B.LAVA)).toBe(0); expect(c.of(B.WATER, B.BUBBLES_DOWN)).toBeGreaterThan(20); expect(c.of(B.AIR)).toBe(0);
  });
  it('leave no tree on their netherrack', () => {
    for (const p of all(over.ruins!).filter((q) => q.setup.place === 'surface').slice(0, 25)) for (let cx = (p.x - 14) >> 4; cx <= (p.x1 + 14) >> 4; cx++) for (let cz = (p.z - 14) >> 4; cz <= (p.z1 + 14) >> 4; cz++)
      for (const t of over.treesIn(cx, cz)) expect(over.ruins!.covers(t.x, t.z)).toBe(false);
  });
  it('are the same whichever chunk is made first', () => {
    const p = all(over.ruins!, 2)[1], cx = p.x >> 4, cz = p.z >> 4, a = new OverworldGenerator(SEED, 3), b = new OverworldGenerator(SEED, 3);
    const one = a.generate(cx, cz); b.generate(cx + 1, cz + 1); b.generate(cx, cz + 1); expect(b.generate(cx, cz).sections).toEqual(one.sections);
  });
  it('come only in new worlds: those from before keep their land', () => {
    expect(CURRENT_GENERATOR).toBeGreaterThanOrEqual(3);
    for (const d of ['blockbound:overworld', 'blockbound:the_nether']) { const old = createGenerator(d, SEED, 2) as unknown as Gen; expect(old.ruins).toBeNull(); expect((createGenerator(d, SEED) as unknown as Gen).ruins).not.toBeNull(); }
    const p = all(over.ruins!, 2)[0], old = new OverworldGenerator(SEED, 2).generate(p.x >> 4, p.z >> 4); let odd = 0;
    for (const s of old.sections) if (s) for (const id of s) if (id === B.OBSIDIAN || id === B.NETHERRACK || id === B.MAGMA_BLOCK) odd++;
    expect(odd).toBe(0); expect(old.left).toBeUndefined();
    // Away from any ruin and from water, the land is the same.
    let same = 0; for (let cx = 0; cx < 12; cx++) if (!over.ruins!.near(cx, 5).length) { const x = new OverworldGenerator(SEED, 3).generate(cx, 5), y = new OverworldGenerator(SEED, 2).generate(cx, 5); let diff = 0; x.sections.forEach((s, i) => { if (s) for (let k = 0; k < s.length; k++) if (s[k] !== y.sections[i]![k] && s[k] !== B.MAGMA_BLOCK && !CURRENT[s[k]]) diff++; }); expect(diff).toBe(0); same++; }
    expect(same).toBeGreaterThan(0);
  });
  it('hold what a portal needs', () => {
    for (const l of LOOT.ruined_portal.flatMap((p) => p.lines)) if (l.item) expect(getItem(`blockbound:${l.item}`), l.item).toBeTruthy();
    const got = new Map<string, number>(); for (let i = 0; i < 400; i++) for (const s of rollLoot('ruined_portal', i * 7919)) got.set(s.item, (got.get(s.item) ?? 0) + s.count);
    for (const i of ['obsidian', 'flint', 'iron_nugget', 'flint_and_steel', 'fire_charge', 'golden_apple', 'gold_nugget', 'lodestone', 'golden_pickaxe']) expect(got.get(`blockbound:${i}`) ?? 0, i).toBeGreaterThan(20);
  });
});

describe('magma under water', () => {
  it('lies on the floors of flooded caves with bubbles over it, up to the surface, and shows no other side', () => {
    let magma = 0, columns = 0;
    const v = look(over);
    for (let cx = -30; cx < 30 && magma < 60; cx++) for (let cz = -4; cz < 4; cz++) {
      if (over.surfaceAt(cx * 16 + 8, cz * 16 + 8) > 50 || over.ruins!.near(cx, cz).length) continue;
      const c = v.chunk(cx, cz);
      for (let y = 5; y < 62; y++) for (let z = 1; z < 15; z++) for (let x = 1; x < 15; x++) {
        const at = (dx: number, dy: number, dz: number) => c.sections[((y + dy) >> 4) + SECTION_ZERO]?.[((y + dy) & 15) << 8 | (z + dz) << 4 | (x + dx)] ?? B.AIR;
        if (at(0, 0, 0) !== B.MAGMA_BLOCK) continue;
        magma++;
        for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) expect(B.FLUID_KIND[at(dx, dy, dz)] === 0 && at(dx, dy, dz) !== B.AIR).toBe(true);
        const top = at(0, 1, 0); expect(top).not.toBe(B.WATER); if (top === B.BUBBLES_DOWN) columns++;
      }
    }
    expect(magma).toBeGreaterThan(20); expect(columns).toBeGreaterThan(5);
  }, 60_000);
});
