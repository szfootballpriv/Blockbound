import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { mcc } from '../tests/unit/mccRig';
import type { MccMatch } from '../src/mcc/match';
import type { BotClient } from '../src/bot/BotClient';

/** How fast bots get about in the games of finding things: their speed while on the way somewhere with nobody near, and what they lose time with. GAME, KIND, MAP, LEVEL, SECS (of play), OUT. */
it('pace', () => {
  const game = process.env.GAME ?? 'survival_games', g = mcc({ wait: 40 }), a = g.join('a'), secs = Number(process.env.SECS ?? 240);
  a.ask({ do: 'play', choice: g.choice({ game, mode: process.env.KIND ?? 'squads', map: process.env.MAP ?? 'crossroads', rounds: 1, level: process.env.LEVEL ?? 'hard' } as never) });
  g.run(2);
  const m = g.match() as MccMatch & { played: number };
  type Inside = { job: { kind: string; why?: string } | null; legs: { path: { how: string }[]; at: number; search: unknown; plans: number; bounced: number }; order?: unknown };
  const was = new Map<string, { x: number; z: number }>(), by = new Map<string, { n: number; d: number }>(), why = new Map<string, { n: number; d: number }>(), lost = new Map<string, number>(), best: number[] = [];
  const run = new Map<string, { x: number; z: number; t: number }[]>(); let n = 0, dist = 0, sprint = 0, food = 0, idle = 0, all = 0, hungry = 0;
  const t0 = performance.now(); let fell = 0;
  // What thinking costs, and what the body costs.
  let think = 0, whole = 0, turns = 0;
  const timed = new WeakSet<BotClient>(), time = () => { for (const b of g.hub.botsOf(m) as BotClient[]) { if (timed.has(b)) continue; timed.add(b); const r = (b as never as { brain: { play(me: BotClient): void } }).brain, play = r.play.bind(r), tick = b.tick.bind(b); r.play = (me) => { const t = performance.now(); play(me); think += performance.now() - t; }; b.tick = () => { const t = performance.now(); tick(); whole += performance.now() - t; turns++; }; } };
  const add = (l: Map<string, { n: number; d: number }>, k: string, d: number) => { const o = l.get(k) ?? { n: 0, d: 0 }; o.n++; o.d += d; l.set(k, o); };
  const up = new Set<string>();
  g.run(20 * 60 * 20, () => {
    if (m.phase !== 'play') return m.phase === 'done' || m.closing;
    time();
    for (const b of g.hub.botsOf(m) as BotClient[]) {
      const s = m.seat(b.player.id), id = b.player.id, p = b.physics, r = (b as never as { brain: Inside }).brain;
      if (!s?.up) { if (up.delete(id) && p.y < 62) fell++; was.delete(id); run.delete(id); continue; }
      up.add(id); all++;
      const w = was.get(id); was.set(id, { x: p.x, z: p.z });
      if (!w) continue;
      const d = Math.hypot(p.x - w.x, p.z - w.z), foe = b.foes().some((f) => Math.hypot(f.x - p.x, f.z - p.z) < 12);
      if (d > 2) continue;
      if (foe) { run.delete(id); continue; }
      if (!r.job) { idle++; run.delete(id); continue; }
      const l0 = r.legs as never as { flow: { hops: boolean } | null; dull: number; path: { h: number; kind: string; how: string }[]; at: number }, f0 = l0.flow, idle0 = (r.legs as never as { asked: number }).asked !== b.ticks, how = idle0 ? `legs not asked${b.interaction.eating !== null ? ' eating' : ''}${(r as never as { open: unknown }).open ? ' chest open' : ''}` : b.interaction.eating !== null ? 'eating' : `${r.legs.search ? 'thinking' : r.legs.path[r.legs.at]?.how ?? 'none'}${p.inWater ? ' in water' : ''}${f0 ? (f0.hops ? ' (in jumps)' : ' (run)') : l0.path.length - l0.at < 3 ? ' (last steps)' : b.ticks < l0.dull ? ' (no run found)' : ''}${p.horizontalCollision ? ' bumped' : ''}`;
      n++; dist += d; if (b.input.sprint) sprint++; food += b.player.stats.food; if (b.player.stats.food <= 6) hungry++;
      add(by, how, d); add(why, `${r.job.kind}${r.job.why ? ` ${r.job.why}` : ''}`, d);
      if (d < 0.02) lost.set(`${r.job.kind} ${r.job.why ?? ''} ${how}`, (lost.get(`${r.job.kind} ${r.job.why ?? ''} ${how}`) ?? 0) + 1);
      const l = run.get(id) ?? []; l.push({ x: p.x, z: p.z, t: m.played }); run.set(id, l);
      if (l.length > 60) { const o = l.shift()!; if (m.played - o.t === 60) best.push(Math.hypot(p.x - o.x, p.z - o.z) / 3); }
    }
    return m.played > secs * 20 || performance.now() - t0 > 70_000;
  });
  best.sort((x, y) => x - y);
  const q = (f: number) => best[Math.floor(f * (best.length - 1))]?.toFixed(1), rate = (l: Map<string, { n: number; d: number }>) => [...l].sort((x, y) => y[1].n - x[1].n).map(([k, o]) => `${k} ${(100 * o.n / n).toFixed(0)}% at ${(20 * o.d / o.n).toFixed(1)}`).join(', ');
  writeFileSync(process.env.OUT ?? 'pace.txt', [`${game} ${m.map} ${process.env.LEVEL ?? 'hard'}: ${(m.played / 20).toFixed(0)}s, on the way ${(100 * n / all).toFixed(0)}% of the time, without a job ${(100 * idle / all).toFixed(0)}%`,
    `${(20 * dist / n).toFixed(2)} blocks/s on the way; runs held ${(100 * sprint / n).toFixed(0)}%, food ${(food / n).toFixed(1)}, too hungry ${(100 * hungry / n).toFixed(0)}%, fell to their death ${fell}`, `as the crow flies over 3 s: p10 ${q(0.1)}, p50 ${q(0.5)}, p90 ${q(0.9)}, p99 ${q(0.99)}`,
    `costs most against a steady 6 blocks/s (in blocks/s): ${[...by].map(([k, o]) => [k, (6 - 20 * o.d / o.n) * o.n / n] as const).sort((x, y) => y[1] - x[1]).slice(0, 16).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ')}`,
    `by step: ${rate(by).split(', ').slice(0, 18).join(', ')}`, `by errand: ${rate(why)}`, `a turn of a bot: ${(1000 * whole / turns).toFixed(0)} µs, ${(1000 * think / turns).toFixed(0)} of it thinking; all bots ${(whole / turns * g.hub.botsOf(m).length).toFixed(2)} ms a tick`, `standing still: ${[...lost].sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, v]) => `${k} ${(100 * v / n).toFixed(1)}%`).join(', ')}`].join('\n') + '\n');
}, 200_000);
