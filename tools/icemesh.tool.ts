import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { OverworldGenerator } from '../src/world/gen/TerrainGenerator';
import { seedFromString } from '../src/world/gen/random';
import { World } from '../src/world/World';
import { Chunk } from '../src/world/Chunk';
import { meshSection } from '../src/engine/mesher';
it('icemesh', () => {
  const g = new OverworldGenerator(seedFromString('blockbound'));
  const w = new World();
  for (let cz = -29; cz <= -27; cz++) for (let cx = 26; cx <= 28; cx++) { const r = g.generate(cx, cz); w.addChunk(new Chunk(cx, cz, r.sections, r.biomes)); }
  const lines: string[] = [];
  for (const sy of [3]) {
    const m = meshSection({ ...w.extractPadded(27, sy, -28), sectionY: sy, fancyLeaves: true, smoothLighting: true });
    const wm = m.water!;
    const grid: string[][] = Array.from({ length: 16 }, () => Array(16).fill(''));
    for (let q = 0; q < wm.vertexCount; q += 4) {
      const xs = [0, 1, 2, 3].map((k) => wm.position[(q + k) * 3]), ys = [0, 1, 2, 3].map((k) => wm.position[(q + k) * 3 + 1]), zs = [0, 1, 2, 3].map((k) => wm.position[(q + k) * 3 + 2]);
      if (!ys.every((y) => y === ys[0])) { lines.push(`vertical quad x ${xs} y ${ys} z ${zs}`); continue; }
      if (ys.every((y) => y === ys[0])) {
        const x = Math.min(...xs) >> 4, z = Math.min(...zs) >> 4;
        if (x < 16 && z < 16) grid[z][x] += `${ys[0]}:${wm.light[(q) * 4 + 1]},`;
      }
    }
    lines.push(`quads ${wm.vertexCount / 4}`);
    // light values at ice level
    const p = w.extractPadded(27, sy, -28);
    const L: string[] = [];
    for (let z = 0; z < 16; z++) { let s = ''; for (let x = 0; x < 16; x++) s += (p.light[((15 + 1) * 18 + z + 1) * 18 + x + 1] >> 4).toString(16); L.push(s); }
    lines.push('sky light at y=63:', ...L);
    const L2: string[] = [];
    for (let z = 0; z < 16; z++) { let s = ''; for (let x = 0; x < 16; x++) s += (p.light[((14 + 1) * 18 + z + 1) * 18 + x + 1] >> 4).toString(16); L2.push(s); }
    lines.push('sky light at y=62 (ice):', ...L2);
  }
  writeFileSync('/tmp/claude-0/s/940779227825/scratchpad/icemesh.txt', lines.join('\n'));
});
