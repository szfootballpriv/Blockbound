import { writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { OverworldGenerator } from '../src/world/gen/OverworldGenerator';
import { BIOMES, biomeById } from '../src/world/biomes';
/** For each biome of the land the first chunk (from the middle of the world out) that it fills all round, 48 blocks square, out of the water unless it is a sea. */
test('biomespots', () => {
  const land = new OverworldGenerator(2026, 6).land!, left = new Set(BIOMES.map((b) => b.id)), some = new Map<number, string>(), out: string[] = [];
  const t0 = Date.now();
  for (let r = 0; r < 260 && left.size && Date.now() - t0 < 100_000; r++) for (let i = -r; i <= r; i++) for (const [a, b] of [[i, -r], [i, r], [-r, i], [r, i]]) {
    const cx = a * 3, cz = b * 3, x = cx * 16 + 8, z = cz * 16 + 8, id = land.biome(x, z);
    if (!left.has(id)) continue;
    some.set(id, some.get(id) ?? `${cx}, ${cz}`);
    let all = /ocean|river/.test(biomeById(id).name) || land.top(x, z) > 62 && land.top(x - 8, z - 8) > 62 && land.top(x + 8, z + 8) > 62 && (biomeById(id).name !== 'blockbound:wooded_badlands' || land.top(x, z) > 106); // (Below that they are bare, as in Java.)
    for (let k = 0; k < 9 && all; k++) all = land.biome(x + (k % 3 - 1) * 20, z + (Math.floor(k / 3) - 1) * 20) === id;
    if (all) { left.delete(id); out.push(`['${biomeById(id).name.slice(11)}', ${cx}, ${cz}]`); }
  }
  writeFileSync(process.env.OUT ?? 'biomespots.txt', `${out.join('\n')}\nleft: ${[...left].map((i) => `${biomeById(i).name.slice(11)} ${some.get(i) ?? '-'}`).join('; ')}\n`);
}, 200_000);
