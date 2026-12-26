import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { biomeById } from '../../src/world/biomes';
import { ITEMS } from '../../src/inventory/items';
import { rollLoot } from '../../src/server/loot';
import { OverworldGenerator } from '../../src/world/gen/OverworldGenerator';
import { searchBiome, searchStructure, CAVE_BIOMES } from '../../src/server/commands/locating';

const drain = <T>(g: Generator<void, T>): T => { let r = g.next(); while (!r.done) r = g.next(); return r.value; };
const short = (b: number) => biomeById(b).name.slice(11);
const LAND = { seed: 2026, version: 6 };

describe('structures in Java\'s land (generator version 6)', () => {
  const g = new OverworldGenerator(2026, 6);
  it('abandoned camps: a tent of wool, a cold fire, and something left behind', () => {
    const seen = new Set<string>(), left = new Set<string>();
    let n = 0;
    for (let x = -5; x < 5; x++) for (let z = -5; z < 5; z++) {
      const p = g.structures!.fields('abandoned_camp')!.find(x, z);
      if (!p) continue;
      expect(p.variant).toBe(short(g.climateAt(p.heart[0], p.heart[2]).biome));
      seen.add(p.variant!);
      if (++n > 9) continue;
      let wool = 0, fire = 0, boxes = 0;
      for (let cz = p.box.z0 >> 4; cz <= p.box.z1 >> 4; cz++) for (let cx = p.box.x0 >> 4; cx <= p.box.x1 >> 4; cx++) {
        const c = g.generate(cx, cz);
        for (const s of c.sections) if (s) for (const id of s) { if (/_wool_stairs/.test(B.BLOCKS[id].name)) wool++; if (B.CAMPFIRE_STATE[id] && !B.CAMPFIRE_STATE[id]!.lit) fire++; }
        for (const e of c.left?.blockEntities ?? []) if ('loot' in e && /^abandoned_camp/.test(String(e.loot))) { boxes++; left.add(String(e.loot)); }
      }
      expect(wool).toBeGreaterThan(14); expect(fire).toBe(1); expect(boxes).toBeGreaterThan(0);
    }
    expect(n).toBeGreaterThan(9); expect(seen.size).toBeGreaterThan(4);
    expect([...left].sort()).toEqual(['abandoned_camp_barrel', 'abandoned_camp_common_chest', 'abandoned_camp_secret_chest']);
  }, 60_000);
  it('what lies in them is in the game', () => {
    for (const t of ['abandoned_camp_barrel', 'abandoned_camp_common_chest', 'abandoned_camp_secret_chest']) for (let i = 0; i < 60; i++) for (const s of rollLoot(t, i)) if (s) expect(ITEMS.has(s.item), s.item).toBe(true);
  });
  it('ancient cities lie in the deep dark and trial chambers never; none of the camps in older worlds', () => {
    const f = (n: string, o = g) => { const s = o.structures!.fields(n)!, out: [number, number, number][] = []; for (let x = -4; x < 4; x++) for (let z = -4; z < 4; z++) { const p = s.find(x, z); if (p) out.push([...p.heart]); } return out; };
    const cities = f('ancient_city'), trials = f('trial_chambers');
    expect(cities.length).toBeGreaterThan(1); expect(trials.length).toBeGreaterThan(8);
    const deep = (x: number, y: number, z: number) => short(g.land!.below(x, y, z));
    expect(cities.filter(([x, , z]) => ![-16, 0, 16].some((d) => deep(x + d, -27, z) === 'deep_dark' || deep(x, -27, z + d) === 'deep_dark'))).toEqual([]);
    expect(trials.filter(([x, , z]) => [-16, 0, 16].every((d) => deep(x + d, -30, z) === 'deep_dark'))).toEqual([]);
    expect(f('abandoned_camp', new OverworldGenerator(2026, 5))).toEqual([]);
  }, 60_000);
  it('/locate finds the biomes of the caves, at their depth, and a camp of a kind', () => {
    for (const b of CAVE_BIOMES) { const at = drain(searchBiome('blockbound:overworld', LAND, b, 0, 0, 6400, 32)); expect(at, short(b)).not.toBeNull(); expect(g.land!.below(at![0], at![1]!, at![2])).toBe(b); }
    const c = drain(searchStructure('blockbound:overworld', LAND, 'abandoned_camp:cherry_grove', 0, 0));
    expect(short(g.climateAt(c![0], c![2]).biome)).toBe('cherry_grove');
  }, 60_000);
});
