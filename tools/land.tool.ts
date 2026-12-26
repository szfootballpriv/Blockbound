/** Compares src/world/gen/java with climates and biomes worked out elsewhere: CHK=<file>, lines "seed qx qy qz t h c e d w biome" (climate times 10000; qy 999: the top of the land). */
import { it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { JavaLand } from '../src/world/gen/java/land';
import { biomeBelow } from '../src/world/gen/java/layout';
import { BIOMES } from '../src/world/biomes';
it('land', () => {
  const out: string[] = [], detail: string[] = [], lands = new Map<number, JavaLand>(), worst = [0, 0, 0, 0, 0, 0], wrong = new Map<string, number>();
  let n = 0, bad = 0, deep = 0, badDeep = 0;
  for (const line of readFileSync(process.env.CHK!, 'utf8').trim().split('\n')) {
    const f = line.split(' '), [seed, x, y, z, t, h, c, e, d, w] = f.map(Number);
    let land = lands.get(seed); if (!land) lands.set(seed, land = new JavaLand(seed));
    const s = land.spot(x, z), depth = land.depth(s, y * 4), top = y === 999;
    [s.t * 1e4 - t, s.h * 1e4 - h, s.c * 1e4 - c, s.e * 1e4 - e, top ? 0 : depth * 1e4 - d, s.w * 1e4 - w].forEach((v, i) => { worst[i] = Math.max(worst[i], Math.abs(v)); });
    const got = BIOMES[top ? s.biome : biomeBelow(s, depth, s.biome)].name.replace(/^\w+:/, '');
    if (top) n++; else deep++;
    if (got !== f[10]) { if (top) bad++; else badDeep++; const known = /dappled|sulfur_caves|ice_caves/.test(got); if (!known) detail.push(`${f[10]} -> ${got} ${[t, h, c, e, d, w]}`); const k = `${top ? 'top' : 'deep'} ${f[10]} -> ${got}`; wrong.set(k, (wrong.get(k) ?? 0) + 1); }
  }
  out.push(`worst ${worst.map((v) => v.toFixed(2))}`, `top ${bad} of ${n}, deep ${badDeep} of ${deep}`, ...[...wrong].sort((a, b) => b[1] - a[1]).slice(0, 25).map((x) => x.join(' ')), '', ...detail.sort());
  writeFileSync(process.env.OUT!, out.join('\n'));
}, 60000);
