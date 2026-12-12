import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { OverworldGenerator } from '../src/world/gen/TerrainGenerator';
import { computeChunkLight } from '../src/world/light';
import { World } from '../src/world/World';
import { Chunk } from '../src/world/Chunk';

it('light perf', () => {
  const g = new OverworldGenerator(12345);
  const gens = [];
  for (let cz = -6; cz < 6; cz++) for (let cx = -6; cx < 6; cx++) gens.push(g.generate(cx, cz));
  let t = performance.now();
  const lights = gens.map((c) => computeChunkLight(c.sections));
  const compute = (performance.now() - t) / gens.length;
  const w = new World();
  t = performance.now();
  gens.forEach((c, i) => w.addChunk(new Chunk(c.cx, c.cz, c.sections, c.biomes, lights[i])));
  const add = (performance.now() - t) / gens.length;
  let bytes = 0, arrays = 0;
  for (const c of w.allChunks()) for (const l of c.light) if (l) { bytes += l.byteLength; arrays++; }
  writeFileSync(process.env.OUT ?? 'lightperf.txt', `compute ${compute.toFixed(2)} ms/chunk, add+stitch ${add.toFixed(2)} ms/chunk, light arrays ${(arrays / gens.length).toFixed(1)}/chunk ${(bytes / gens.length / 1024).toFixed(1)} KB/chunk\n`);
});
