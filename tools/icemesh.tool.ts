import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { OverworldGenerator } from '../src/world/gen/TerrainGenerator';
import { seedFromString } from '../src/world/gen/random';
import { World } from '../src/world/World';
import { Chunk } from '../src/world/Chunk';
import { meshSection } from '../src/engine/mesher';
// Dump translucent quads in one column of a section (ice/water at a chunk border).
it('icemesh', () => {
  const CX = 27, CZ = -30, SY = 3, COL = 15;
  const g = new OverworldGenerator(seedFromString('blockbound'));
  const w = new World();
  for (let cz = CZ - 1; cz <= CZ + 1; cz++) for (let cx = CX - 1; cx <= CX + 1; cx++) { const r = g.generate(cx, cz); w.addChunk(new Chunk(cx, cz, r.sections, r.biomes, r.light)); }
  const lines: string[] = [];
  const m = meshSection({ ...w.extractPadded(CX, SY, CZ), sectionY: SY, fancyLeaves: true, smoothLighting: true });
  for (const [name, d] of [['water', m.water], ['opaque', m.opaque]] as const) {
    if (!d) continue;
    lines.push(`${name}: quads ${d.vertexCount / 4}  position scale check ${d.position.slice(0, 12)}`);
    for (let q = 0; q < d.vertexCount; q += 4) {
      const P = [0, 1, 2, 3].map((k) => [0, 1, 2].map((a) => d.position[(q + k) * 3 + a]));
      const minx = Math.min(...P.map((p) => p[0]));
      const maxx = Math.max(...P.map((p) => p[0]));
      const s = d.position.constructor === Float32Array ? 1 : 16;
      if (maxx / s < COL || minx / s > COL + 1) continue;
      const L = [0, 1, 2, 3].map((k) => [...d.light.slice((q + k) * 4, (q + k) * 4 + 4)].join('/'));
      lines.push(`${JSON.stringify(P.map((p) => p.map((v) => +(v / s).toFixed(2))))} light ${L.join(' ')}`);
    }
  }
  writeFileSync('/tmp/claude-0/s/940779227825/scratchpad/icemesh.txt', lines.join('\n'));
});
