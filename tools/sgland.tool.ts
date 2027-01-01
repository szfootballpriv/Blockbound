import { writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { PLANS } from '../src/mcc/maps';
import { drawn } from '../src/mcc/world';
import { MAP_COLOUR, MAP_RGB } from '../src/world/mapColors';

const blockColour = (id: number): readonly number[] => { const c = MAP_RGB[MAP_COLOUR[id]] as unknown; return typeof c === 'number' ? [c >> 16, (c >> 8) & 255, c & 255] : (c as number[]); };

/** Survival Games maps from above (LAND: which, SLICE: cut off over this height), as plain pictures. */
test('land', () => {
  for (const p of PLANS.filter((q) => q.game === 'survival_games' && (!process.env.LAND || process.env.LAND.split(',').includes(q.id)))) {
    const t0 = performance.now(), c = drawn(p), ms = Math.round(performance.now() - t0), N = 161, top = Number(process.env.SLICE ?? 255), rgb = Buffer.alloc(N * N * 3), high = new Int16Array(N * N);
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { let y = top; while (y > 30 && !c.at(x - 80, y, z - 80)) y--; high[z * N + x] = y; }
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const y = high[z * N + x], [r, g, b] = blockColour(c.at(x - 80, y, z - 80)), up = z ? high[(z - 1) * N + x] : y, k = (y > up ? 1.12 : y < up ? 0.82 : 1) * (0.7 + Math.min(0.5, Math.max(0, (y - 50) / 70)));
      rgb[(z * N + x) * 3] = Math.min(255, r * k); rgb[(z * N + x) * 3 + 1] = Math.min(255, g * k); rgb[(z * N + x) * 3 + 2] = Math.min(255, b * k);
    }
    const dot = (x: number, z: number, q: number[]) => { for (const [a, b] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]]) { const i = ((Math.floor(z) + 80 + b) * N + Math.floor(x) + 80 + a) * 3; if (i >= 0 && i < rgb.length) { rgb[i] = q[0]; rgb[i + 1] = q[1]; rgb[i + 2] = q[2]; } } };
    for (const m of c.marks.chest ?? []) dot(m.x, m.z, m.tag === '2' ? [255, 0, 255] : m.tag === '1' ? [255, 120, 0] : [255, 230, 0]);
    for (const m of c.marks.start ?? []) dot(m.x, m.z, [255, 0, 0]);
    for (const m of c.marks.drop ?? []) dot(m.x, m.z, [255, 255, 255]);
    for (const m of c.marks.table ?? []) dot(m.x, m.z, [0, 255, 255]);
    writeFileSync(`${process.env.OUT}/land-${p.id}.ppm`, Buffer.concat([Buffer.from(`P6 ${N} ${N} 255\n`), rgb]));
    writeFileSync(`${process.env.OUT}/land-${p.id}.txt`, `${p.id}: ${ms} ms, chests ${c.marks.chest?.length} (${[0, 1, 2].map((t) => c.marks.chest?.filter((m) => m.tag === String(t)).length)}), drops ${c.marks.drop?.length}, tables ${c.marks.table?.length}, starts ${c.marks.start?.map((m) => m.y).join(' ')}\n`);
  }
});
