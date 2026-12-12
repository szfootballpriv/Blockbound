/**
 * Steepness per biome: distribution of height steps between neighbouring
 * columns (helps tune mountains so they are steep but not pillar-like).
 *   npx vitest run -c tools/vitest.config.ts slopes
 */
import { it } from 'vitest';
import { OverworldGenerator } from '../src/world/gen/TerrainGenerator';
import { biomeById } from '../src/world/biomes';
it('slopes', () => {
  const g = new OverworldGenerator(Number(process.env.SEED ?? 12345));
  const steps = new Map<string, number[]>();
  for (let i = 0; i < 60000; i++) {
    const x = (Math.imul(i, 2654435761) >>> 0) % 12000 - 6000, z = (Math.imul(i, 40503) >>> 0) % 12000 - 6000;
    const b = biomeById(g.climateAt(x, z).biome).name.slice(11);
    const h = g.surfaceAt(x, z);
    const d = Math.max(Math.abs(h - g.surfaceAt(x + 1, z)), Math.abs(h - g.surfaceAt(x, z + 1)));
    let a = steps.get(b); if (!a) steps.set(b, a = []); a.push(d);
  }
  for (const [b, a] of [...steps].sort()) {
    a.sort((p, q) => p - q);
    const q = (f: number) => a[Math.floor(f * (a.length - 1))];
    console.log(b.padEnd(22), String(a.length).padStart(6), 'p50', q(0.5), 'p90', q(0.9), 'p99', q(0.99), 'max', a[a.length - 1]);
  }
});
