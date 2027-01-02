import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { mcc } from '../tests/unit/mccRig';
import type { ParkourTag } from '../src/mcc/games/parkourTag';
import type { Seat } from '../src/mcc/match';
import { Ways } from '../src/bot/study';

/** How rounds of Parkour Tag go: how much everybody moves, how long they stand about, where, and who tags whom. MAP, LEVEL, WHO (none, hunter, runner: a person who only stands there), R. */
it('tag play', () => {
  const map = process.env.MAP ?? 'rooftops', level = (process.env.LEVEL ?? 'normal') as 'normal', who = process.env.WHO ?? 'none', out: string[] = [], t0 = performance.now();
  // HUNTS, RUNS: everybody goes about it in this one way.
  const pick = Ways.prototype.pick; Ways.prototype.pick = function (this: Ways<string>, ...a) { const to = this.all.includes('after') ? process.env.HUNTS : this.all.includes('laps') ? process.env.RUNS : undefined; return to ? (this.now = to) : pick.apply(this, a as never); } as never;
  const g = mcc({ wait: 40 }), a = g.join('a');
  a.ask({ do: 'play', choice: g.choice({ game: 'parkour_tag', mode: '4v4', map, rounds: Number(process.env.R ?? 3), level } as never) });
  g.run(2);
  const m = g.match() as ParkourTag;
  if (who === 'none') { m.seats.splice(0, m.seats.length); m.add('mcc-bot-x', '[BOT] Extra', true); Object.defineProperty(m, 'people', { get: () => 1 }); }
  interface T { dist: number; ticks: number; still: number; stillest: number; cells: Set<string>; corner: number; mate: number; mates: number; x: number; y: number; z: number; ax: number; ay: number; az: number; role: string; tags: number; lasted: number }
  const trace = new Map<Seat, string[]>(), caught: string[] = [];
  const why = new Map<string, number>(), how = new Map<string, { n: number; d: number; slow: number }>();
  let round = 0, ticks = 0, worst = 0, last = performance.now(), firsts: string[] = [];
  const now = new Map<Seat, T>(), sum: Record<string, T[]> = { runner: [], hunter: [] };
  const close = () => { for (const [s, t] of now) if (t.ticks > 20) { t.tags = s.kills - t.tags; sum[t.role].push(t); } now.clear(); };
  g.run(20 * 60 * 20, () => {
    const at = performance.now(); if (m.phase === 'play') { ticks++; worst = Math.max(worst, at - last); } last = at;
    if (who === 'hunter' && m.choosing && m.hunters.get(m.seat('a')!.team) !== m.seat('a')) m.volunteer(m.seat('a')!);
    if (m.phase === 'done' || m.closing || at - t0 > 80_000) return true;
    if (m.phase !== 'play') { if (now.size) close(); return false; }
    if (round !== m.round) { round = m.round; firsts.push(`round ${round}: ${m.sidesOf().map((t) => `${m.hunters.get(t)?.name} for ${t}`).join(', ')}`); }
    for (const s of m.inIt) {
      if (process.env.LAST && s.bot && !m.isHunter(s)) {
        const h = m.against(s)[0], q = m.body(s), hq = h && m.body(h), b = (g.hub as unknown as { bots: Map<string, { brain: unknown }> }).bots.get(s.id)?.brain as { legs: { path: { how: string }[]; at: number; run: unknown; flight: unknown }; goal: { x: number; z: number; h: number } | null; chased: boolean; safe: Map<number, unknown> | null; known: Map<string, { tick: number }> } | undefined, l = trace.get(s) ?? [];
        if (q && s.up && hq && b) { l.push(`${m.played} d=${Math.hypot(q.x - hq.x, q.y - hq.y, q.z - hq.z).toFixed(1)} me ${(q.x - m.ox).toFixed(1)},${q.y.toFixed(1)},${(q.z - m.oz).toFixed(1)} h ${(hq.x - m.ox).toFixed(1)},${hq.y.toFixed(1)},${(hq.z - m.oz).toFixed(1)} ${b.chased ? 'CHASED' : 'lap'} safe ${b.safe?.size ?? '-'} ${b.known.size ? 'knows' : 'blind'} ${b.goal ? `to ${b.goal.x - m.ox},${b.goal.h},${b.goal.z - m.oz}` : 'nowhere'} ${b.legs.flight ? 'air' : b.legs.run ? 'runup' : b.legs.path[b.legs.at]?.how}`); if (l.length > 60) l.shift(); trace.set(s, l); }
        else if (!s.up && l.length) { if (caught.length < 6) caught.push(`-- ${s.name}\n${l.filter((_, i) => i % 6 === 0 || i === l.length - 1).join('\n')}`); trace.delete(s); }
      }
      const p = m.body(s); if (!p || !s.up || s.id === 'a') continue;
      const role = m.isHunter(s) ? 'hunter' : 'runner', [c] = m.marks('centre').filter((q) => q.of === m.arenaOf(s));
      let t = now.get(s);
      if (!t) now.set(s, t = { dist: 0, ticks: 0, still: 0, stillest: 0, cells: new Set(), corner: 0, mate: 0, mates: 0, x: p.x, y: p.y, z: p.z, ax: p.x, ay: p.y, az: p.z, role, tags: s.kills, lasted: 0 });
      { const b = (g.hub as unknown as { bots: Map<string, { brain: unknown }> }).bots.get(s.id)!.brain as { legs: unknown; goal: unknown; chased: boolean }, l = b.legs as { path: { how: string }[]; at: number; run: unknown; flight: unknown; pause: number }, v = Math.hypot(p.x - t.x, p.z - t.z) * 20;
        const k = `${role} ${role === 'runner' && !b.goal ? 'no goal' : l.flight ? 'flight' : l.run ? 'run-up' : l.path[l.at]?.how ?? 'no path'}`, o = how.get(k) ?? { n: 0, d: 0, slow: 0 }; o.n++; o.d += v; if (v < 4) o.slow++; how.set(k, o); }
      t.dist += Math.hypot(p.x - t.x, p.z - t.z); t.x = p.x; t.y = p.y; t.z = p.z; t.ticks++;
      if (Math.hypot(p.x - t.ax, p.y - t.ay, p.z - t.az) > 1.5) { t.ax = p.x; t.ay = p.y; t.az = p.z; t.still = 0; } else { t.stillest = Math.max(t.stillest, ++t.still); if (t.still >= 25) { const b = (g.hub as unknown as { bots: Map<string, { brain: { legs: Record<string, never>; goal: unknown; chased: boolean } }> }).bots.get(s.id)!.brain, l = b.legs as unknown as { path: { how: string; x: number; z: number; h: number }[]; at: number; run: unknown; flight: unknown; tries: number }, n = l.path[l.at], w = `${role} ${!b.goal && role === 'runner' ? 'no goal' : l.flight ? 'flight' : l.run ? `run-up ${l.tries}` : n ? n.how : 'no path'}`; why.set(w, (why.get(w) ?? 0) + 1); if (t.still >= 40 && t.still % 10 === 0 && firsts.length < 60) { const gl = b.goal as { x: number; z: number; h: number } | null; firsts.push(`${m.round} ${m.played} ${s.name} ${w} at ${(p.x - c.x).toFixed(2)},${p.y.toFixed(2)},${(p.z - c.z).toFixed(2)} v ${p.vx?.toFixed(2)},${p.vz?.toFixed(2)} goal ${gl ? `${gl.x - c.x},${gl.h},${gl.z - c.z}` : '-'} next ${n ? `${n.x - c.x},${n.h},${n.z - c.z}` : '-'} (${l.at}/${l.path.length}) chased ${b.chased}`); } } }
      t.cells.add(`${Math.floor((p.x - c.x) / 5)},${Math.floor((p.z - c.z) / 5)}`);
      if (Math.abs(p.x - c.x) > 9 && Math.abs(p.z - c.z) > 9) t.corner++;
      if (role === 'runner') for (const o of m.runners(s.team)) if (o !== s && o.up) { const q = m.body(o); if (q) { t.mate += Math.hypot(q.x - p.x, q.z - p.z); t.mates++; } }
    }
    return false;
  });
  close();
  const avg = (l: number[]) => (l.length ? l.reduce((x, y) => x + y, 0) / l.length : 0);
  for (const r of ['runner', 'hunter']) { const l = sum[r]; out.push(`  ${r}s (${l.length}): ${avg(l.map((t) => t.dist / t.ticks * 20)).toFixed(1)} blocks/s, longest stand ${avg(l.map((t) => t.stillest / 20)).toFixed(1)}s (worst ${Math.max(0, ...l.map((t) => t.stillest / 20)).toFixed(0)}s), ${avg(l.map((t) => t.cells.size / (t.ticks / 200))).toFixed(1)} places/10s, in corners ${(100 * avg(l.map((t) => t.corner / t.ticks))).toFixed(0)}%${r === 'runner' ? `, mates ${avg(l.filter((t) => t.mates).map((t) => t.mate / t.mates)).toFixed(0)} apart, lasted ${avg(l.map((t) => t.ticks / 20)).toFixed(0)}s` : `, ${avg(l.map((t) => t.tags)).toFixed(1)} tags each`}`); }
  writeFileSync(process.env.OUT ?? 'tag.txt', `${map} ${level} person ${who}: longest tick ${worst.toFixed(0)} ms\n${out.join('\n')}\n${(() => { const all = { runner: 0, hunter: 0 } as Record<string, number>; for (const [k, o] of how) all[k.split(' ')[0]] += o.n; return [...how].sort((a, b) => b[1].n - a[1].n).map(([k, o]) => `    ${k.padEnd(16)} ${(100 * o.n / all[k.split(' ')[0]]).toFixed(0).padStart(3)}% of the time, ${(o.d / o.n).toFixed(1)} blocks/s, slow ${(100 * o.slow / o.n).toFixed(0)}%`).join('\n'); })()}\n${process.env.LAST ? `${caught.join('\n')}\n` : ''}${process.env.WHY ? `${firsts.join('\n')}\n${[...why].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k}: ${(n / 20).toFixed(1)}s`).join(', ')}\n` : ''}`);
}, 100_000);
