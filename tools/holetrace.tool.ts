import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { mcc } from '../tests/unit/mccRig';
import type { HoleWall } from '../src/mcc/games/holeWall';
import { placeAt, sideAt } from '../src/world/gliding';
it('trace', () => {
  const out: string[] = [], g = mcc(), a = g.join('a');
  a.ask({ do: 'play', choice: g.choice({ game: 'hole_in_the_wall', mode: 'solo', map: 'arcade', rounds: 1, level: 'expert', bots: true } as never) });
  const m = g.match() as HoleWall; g.run(900, () => m.phase === 'play');
  const bots = m.inIt.filter((s) => s.id !== 'a'), f = m.field;
  let shown = 0;
  while (m.phase === 'play' && m.played < 260) {
    g.run(1);
    for (const w of f.all) if (w.id > shown) { shown = w.id; out.push(`t${m.tick} wall ${w.id} side ${w.side} way ${w.way.map((v) => Math.round(v * 10) / 10).join(',')}\n` + [...w.rows].reverse().map((r) => Array.from({ length: 19 }, (_, i) => (r >> i & 1 ? '#' : '.')).join('')).join('\n')); }
    if (m.tick % 3 === 0) out.push(`t${m.tick} ${f.all.map((w) => `w${w.id}@${placeAt(w, m.tick)?.toFixed(1)}/${sideAt(w, m.tick)}`).join(' ')} :: ` + bots.map((s) => { const p = m.body(s); return p ? `${(p.x - f.x).toFixed(1)},${(p.y - f.y).toFixed(1)},${(p.z - f.z).toFixed(1)}${s.up ? '' : 'X'}` : '-'; }).join('  '));
  }
  writeFileSync(process.env.OUT!, out.join('\n'));
}, 60000);
