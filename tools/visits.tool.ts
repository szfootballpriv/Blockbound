import { writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { OverworldGenerator } from '../src/world/gen/OverworldGenerator';
import { CURRENT_GENERATOR } from '../src/world/gen/TerrainGenerator';
import * as B from '../src/world/blocks';
/** Places for the browser tests to visit in the newest land: villages, dungeons with a chest, trials with a vault. SEED, OUT. */
test('visits', () => {
  const g = new OverworldGenerator(Number(process.env.SEED ?? 1234), Number(process.env.GEN ?? CURRENT_GENERATOR)), s = g.structures!, out: string[] = [];
  const find = (name: string, R: number, want: number, ok: (p: NonNullable<ReturnType<NonNullable<ReturnType<typeof s.fields>>['find']>>) => boolean) => {
    const f = s.fields(name)!; let n = 0;
    for (let r = 0; r <= R && n < want; r++) for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x += Math.abs(z) === r ? 1 : Math.max(1, 2 * r)) { const p = f.find(x, z); if (p && n < want && ok(p)) n++; }
  };
  find('village', 5, 3, (p) => { out.push(`village ${p.variant} heart ${p.heart} box ${JSON.stringify(p.box)}`); return true; });
  const look = (name: string) => (p: { box: { x0: number; x1: number; z0: number; z1: number }; heart: readonly number[] }) => {
    const l: string[] = [];
    for (let z = p.box.z0 >> 4; z <= p.box.z1 >> 4; z++) for (let x = p.box.x0 >> 4; x <= p.box.x1 >> 4; x++) {
      const c = g.generate(x, z), at = (X: number, y: number, Z: number) => c.sections[(y >> 4) + 4]?.[(y & 15) << 8 | (Z & 15) << 4 | (X & 15)] ?? 0;
      for (const e of c.left?.blockEntities ?? []) l.push(`${e.type}${'mob' in e ? ':' + String(e.mob) : ''}${e.type === 'data' ? ':' + e.data.kind + ':' + ('mob' in e.data ? String(e.data.mob) : '') : ''} ${e.x},${e.y},${e.z} open ${[[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => ((e.x + a) >> 4) === x && ((e.z + b) >> 4) === z && !at(e.x + a, e.y, e.z + b)).join('/')}`);
      void B;
    }
    out.push(`${name} heart ${p.heart}\n  ${l.filter((t) => /spawner|chest|trial|vault/.test(t)).join('\n  ')}`); return true;
  };
  find('dungeon', 14, 5, look('dungeon')); find('trial_chambers', 6, 1, look('trial'));
  writeFileSync(process.env.OUT ?? 'visits.txt', out.join('\n'));
}, 60_000);
