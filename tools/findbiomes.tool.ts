/** Nearest sample point of every biome to the origin (for visual tours). OUT=path SEED=text */
import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { OverworldGenerator } from '../src/world/gen/TerrainGenerator';
import { seedFromString } from '../src/world/gen/random';
import { BIOMES } from '../src/world/biomes';

it('find biomes', () => {
  const g = new OverworldGenerator(seedFromString(process.env.SEED ?? 'blockbound'));
  const found: Record<string, [number, number, number]> = {};
  for (let r = 0; r < 120 && Object.keys(found).length < BIOMES.length; r++) {
    for (let i = -r; i <= r; i++) for (const [dx, dz] of [[i, -r], [i, r], [-r, i], [r, i]]) {
      const x = dx * 48, z = dz * 48;
      const c = g.climateAt(x, z);
      const name = BIOMES[c.biome].name.replace('blockbound:', '');
      if (!found[name]) {
        // Require the biome to also cover neighbours so the shot shows it.
        let ok = true;
        for (const [ax, az] of [[24, 0], [-24, 0], [0, 24], [0, -24]]) if (g.climateAt(x + ax, z + az).biome !== c.biome) ok = false;
        if (ok) found[name] = [x, g.surfaceAt(x, z), z];
      }
    }
  }
  writeFileSync(process.env.OUT ?? 'biomes.json', JSON.stringify(found, null, 1));
});
