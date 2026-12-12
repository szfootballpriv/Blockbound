import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { OverworldGenerator } from '../src/world/gen/TerrainGenerator';
import { seedFromString } from '../src/world/gen/random';
import * as B from '../src/world/blocks';
it('ice', () => {
  const g = new OverworldGenerator(seedFromString('blockbound'));
  const lines: string[] = [];
  for (let cz = -29; cz <= -26; cz++) {
    const rows: string[] = Array.from({ length: 16 }, () => '');
    for (let cx = 25; cx <= 29; cx++) {
      const c = g.generate(cx, cz);
      for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
        let y = 255; const get = (y: number) => c.sections[y >> 4]?.[((y & 15) << 8) | (z << 4) | x] ?? 0;
        while (y > 0 && get(y) === B.AIR) y--;
        const id = get(y); const below = get(y - 1);
        rows[z] += id === B.ICE ? (below === B.AIR ? 'A' : B.isWater(below) ? '.' : B.ICE === below ? 'I' : 'o') : B.isWater(id) ? 'w' : id === B.SNOW ? 's' : '#';
      }
      for (let z = 0; z < 16; z++) rows[z] += '|';
    }
    lines.push(...rows, '-'.repeat(85));
  }
  writeFileSync('/tmp/claude-0/s/940779227825/scratchpad/ice.txt', lines.join('\n'));
});
