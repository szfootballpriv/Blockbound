import { writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { OverworldGenerator } from '../src/world/gen/OverworldGenerator';
import * as B from '../src/world/blocks';
import { biomeById, DEEP_DARK, DRIPSTONE_CAVES, ICE_CAVES, LUSH_CAVES, SULFUR_CAVES } from '../src/world/biomes';

/** Where the biomes of the caves are, how long their chunks take, what is in them, and a good spot to stand in each. OUT, SEED. */
test('cavelook', () => {
  const g = new OverworldGenerator(Number(process.env.SEED ?? 2026), 6), out: string[] = [], land = g.land!;
  for (const biome of [LUSH_CAVES, DRIPSTONE_CAVES, SULFUR_CAVES, ICE_CAVES, DEEP_DARK]) {
    let best: [number, number] = [0, 0], most = 0;
    for (let r = 0; r < 60 && most < 16 * 45; r++) for (let i = -r; i <= r; i++) for (const [a, b] of [[i, -r], [i, r], [-r, i], [r, i]]) {
      let n = 0;
      for (let k = 0; k < 16; k += 5) { const l = land.layers(land.near(a * 64 + (k & 3) * 4, b * 64 + (k >> 2) * 4)); if (l) for (const x of l) if (x === biome) n += 4; }
      if (n > most) { most = n; best = [a * 64, b * 64]; }
    }
    const cx = best[0] >> 4, cz = best[1] >> 4, n = new Map<number, number>(), t0 = performance.now(), got = [];
    for (let i = 0; i < 9; i++) got.push(g.generate(cx + i % 3 - 1, cz + Math.floor(i / 3) - 1));
    const ms = (performance.now() - t0) / 9;
    for (const c of got) for (const s of c.sections) if (s) for (const v of s) n.set(v, (n.get(v) ?? 0) + 1);
    // The widest room in the middle chunk, and in that biome.
    const c = got[4], at = (x: number, y: number, z: number) => c.sections[(y >> 4) + 4]?.[(y & 15) << 8 | (z & 15) << 4 | (x & 15)] ?? 0;
    let spot = '', room = 0;
    for (let y = -60; y < 120; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) if (!at(x, y, z) && land.below(cx * 16 + x, y, cz * 16 + z) === biome) { let r = 1; while (r < 8 && x - r >= 0 && x + r < 16 && z - r >= 0 && z + r < 16 && !at(x + r, y, z) && !at(x - r, y, z) && !at(x, y, z + r) && !at(x, y, z - r)) r++; if (r > room) { room = r; spot = `${cx * 16 + x},${y},${cz * 16 + z}`; } }
    out.push(`${biomeById(biome).name.slice(11)} @${spot} room ${room} share ${most} ${ms.toFixed(1)} ms: ${[...n].map(([b, k]) => [B.BLOCKS[b].name.slice(11).replace(/_(east|west|north|south|up|down)(?=_|$)|_?wet$|_\d$/g, ''), k] as const).reduce((m, [b, k]) => m.set(b, (m.get(b) ?? 0) + k), new Map<string, number>()).entries().toArray().filter(([b]) => /drip|moss|vine|azalea|spore|root|clay|sulfur|cinnabar|ice|icicle|crystal|calcite|snow|sculk|copper_ore/.test(b)).map(([b, k]) => `${b} ${k}`).join(', ')}`);
  }
  // Something of each of the rarer pieces.
  const want = new Map([[B.BRITTLE_ICE[0], ICE_CAVES], [B.AZALEA_LEAVES, LUSH_CAVES], [B.POTENT_SULFUR.wet, SULFUR_CAVES], [B.SPORE_BLOSSOM, LUSH_CAVES]]);
  for (const [id, biome] of want) { let n = 0; find: for (let r = 0; r < 60; r++) for (let i = -r; i <= r; i++) for (const [a, b] of [[i, -r], [i, r], [-r, i], [r, i]]) {
    const l = land.layers(land.near(a * 64 + 8, b * 64 + 8));
    if (!l || !l.includes(biome)) continue;
    const c = g.generate(a * 4, b * 4);
    for (let y = -60; y < 200; y++) for (let i = 0; i < 256; i++) if (c.sections[(y >> 4) + 4]?.[(y & 15) << 8 | i] === id) { out.push(`${B.BLOCKS[id].name} @${a * 64 + (i & 15)},${y},${b * 64 + (i >> 4)}`); if (++n > 2) break find; y = 999; break; }
  } }
  writeFileSync(process.env.OUT ?? 'cavelook.txt', out.join('\n'));
}, 600_000);
