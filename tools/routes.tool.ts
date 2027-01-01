import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { mcc } from '../tests/unit/mccRig';
import type { ParkourTag } from '../src/mcc/games/parkourTag';
import { Legs, flood, type Spot } from '../src/mcc/bots/legs';
/** Random routes over a map with a bot that makes no mistakes on purpose: how fast, and which jumps go wrong. */
it('z', () => {
  const map = process.env.MAPS!, out: string[] = [], g = mcc({ wait: 40 }), a = g.join('a');
  a.ask({ do: 'play', choice: g.choice({ game: 'parkour_tag', mode: '4v4', map, rounds: 4, level: 'hard' } as never) }); g.run(60);
  const m = g.match() as ParkourTag; g.run(20 * 40, () => m.phase === 'play');
  const G = m.arena, [c] = m.marks('centre').filter((q) => q.of === 0), seat = m.inIt.find((s) => s.bot && !m.isHunter(s) && m.arenaOf(s) === 0)!, bots = (g.hub as unknown as { bots: Map<string, { brain: { play: (me: never) => void } }> }).bots;
  for (const s of m.inIt) { const b = bots.get(s.id); if (b) b.brain.play = () => {}; }
  Object.defineProperty(m, 'timer', { get: () => 600, set: () => {} });
  const p = m.body(seat)!, legs = new Legs(G, 0); legs.bounds = 1; let goal: Spot = null!, state = '';
  bots.get(seat.id)!.brain.play = (me: never) => { if (!goal) return; (me as { input: { releaseAll(): void } }).input.releaseAll(); state = legs.go(me, { x: goal.x + 0.5, y: goal.h, z: goal.z + 0.5 }, { drop: 12, most: 2500 }, 0.6); };
  let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const rel = (s: { x: number; h: number; z: number }) => `${s.x - Math.floor(c.x)},${s.h},${s.z - Math.floor(c.z)}`;
  const miss: string[] = [];
  const q = legs as unknown as { path: (Spot & { how: string })[]; at: number; flight: { x: number; y: number; z: number } | null; run: unknown }, fails = new Map<string, number>(), hows = { jump: [0, 0], hop: [0, 0], walk: [0, 0] } as Record<string, [number, number]>;
  let lastY = 0, units = 0, ticks = 0, trips = 0, lost = 0, runups = 0, was: { how: string; to: Spot; from: Spot; f: { x: number; y: number; z: number } } | null = null; const slow: string[] = [], t0 = performance.now();
  while (performance.now() - t0 < 16_000 && trips < 110) {
    const here = G.under(p.x, p.y, p.z); if (!here) { m.server.teleport(p, c.x, c.y, c.z - 6, 0); g.run(20); continue; }
    const all = ((f) => f.spots.filter((s) => s.kind === 'floor' && f.of(s) > 8).map((spot) => ({ spot, far: f.of(spot) })))(flood(G, here, 70, 12)), to = all[Math.floor(rnd() * all.length)]; if (!to) break;
    goal = to.spot; state = 'going'; let n = 0, r = false; const plan = legs.plans, line: string[] = [];
    g.run(400, () => {
      n++; p.stats.food = 20; const s = q.path[q.at], f = q.flight; if (q.run && !r) runups++; r = !!q.run;
      line.push(`${(p.x - c.x + 0.5).toFixed(2)},${p.y.toFixed(2)},${(p.z - c.z + 0.5).toFixed(2)}${p.onGround ? ' G' : ''} ${f ? 'air ' : ''}${s ? `${s.how} ${rel(s)}` : '-'}`);
      if (was && f !== was.f) { const w = was, ok = Math.abs(lastY - w.f.y) < 0.7; const h = hows[w.how] ??= [0, 0]; h[0]++; if (!ok) { h[1]++; const k = `${w.how} ${w.from ? rel(w.from) : '?'} > ${rel(w.to)}`; if (w.how === 'jump') line.push(`MISS ${k} aim ${(w.f.x - c.x + 0.5).toFixed(1)},${w.f.y},${(w.f.z - c.z + 0.5).toFixed(1)} came down at y ${lastY.toFixed(1)}`); if (w.how === 'jump' && miss.length < 5) miss.push(line.slice(-28).join('\n')); fails.set(k, (fails.get(k) ?? 0) + 1); } was = null; }
      if (f && !was && s) was = { how: s.how, to: s, from: q.path[q.at - 1], f };
      lastY = p.y;
      return state === 'there';
    });
    trips++; ticks += n; units += to.far; if (n >= 400) lost++; if (n >= 400 || n > to.far * 3.6 * 1.9 + 15) slow.push(`${rel(here)} > ${rel(to.spot)} far ${to.far.toFixed(0)}: ${n} ticks, plans ${legs.plans - plan}${process.env.SHOW ? `\n${line.filter((o, i) => i % 5 === 0 || /MISS/.test(o)).slice(0, 40).join('\n')}` : ''}`);
  }
  out.push(`${map}: ${trips} trips, ${(ticks / units).toFixed(2)} ticks per unit (3.6 is a sprint), never there ${lost}, slow ${slow.length}, run-ups ${runups}; ${Object.entries(hows).map(([k, [n, f]]) => `${k} ${n} (${f} missed)`).join(', ')}`, ...[...fails].sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, n]) => `   miss ${n}x ${k}`), ...slow.slice(0, 5).map((s) => `   slow ${s}`));
  if (process.env.MISS) writeFileSync(process.env.MISS, miss.join('\n\n'));
  writeFileSync(process.env.OUT!, out.join('\n') + '\n');
}, 60_000);
