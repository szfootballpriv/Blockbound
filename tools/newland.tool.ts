import { writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { OverworldGenerator } from '../src/world/gen/OverworldGenerator';
import * as B from '../src/world/blocks';
import { BIOMES, biomeById } from '../src/world/biomes';

/** Finds each biome of the newest land, makes the chunks about it, and says how long that took and what is in them. OUT, SEED, ONLY. */
test('newland', () => {
  const seed = Number(process.env.SEED ?? 2026), out: string[] = [], only = process.env.ONLY?.split(',');
  for (const v of [5, 6]) for (let k = 0; k < 2; k++) {
    const g = new OverworldGenerator(seed, v), t0 = performance.now();
    for (let i = 0; i < 100; i++) g.generate(i % 10 + k * 40, Math.floor(i / 10));
    out.push(`v${v} ${((performance.now() - t0) / 100).toFixed(1)} ms a chunk`);
  }
  const g = new OverworldGenerator(seed, 6), left = new Set(BIOMES.map((b) => b.id)), at = new Map<number, [number, number]>();
  for (let r = 0; r < 220 && left.size; r++) for (let i = -r; i <= r; i++) for (const [a, b] of [[i, -r], [i, r], [-r, i], [r, i]]) { const x = a * 48, z = b * 48, id = g.land!.biome(x, z); if (left.delete(id)) at.set(id, [x, z]); }
  for (const [id, [x, z]] of at) {
    const name = biomeById(id).name.slice(11);
    if (only && !only.includes(name)) continue;
    const n = new Map<number, number>(), cx = x >> 4, cz = z >> 4;
    let own = 0;
    for (let i = 0; i < 9; i++) { const c = g.generate(cx + i % 3 - 1, cz + Math.floor(i / 3) - 1); for (const b of c.biomes) if (b === id) own++; for (const s of c.sections) if (s) for (const v of s) n.set(v, (n.get(v) ?? 0) + 1); }
    out.push(`${name} @${x},${g.surfaceAt(x, z)},${z} (${Math.round(own / 23.04)}%): ${[...n].filter(([b]) => b && !/stone|deepslate|_ore|andesite|diorite|granite|tuff|bedrock|water|lava|raw_|lichen/.test(B.BLOCKS[b].name.slice(11))).sort((a, b) => b[1] - a[1]).slice(0, 26).map(([b, c]) => `${B.BLOCKS[b].name.slice(11)} ${c}`).join(', ')}`);
  }
  out.push(`not found: ${[...left].map((i) => biomeById(i).name.slice(11)).join(' ')}`);
  writeFileSync(process.env.OUT ?? 'newland.txt', out.join('\n'));
}, 600_000);
