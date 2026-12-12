import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { OverworldGenerator } from '../src/world/gen/TerrainGenerator';
import { seedFromString } from '../src/world/gen/random';
import * as B from '../src/world/blocks';
it('heights', () => {
  const g = new OverworldGenerator(seedFromString(process.env.SEED ?? 'blockbound'));
  const [X, Z] = (process.env.AT ?? '-1344,-1872').split(',').map(Number);
  const lines: string[] = [];
  const cx0 = Math.floor(X / 16) - 1, cz0 = Math.floor(Z / 16) - 1;
  const chunks = new Map<string, ReturnType<typeof g.generate>>();
  const top = (x: number, z: number) => {
    const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
    let c = chunks.get(cx + ',' + cz); if (!c) { c = g.generate(cx, cz); chunks.set(cx + ',' + cz, c); }
    let y = 255; const lx = x - cx * 16, lz = z - cz * 16;
    while (y > 0) { const id = c.sections[y >> 4]?.[((y & 15) << 8) | (lz << 4) | lx] ?? 0; if (id !== 0 && B.IS_SOLID[id]) break; y--; }
    return y;
  };
  for (let z = cz0 * 16; z < cz0 * 16 + 48; z++) {
    const row: string[] = [];
    for (let x = cx0 * 16; x < cx0 * 16 + 48; x++) row.push(String(top(x, z)).padStart(3));
    lines.push(row.join(''));
  }
  lines.push('climate h/amp at centre: ' + JSON.stringify(g.climateAt(X, Z)));
  writeFileSync('/tmp/claude-0/s/940779227825/scratchpad/heights.txt', lines.join('\n'));
});
