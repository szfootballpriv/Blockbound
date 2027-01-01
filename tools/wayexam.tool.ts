import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { mcc } from '../tests/unit/mccRig';
import { soon } from '../src/mcc/games/index';
import { flood } from '../src/mcc/bots/legs';
import type { ParkourWarrior } from '../src/mcc/games/parkourWarrior';

/** Parkour Warrior: can every obstacle be done, by the ways bots know? MAP=ascent OUT=file */
it('exam', () => {
  soon.clear();
  const map = process.env.MAP ?? 'ascent', out: string[] = [], t0 = performance.now(), g = mcc({ bots: 0 }), a = g.join('a');
  a.ask({ do: 'play', choice: g.choice({ game: 'parkour_warrior', mode: 'race', map }) });
  g.run(400, () => g.match()?.phase === 'play');
  const m = g.match() as ParkourWarrior, p = m.places;
  out.push(`${map}: ${m.phase}, drawn ${Math.round(performance.now() - t0)} ms, checks ${p.checks.length} sides ${p.sides.length} ends ${p.ends.length} beats ${p.beats.length}, heights ${p.checks.map((c) => c.y).join(' ')}, hub x ${p.checks[15].x - m.ox} z ${p.checks[15].z - m.oz}, blocks ${[...m.canvas.chunks.values()].reduce((n, c) => n + c.filter(Boolean).length, 0)} sections, x ${m.canvas.min.x}..${m.canvas.max.x} z ${m.canvas.min.z}..${m.canvas.max.z}`);
  const seen = (from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }, low: number, what: string, tricky = false) => {
    const s = m.ground.under(from.x, from.y, from.z), t = m.ground.under(to.x, to.y, to.z);
    if (!s || !t) { out.push(`  ${what}: NO FLOOR ${!s ? 'here' : 'there'}`); return; }
    const far = flood(m.ground, s, 90, 14, (q) => q.h >= low), d = far.of(t);
    if (d === Infinity) { let best = 1e9, q = s; for (const o of far.spots) { const e = Math.hypot(o.x - t.x, o.z - t.z) + Math.abs(o.h - t.h); if (e < best) { best = e; q = o; } } out.push(`  ${what}${tricky ? ' (tricky)' : ''}: NO WAY, gets to ${q.x - Math.floor(from.x)},${q.h - s.h},${q.z - Math.floor(from.z)} of ${t.x - Math.floor(from.x)},${t.h - s.h},${t.z - Math.floor(from.z)}`); } else if (process.env.ALL) out.push(`  ${what}: ${d.toFixed(0)}`);
  };
  for (let i = 0; i < 15; i++) seen(p.checks[i], p.checks[i + 1], Number.parseFloat(p.checks[i].tag!), `main ${Math.floor(i / 3) + 1}-${i % 3 + 1}`);
  for (let i = 0; i < 5; i++) { seen(p.checks[i * 3], p.sides[i * 4], p.sides[i * 4].y - 5, `way out ${i + 1}`); for (let j = 0; j < 3; j++) seen(p.sides[i * 4 + j], p.sides[i * 4 + j + 1], Number.parseFloat(p.sides[i * 4 + j].tag!), `side ${i + 1}-${j + 1}`, m.tricky(i, j)); }
  // How far round everything is, in blocks along the ring.
  const along = (x: number, z: number) => { const a = x - m.ox, b = z - m.oz, r = Math.max(Math.abs(a), Math.abs(b)); return Math.round(b === r || (b > 0 && Math.abs(b) >= Math.abs(a)) ? 56 - a : a < 0 && Math.abs(a) >= Math.abs(b) ? 168 - b : b < 0 && Math.abs(b) >= Math.abs(a) ? 280 + a : 392 + b); };
  out.push(`  main at ${p.checks.map((c) => along(c.x, c.z)).join(' ')}; sides ${[0, 1, 2, 3, 4].map((i) => p.sides.slice(i * 4, i * 4 + 4).map((c) => along(c.x, c.z)).join(' ')).join(' | ')}; start ${along(m.marks('start')[0].x, m.marks('start')[0].z)}`);
  const [f] = m.marks('finish');
  for (let i = 0; i < 3; i++) seen(p.ends[i], f, Number.parseFloat(p.ends[i].tag!), `end ${i}`);
  writeFileSync(process.env.OUT ?? '/dev/stdout', out.join('\n') + '\n');
}, 110000);
