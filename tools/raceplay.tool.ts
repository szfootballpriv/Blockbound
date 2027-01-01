import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { mcc } from '../tests/unit/mccRig';
import type { Mod } from '../src/mcc/maps/raceKit';
import type { Tgttos } from '../src/mcc/games/tgttos';
import type { RaceBrain } from '../src/mcc/bots/raceBrain';

/** Eight bots race: when each was through, how often it fell and where. LEVEL, MAPS, N rounds, MOD. */
it('race', () => {
  const out: string[] = [], level = (process.env.LEVEL ?? 'hard') as 'hard', n = Number(process.env.N ?? 2);
  for (const map of (process.env.MAPS ?? 'cliffs').split(',')) {
    const times: number[] = [], where: string[] = [], lanes: Record<string, number[]> = {}; const big: string[] = []; let missed = 0, falls = 0, worst = 0, busy = 0, ticks = 0, count = 0, cworst = 0;
    for (let k = 0; k < n; k++) {
      const r = mcc(), a = r.join('a'); a.ask({ do: 'play', choice: r.choice({ game: 'tgttos', mode: 'race', map, rounds: 1, bots: true, level }) });
      (r.match() as Tgttos).force = (process.env.MOD as Mod) ?? 'none';
      let tc = performance.now(); for (let i = 0; i < 300 && r.match()?.phase !== 'play'; i++) { const a0 = performance.now(); r.run(1); if (r.match()?.phase === 'count') cworst = Math.max(cworst, performance.now() - a0); else tc = performance.now(); } count += performance.now() - tc; big.push(`[studied ${(r.match() as unknown as { ground: { chart: { of: { done: boolean; ways: Map<number, unknown> } } } }).ground.chart.of.done} ${(r.match() as unknown as { ground: { chart: { of: { ways: Map<number, unknown> } } } }).ground.chart.of.ways.size}]`);
      const m = r.match() as Tgttos, was = new Map<string, number>(), last = new Map<string, string>(), lane = new Map<string, number>();
      for (let t = 0; t < 4000 && m.phase === 'play'; t++) {
        for (const s of m.inIt) if (s.up && s.bot) { const p = r.server.players.get(s.id)!; if (p.onGround) last.set(s.id, `${Math.floor(p.x - m.ox)},${p.y.toFixed(1)},${Math.floor(p.z - m.oz)}`); }
        const t0 = performance.now(); r.run(1); const ms = performance.now() - t0; busy += ms; ticks++; if (ms > worst) worst = ms; if (ms > 25) big.push(`${t}:${ms.toFixed(0)}`);
        // (The one who only watches must not make it shorter.)
        for (const s of m.inIt) { if (!s.bot) continue; const q = m.raceOf(s); if (q.falls > (was.get(s.id) ?? 0)) { was.set(s.id, q.falls); falls++; where.push(last.get(s.id) ?? '?'); } const b = [...(r.hub as unknown as { bots: Map<string, { brain: RaceBrain }> }).bots.values()].find((o) => (o.brain as unknown as { seat: unknown }).seat === s); if (b) lane.set(s.id, (b.brain as unknown as { lane: number }).lane); }
      }
      for (const s of m.inIt) if (s.bot) { const q = m.raceOf(s); if (q.done === null) { missed++; { const b = [...(r.hub as unknown as { bots: Map<string, { brain: RaceBrain }> }).bots.values()].map((o) => o.brain as unknown as { seat: unknown; at: number; lane: number; lost: number; legs: { ahead?: { x: number; h: number; z: number; how: string }; reachable: boolean; path: unknown[]; banned: Set<string> } }).find((o) => o.seat === s)!, g = b.legs.ahead; const pp = r.server.players.get(s.id)!; where.push(`MISSED now ${(pp.x - m.ox).toFixed(1)},${pp.y.toFixed(1)},${(pp.z - m.oz).toFixed(1)} ground ${pp.onGround} up ${s.up} down ${s.down} wait ${(b as unknown as { wait: number }).wait} last ${last.get(s.id)} lane ${b.lane}/${b.at} lost ${b.lost} whole ${b.legs.reachable} path ${b.legs.path.length} banned ${b.legs.banned.size} next ${g ? `${g.how} ${g.x - m.ox},${g.h},${g.z - m.oz}` : '-'}`); } } else { times.push(q.done / 20); (lanes[lane.get(s.id)!] ??= []).push(q.done / 20); } }
    }
    times.sort((x, y) => x - y);
    out.push(`${map} ${level}: through ${times.length}, missed ${missed}, falls ${falls}, times ${times.map((t) => t.toFixed(0)).join(' ')}; by way ${Object.entries(lanes).map(([l, t]) => `${l}: ${t.map((x) => x.toFixed(0)).join(' ')}`).join(' | ')}; worst tick ${worst.toFixed(0)} ms, mean ${(busy / ticks).toFixed(2)}, count ${count.toFixed(0)}/${cworst.toFixed(0)} ms, over 25: ${big.slice(0, 14).join(' ')}`);
    const c = new Map<string, number>(); for (const w of where) c.set(w, (c.get(w) ?? 0) + 1);
    out.push('  ' + [...c].sort((x, y) => y[1] - x[1]).slice(0, 26).map(([w, k]) => `${k}x ${w}`).join('; '));
  }
  writeFileSync(process.env.OUT ?? '/dev/stdout', out.join('\n') + '\n');
}, 300000);
