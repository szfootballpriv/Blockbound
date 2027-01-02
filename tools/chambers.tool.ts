import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { CURRENT_GENERATOR, OverworldGenerator } from '../src/world/gen/TerrainGenerator';
import { seedFromString } from '../src/world/gen/random';
import type { Placed } from '../src/world/gen/structures/index';
import * as B from '../src/world/blocks';

/** What trial chambers come to: size, pieces, spawners, vaults and the rest, for SEEDS worlds, FROM generator version. OUT. */
it('counts', () => {
  const out: string[] = [], all: Record<string, number>[] = [], version = Number(process.env.FROM ?? 7);
  for (let seed = 1; seed <= Number(process.env.SEEDS ?? 3); seed++) {
    const t0 = performance.now(), g = new OverworldGenerator(seed * 7919, version), f = g.structures!.fields('trial_chambers')!, found: Placed[] = [];
    for (let rz = -1; rz < 1; rz++) for (let rx = -1; rx < 1; rx++) { const p = f.find(rx, rz); if (p) found.push(p); }
    const t1 = performance.now();
    for (const p of found) {
      const n: Record<string, number> = { parts: p.parts.length, x: p.box.x1 - p.box.x0 + 1, y: p.box.y1 - p.box.y0 + 1, z: p.box.z1 - p.box.z0 + 1 }, add = (k: string) => { n[k] = (n[k] ?? 0) + 1; };
      let ms = 0;
      for (let z = p.box.z0 >> 4; z <= p.box.z1 >> 4; z++) for (let x = p.box.x0 >> 4; x <= p.box.x1 >> 4; x++) {
        const t = performance.now(), c = g.generate(x, z); ms += performance.now() - t;
        for (const e of c.left?.blockEntities ?? []) {
          const sec = c.sections[(e.y + 64) >> 4], id = sec?.[((e.y + 64) & 15) << 8 | (e.z & 15) << 4 | e.x & 15] ?? 0;
          if (e.y < p.box.y0 || e.y > p.box.y1) continue;
          if (e.type === 'data' && e.data.kind === 'trial') { add('spawners'); if (e.data.mob === 'breeze') add('breeze'); } else if (e.type === 'data' && e.data.kind === 'vault') add((B.ST_STATE[id] as { ominous?: boolean })?.ominous ? 'ominous' : 'vaults'); else if (e.type === 'data' && e.data.kind === 'pot') add('pots'); else if (e.type === 'chest') add(/dispenser/.test(B.BLOCKS[id].name) ? 'dispensers' : /barrel/.test(B.BLOCKS[id].name) ? 'barrels' : 'chests');
        }
      }
      n.ms = Math.round(ms); all.push(n); out.push(`${seed} at ${p.heart}: ${JSON.stringify(n)}`);
    }
    out.push(`  planned in ${(t1 - t0).toFixed(0)} ms`);
  }
  for (const k of ['parts', 'x', 'y', 'z', 'spawners', 'breeze', 'vaults', 'ominous', 'chests', 'barrels', 'pots', 'dispensers']) { const v = all.map((n) => n[k] ?? 0).sort((a, b) => a - b); out.push(`${k}: ${v[0]} .. ${v[v.length >> 1]} .. ${v[v.length - 1]}`); }
  writeFileSync(process.env.OUT ?? '/dev/stdout', out.join('\n') + '\n');
}, 600000);

/** The pieces of the chambers nearest to the middle of world WORLD (a seed as it is typed in), for a look in the browser. PLACES: where to write them. */
it('places', () => {
  if (!process.env.PLACES) return;
  const g = new OverworldGenerator(seedFromString(process.env.WORLD ?? 'hand'), CURRENT_GENERATOR), f = g.structures!.fields('trial_chambers')!, found: Placed[] = [];
  for (let rz = -2; rz < 2; rz++) for (let rx = -2; rx < 2; rx++) { const p = f.find(rx, rz); if (p) found.push(p); }
  found.sort((a, b) => Math.hypot(a.heart[0], a.heart[2]) - Math.hypot(b.heart[0], b.heart[2]));
  writeFileSync(process.env.PLACES, JSON.stringify(found.slice(0, 4).map((p) => ({ heart: p.heart, parts: p.parts.map((q) => ({ name: q.name, box: q.box })) }))));
}, 60000);
