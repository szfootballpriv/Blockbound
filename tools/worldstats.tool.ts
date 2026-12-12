/**
 * World statistics for tuning the generator. Writes a report to
 * WORLDSTATS_OUT (default ./worldstats.txt).
 *   WORLDSTATS_SEED=123 WORLDSTATS_RADIUS=24 npx vitest run -c tools/vitest.config.ts worldstats
 */
import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { OverworldGenerator } from '../src/world/gen/TerrainGenerator';
import * as B from '../src/world/blocks';
import * as BIO from '../src/world/biomes';
import { SEA_LEVEL, sectionIndex } from '../src/world/constants';

it('world statistics', () => {
  const seed = Number(process.env.WORLDSTATS_SEED ?? 12345);
  const radius = Number(process.env.WORLDSTATS_RADIUS ?? 12);
  const g = new OverworldGenerator(seed);
  const out: string[] = [];
  const log = (s: string) => out.push(s);

  // Climate-level samples over a large area (cheap).
  const biomeCount = new Map<number, number>();
  const heights: number[] = [];
  const SPAN = 8000, STEP = 32;
  for (let z = -SPAN; z <= SPAN; z += STEP) for (let x = -SPAN; x <= SPAN; x += STEP) {
    const c = g.climateAt(x, z);
    biomeCount.set(c.biome, (biomeCount.get(c.biome) ?? 0) + 1);
    heights.push(g.surfaceAt(x, z));
  }
  const total = heights.length;
  log(`seed ${seed}; ${total} climate samples over ${2 * SPAN}x${2 * SPAN}`);
  for (const [id, n] of [...biomeCount].sort((a, b) => b[1] - a[1])) log(`  ${BIO.biomeById(id).name.padEnd(34)} ${(100 * n / total).toFixed(2)}%`);
  for (const b of BIO.BIOMES) if (!biomeCount.has(b.id)) log(`  MISSING ${b.name}`);
  heights.sort((a, b) => a - b);
  const pct = (p: number) => heights[Math.floor(p * (heights.length - 1))];
  log(`surface height: min ${heights[0]} p5 ${pct(0.05)} p25 ${pct(0.25)} p50 ${pct(0.5)} p75 ${pct(0.75)} p95 ${pct(0.95)} p99 ${pct(0.99)} max ${heights[heights.length - 1]}`);
  log(`below sea: ${(100 * heights.filter((h) => h < SEA_LEVEL).length / total).toFixed(1)}%`);

  // Block-level statistics over generated chunks.
  const counts = new Uint32Array(B.BLOCK_COUNT);
  const byY = new Map<number, Uint32Array>();
  let air = 0, chunks = 0;
  const t0 = performance.now();
  for (let cz = -radius; cz < radius; cz++) for (let cx = -radius; cx < radius; cx++) {
    const c = g.generate(cx, cz); chunks++;
    for (let sy = 0; sy < 16; sy++) {
      const s = c.sections[sy];
      if (!s) continue;
      for (let i = 0; i < 4096; i++) {
        const id = s[i]; counts[id]++;
        const y = sy * 16 + (i >> 8);
        if (B.getBlock(id).name.endsWith('_ore')) {
          let a = byY.get(id); if (!a) byY.set(id, a = new Uint32Array(256)); a[y]++;
        }
        if (id === B.AIR && y < 50) air++;
      }
    }
  }
  const ms = performance.now() - t0;
  log(`${chunks} chunks in ${ms.toFixed(0)} ms (${(ms / chunks).toFixed(2)} ms/chunk)`);
  log(`air below y50: ${(100 * air / (chunks * 256 * 49)).toFixed(2)}% of volume`);
  for (let id = 0; id < counts.length; id++) if (counts[id]) {
    let extra = '';
    const a = byY.get(id);
    if (a) {
      let lo = 255, hi = 0, sum = 0, n = 0;
      for (let y = 0; y < 256; y++) if (a[y]) { lo = Math.min(lo, y); hi = Math.max(hi, y); sum += y * a[y]; n += a[y]; }
      extra = `  y ${lo}..${hi} mean ${(sum / n).toFixed(0)}`;
    }
    log(`  ${B.getBlock(id).name.padEnd(34)} ${(counts[id] / chunks).toFixed(1).padStart(9)}/chunk${extra}`);
  }
  // Sea-level water sanity: count columns whose top-of-water is above sea level (should be lakes/springs only).
  void sectionIndex;
  writeFileSync(process.env.WORLDSTATS_OUT ?? 'worldstats.txt', out.join('\n') + '\n');
});
