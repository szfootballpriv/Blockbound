import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { OverworldGenerator } from '../src/world/gen/TerrainGenerator';
import { seedFromString } from '../src/world/gen/random';
import * as B from '../src/world/blocks';
import { biomeById } from '../src/world/biomes';
// Map of the sea surface (ice '.', open water 'w', land '#') around a frozen ocean, with biome letters.
it('ice', () => {
  const g = new OverworldGenerator(seedFromString('blockbound'));
  const X0 = 22, X1 = 31, Z0 = -34, Z1 = -24;
  const rows: string[] = [];
  const bio = new Map<string, number>();
  for (let cz = Z0; cz <= Z1; cz++) {
    const r: string[] = Array.from({ length: 16 }, () => '');
    for (let cx = X0; cx <= X1; cx++) {
      const c = g.generate(cx, cz);
      for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
        const get = (y: number) => c.sections[y >> 4]?.[((y & 15) << 8) | (z << 4) | x] ?? 0;
        const id = get(62);
        const b = biomeById(c.biomes[(z << 4) | x]).name;
        bio.set(b, (bio.get(b) ?? 0) + 1);
        r[z] += id === B.ICE ? '.' : B.isWater(id) ? (b.includes('frozen') ? 'W' : 'w') : '#';
      }
    }
    rows.push(...r);
  }
  writeFileSync('/tmp/claude-0/s/940779227825/scratchpad/ice.txt', `x from ${X0 * 16}, z from ${Z0 * 16}\n` + rows.join('\n') + '\n' + JSON.stringify([...bio]));
});
