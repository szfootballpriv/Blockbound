import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { mcc } from '../tests/unit/mccRig';
import { findWay } from '../src/mcc/bots/ground';
import { Canvas } from '../src/mcc/maps/Canvas';
import { PLANS, planOf } from '../src/mcc/maps/index';
import type { Tgttos } from '../src/mcc/games/tgttos';

/** Every way across every race map: can the bots' feet get from each place of it to the next? And what it costs to draw. */
it('race maps', () => {
  const out: string[] = [], only = process.env.MAPS?.split(',');
  for (const plan of PLANS.filter((p) => p.game === 'tgttos' && (!only || only.includes(p.id)))) {
    const t0 = performance.now(); planOf(plan.id).draw(new Canvas()); const ms = performance.now() - t0;
    const r = mcc(), a = r.join('a'); a.ask({ do: 'play', choice: r.choice({ game: 'tgttos', mode: 'race', map: plan.id, rounds: 1, bots: false }) });
    a.ask({ do: 'begin' }); r.run(300, () => r.match()?.phase === 'play');
    const m = r.match() as Tgttos, c = new Canvas(); plan.draw(c);
    out.push(`== ${plan.id}: drawn in ${ms.toFixed(0)} ms, ${c.chunks.size} chunks, x ${c.min.x}..${c.max.x}, z ${c.min.z}..${c.max.z}, phase ${m.phase}`);
    const g = m.ground, name = (q: { x: number; y: number; z: number }) => `${Math.floor(q.x - m.ox)},${q.y},${Math.floor(q.z - m.oz)}`;
    for (const s of m.places.start) if (!g.under(s.x, s.y, s.z)) out.push(`  start ${name(s)}: nothing to stand on`);
    m.places.lanes.forEach((l, i) => {
      let t1 = performance.now(), steps = 0, cost = 0;
      const all = [m.places.start[i % 8], ...l, { ...m.places.hens[2], y: m.places.hens[2].y - 1, z: m.places.hens[2].z + 1.5 }], bad: string[] = [];
      for (let k = 0; k + 1 < all.length; k++) {
        const from = all[k], to = all[k + 1], tag = ('tag' in from ? from.tag : '') ?? '';
        let s = g.under(from.x, from.y, from.z);
        if (!s) { bad.push(`no floor at ${name(from)}`); continue; }
        if (tag.startsWith('cut')) { const n = Number(tag.slice(4)); s = g.under(from.x, from.y, from.z - n - 1) ?? s; for (let d = 1; d <= n; d++) for (const h of [0, 1]) r.server.setQuietly(Math.floor(from.x), from.y + h, Math.floor(from.z) - d, 0); }
        if (tag.startsWith('pad')) { const q = m.places.pads.find((o) => o.zone.of === Number(tag.slice(4))); if (!q) { bad.push(`no pad ${tag}`); continue; } s = g.under(q.to.x, q.to.y, q.to.z); if (!s) { bad.push(`nothing where pad ${tag} throws`); continue; } }
        const w = findWay(g, s, to, { drop: 16, most: 9000, avoid: (q) => m.places.pits.some((p) => q.x >= p.x0 && q.x <= p.x1 && q.z >= p.z0 && q.z <= p.z1 && q.h >= p.y0 && q.h <= p.y1 + 1), ...(m.info_.wool ? { toll: 4.2, blocks: 60, build: (x, y, z) => m.mayPlace(x, y, z) } : {}) }, 1.3);
        const e = w.steps[w.steps.length - 1];
        steps += w.steps.length;
        for (let j = 1; j < w.steps.length; j++) cost += Math.hypot(w.steps[j].x - w.steps[j - 1].x, w.steps[j].z - w.steps[j - 1].z);
        if (!w.whole) bad.push(`${name(from)} -> ${name(to)}: gets to ${e.x - m.ox},${e.h},${e.z - m.oz}`);
        else if (process.env.WAYS) bad.push(`${name(from)} -> ${name(to)}: ${w.steps.map((q) => `${q.how[0]}${q.x - m.ox},${q.h},${q.z - m.oz}`).join(' ')}`);
      }
      out.push(`  way ${i}: ${l.length} places, ${steps} steps, ${cost.toFixed(0)} long, ${(performance.now() - t1).toFixed(0)} ms${bad.length ? '\n    ' + bad.join('\n    ') : ', whole'}`);
    });
  }
  writeFileSync(process.env.OUT ?? '/dev/stdout', out.join('\n') + '\n');
}, 110000);
