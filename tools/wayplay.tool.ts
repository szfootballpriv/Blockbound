import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { mcc } from '../tests/unit/mccRig';
import { soon } from '../src/mcc/games/index';
import type { ParkourWarrior } from '../src/mcc/games/parkourWarrior';

/** How bots get on with a course: who is where when, falls and time by obstacle. MAP, LEVEL, SIDES=1 (all side ways), OUT. */
it('way play', () => {
  soon.clear();
  const map = process.env.MAP ?? 'ascent', level = (process.env.LEVEL ?? 'normal') as 'normal', out: string[] = [], t0 = performance.now(), g = mcc({ wait: 40 }), a = g.join('a');
  a.ask({ do: 'play', choice: g.choice({ game: 'parkour_warrior', mode: 'race', map, level }) }); g.run(2);
  const m = g.match() as ParkourWarrior; m.seats.splice(0, m.seats.length); m.add('mcc-bot-x', '[BOT] Extra', true); Object.defineProperty(m, 'people', { get: () => 1 });
  type Q = { client: { player: { id: string; name: string }; physics: { x: number; y: number; z: number; onGround: boolean } }; match: unknown; brain: { sides: boolean[]; end: number; legs: { jumps: number; plans: number; ahead?: { x: number; h: number; z: number; how: string } } } };
  const bots = () => [...(g.hub as unknown as { bots: Map<string, Q> }).bots.values()].filter((b) => b.match === m);
  const spent = new Map<string, { n: number; t: number; f: number; who: Set<string> }>(), was = new Map<string, { k: string; t: number; f: number }>(), fallsAt = new Map<string, number>();
  let worst = 0, ticks = 0, last = performance.now(), sum = 0;
  const key = (id: string) => { const r = m.runOf(m.seat(id)!); return r.side ? `side ${r.side.stage + 1}-${r.side.got + 1}` : r.at === 15 ? `end ${r.end ?? '?'}` : `main ${Math.floor(r.at / 3) + 1}-${(r.at % 3) + 1}`; };
  g.run(20 * 60 * 20, () => {
    const now = performance.now(), dt = now - last; last = now; if (m.phase === 'play' && m.played > 2) { worst = Math.max(worst, dt); sum += dt; ticks++; }
    if (now - t0 > 90000) { out.push('out of time'); return true; }
    if (m.phase === 'done' || m.closing) return true;
    if (m.phase !== 'play') return false;
    for (const b of bots()) {
      const id = b.client.player.id, s = m.seat(id)!; if (!s) continue;
      if (process.env.SIDES && m.played === 1) { b.brain.sides = [true, true, true, true, true]; b.brain.end = m.inIt.indexOf(s) % 3; }
      const k = s.up ? key(id) : 'through', w = was.get(id), r = m.runOf(s);
      if (!w) was.set(id, { k, t: m.played, f: r.falls });
      else { const q = spent.get(w.k) ?? { n: 0, t: 0, f: 0, who: new Set() }; spent.set(w.k, q); if (r.falls > w.f) { q.f += r.falls - w.f; w.f = r.falls; } if (w.k !== k) { q.n++; q.t += m.played - w.t; w.k = k; w.t = m.played; } }
      if (process.env.TRACE === k && m.played % 5 === 0 && m.played < 12000) { const p = b.client.physics, n = b.brain.legs.ahead, h = m.home(r).mark; out.push(`${m.played} ${s.name.slice(6)} ${(p.x - h.x).toFixed(1)},${(p.y - h.y).toFixed(1)},${(p.z - h.z).toFixed(1)} ${p.onGround ? 'G' : ' '} -> ${n ? `${n.how} ${(n.x + 0.5 - h.x).toFixed(0)},${(n.h - h.y).toFixed(1)},${(n.z + 0.5 - h.z).toFixed(0)}` : ''}`); }
    }
    return false;
  });
  void fallsAt;
  for (const s of m.standings()) { const r = m.runOf(s); out.push(` ${s.name.slice(6).padEnd(9)} ${String(s.score).padStart(3)} points, medals ${r.medals.join('')}, ${r.done ? `through after ${(r.done / 20).toFixed(0)}s by ${r.end}` : `at ${key(s.id)}`}, ${r.falls} falls`); }
  for (const [k, q] of [...spent].sort((x, y) => (x[0] < y[0] ? -1 : 1))) out.push(`  ${k.padEnd(9)} done ${q.n}, ${q.n ? (q.t / q.n / 20).toFixed(1) : '-'}s, ${q.f} falls${q.n && q.t / q.n > 500 ? '  SLOW' : ''}${!q.n ? '  NEVER' : ''}`);
  out.unshift(`${map} ${level}: ${m.phase} after ${(m.played / 20).toFixed(0)}s, ${((performance.now() - t0) / 1000).toFixed(0)}s of ours, a tick ${(sum / ticks).toFixed(1)} ms, longest ${worst.toFixed(0)}`);
  writeFileSync(process.env.OUT ?? '/dev/stdout', out.join('\n') + '\n');
}, 110000);
