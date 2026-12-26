import { writeFileSync } from 'node:fs';
import { test } from 'vitest';
import * as B from '../src/world/blocks';
import { MIN_Y } from '../src/world/constants';
import { OverworldGenerator } from '../src/world/gen/OverworldGenerator';
/** One abandoned camp of each land, with its fire and the middle of its tent: "name:fire:tent". OUT, SEED. */
test('campspots', () => {
  const g = new OverworldGenerator(Number(process.env.SEED ?? 2026), 6), m = new Map<string, string>(), s = g.structures!.fields('abandoned_camp')!;
  for (let r = 0; r < 9; r++) for (let x = -r; x <= r; x++) for (let z = -r; z <= r; z++) if (Math.max(Math.abs(x), Math.abs(z)) === r) {
    const p = s.find(x, z);
    if (!p || m.has(p.variant!)) continue;
    let fire = '', n = 0; const t = [0, 0, 0];
    for (let cz = p.box.z0 >> 4; cz <= p.box.z1 >> 4; cz++) for (let cx = p.box.x0 >> 4; cx <= p.box.x1 >> 4; cx++) g.generate(cx, cz).sections.forEach((sec, i) => sec?.forEach((id, k) => {
      const at = [cx * 16 + (k & 15), MIN_Y + i * 16 + (k >> 8), cz * 16 + (k >> 4 & 15)];
      if (B.CAMPFIRE_STATE[id]) fire = at.join(',');
      if (/wool_stairs/.test(B.BLOCKS[id].name)) { n++; at.forEach((v, j) => { t[j] += v; }); }
    }));
    m.set(p.variant!, `${fire}:${t.map((v) => (v / n).toFixed(1)).join(',')}`);
  }
  writeFileSync(process.env.OUT ?? 'camps.txt', [...m].map(([k, v]) => `${k}:${v}`).join(';'));
}, 300_000);
