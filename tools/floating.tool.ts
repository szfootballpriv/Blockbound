/** Find terrain blocks not connected to bedrock (floating islands). SEED, R (chunk radius), OUT. */
import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { OverworldGenerator } from '../src/world/gen/TerrainGenerator';
import * as B from '../src/world/blocks';

it('floating terrain', () => {
  const seed = Number(process.env.SEED ?? 12345), R = Number(process.env.R ?? 6);
  const g = new OverworldGenerator(seed);
  const out: string[] = [];
  // Regions of (2R)x(2R) chunks at several centres, including mountains.
  const centres = (process.env.CENTRES ?? '0,0;20,20;-30,10;50,-40;-60,-60').split(';').map((s) => s.split(',').map(Number));
  for (const [ccx, ccz] of centres) {
    const W = 2 * R * 16, H = 256;
    const solid = new Uint8Array(W * W * H);
    const idx = (x: number, y: number, z: number) => (y * W + z) * W + x;
    for (let cz = 0; cz < 2 * R; cz++) for (let cx = 0; cx < 2 * R; cx++) {
      const c = g.generate(ccx - R + cx, ccz - R + cz);
      for (let sy = 0; sy < 16; sy++) {
        const s = c.sections[sy]; if (!s) continue;
        for (let i = 0; i < 4096; i++) {
          const id = s[i];
          if (id === B.AIR || B.FLUID_KIND[id] || !B.IS_SOLID[id]) continue;
          const name = B.getBlock(id).name;
          if (name.endsWith('_leaves') || name.endsWith('_log') || name.includes('mushroom')) continue;
          const x = cx * 16 + (i & 15), z = cz * 16 + ((i >> 4) & 15), y = sy * 16 + (i >> 8);
          solid[idx(x, y, z)] = 1;
        }
      }
    }
    // Flood from y=0.
    const q: number[] = [];
    for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) if (solid[idx(x, 0, z)]) { solid[idx(x, 0, z)] = 2; q.push(idx(x, 0, z)); }
    const flood = (start: number[], mark: number) => {
      let n = 0, touchesEdge = false, minY = 999, maxY = 0, sx = 0, sz = 0;
      for (let h = 0; h < start.length; h++) {
        const i = start[h]; n++;
        const x = i % W, z = Math.floor(i / W) % W, y = Math.floor(i / (W * W));
        if (x === 0 || z === 0 || x === W - 1 || z === W - 1) touchesEdge = true;
        minY = Math.min(minY, y); maxY = Math.max(maxY, y); sx = x; sz = z;
        const nb = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
        for (const [dx, dy, dz] of nb) {
          const nx = x + dx, ny = y + dy, nz = z + dz;
          if (nx < 0 || nz < 0 || ny < 0 || nx >= W || nz >= W || ny >= H) continue;
          const j = idx(nx, ny, nz);
          if (solid[j] === 1) { solid[j] = mark; start.push(j); }
        }
      }
      return { n, touchesEdge, minY, maxY, x: sx, z: sz };
    };
    flood(q, 2);
    let floating = 0, comps = 0, biggest = 0;
    const examples: string[] = [];
    for (let i = 0; i < solid.length; i++) {
      if (solid[i] !== 1) continue;
      solid[i] = 3;
      const r = flood([i], 3);
      if (r.touchesEdge) continue;
      comps++; floating += r.n; biggest = Math.max(biggest, r.n);
      if (examples.length < 6) examples.push(`${r.n}@(${(ccx - R) * 16 + r.x},${r.minY}-${r.maxY},${(ccz - R) * 16 + r.z})`);
    }
    out.push(`centre ${ccx},${ccz}: ${comps} floating components, ${floating} blocks, biggest ${biggest}; ${examples.join(' ')}`);
  }
  writeFileSync(process.env.OUT ?? 'floating.txt', out.join('\n') + '\n');
});
