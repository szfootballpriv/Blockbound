import { it } from 'vitest';
import { OverworldGenerator } from '../src/world/gen/TerrainGenerator';
import * as B from '../src/world/blocks';
// Water next to air across chunk borders that no fluid tick will move.
it('leaks', () => {
  const g = new OverworldGenerator(Number(process.env.SEED ?? 12345));
  const N = Number(process.env.N ?? 8);
  const chunks = new Map<string, ReturnType<typeof g.generate>>();
  for (let cz = -N; cz < N; cz++) for (let cx = -N; cx < N; cx++) chunks.set(`${cx},${cz}`, g.generate(cx, cz));
  const get = (x: number, y: number, z: number) => {
    const c = chunks.get(`${x >> 4},${z >> 4}`);
    if (!c || y < 0 || y > 255) return -1;
    return c.sections[y >> 4]?.[((y & 15) << 8) | ((z & 15) << 4) | (x & 15)] ?? 0;
  };
  const ticked = (x: number, y: number, z: number) => chunks.get(`${x >> 4},${z >> 4}`)!.fluidTicks?.includes((y << 8) | ((z & 15) << 4) | (x & 15)) ?? false;
  let leaks = 0, lavaLeaks = 0;
  for (let cz = -N; cz < N; cz++) for (let cx = -N; cx < N; cx++) {
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      if (!process.env.ALL && x !== 0 && x !== 15 && z !== 0 && z !== 15) continue;
      const wx = cx * 16 + x, wz = cz * 16 + z;
      for (let y = 1; y < 255; y++) {
        const id = get(wx, y, wz);
        if (!B.FLUID_KIND[id]) continue;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = wx + dx, nz = wz + dz;
          if (!process.env.ALL && (nx >> 4) === cx && (nz >> 4) === cz) continue;
          if (get(nx, y, nz) === B.AIR && !ticked(wx, y, wz)) {
            if (B.isWater(id)) leaks++; else lavaLeaks++;
            if (leaks + lavaLeaks < 10) console.log('leak', B.getBlock(id).name, wx, y, wz, '->', nx, nz);
          }
        }
      }
    }
  }
  console.log('cross-chunk water leaks', leaks, 'lava', lavaLeaks);
});
