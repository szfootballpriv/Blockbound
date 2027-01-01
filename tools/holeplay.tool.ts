import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { mcc } from '../tests/unit/mccRig';
import type { HoleWall } from '../src/mcc/games/holeWall';
import type { BotLevel } from '../src/pvp/kit';
/** Whole rounds with bots: how long they last at each level, how fair the waves are, and what it costs. */
it('plays', () => {
  const out: string[] = [], levels = (process.env.LEVELS ?? 'easy,normal,hard,expert').split(',') as BotLevel[], maps = (process.env.MAPS ?? 'arcade').split(','), mode = process.env.MODUS ?? 'solo', times = Number(process.env.TIMES ?? 2);
  for (const level of levels) for (const map of maps) for (let n = 0; n < times; n++) {
    const g = mcc(), a = g.join('a');
    const e = a.ask({ do: 'play', choice: g.choice({ game: 'hole_in_the_wall', mode, map, rounds: 1, level, bots: true } as never) });
    if (e) { out.push(e); continue; }
    const m = g.match() as HoleWall;
    g.run(900, () => m.phase === 'play');
    const fell = new Map<string, number>(), fairs: string[] = [], t0 = performance.now(), ups: string[] = [], kinds: string[] = []; let worst = 0, last = 0, start = m.played, seen = new Set<number>(), waves = 0;
    const why: string[] = [];
    while (m.phase === 'play' && m.played < 3600) {
      const t = performance.now(); g.run(1); const dt = performance.now() - t; if (dt > worst) worst = dt;
      const fresh = m.field.all.filter((w) => !seen.has(w.id));
      if (fresh.length) { waves++; fresh.forEach((w) => seen.add(w.id)); }
      const up = m.inIt.filter((s) => s.up).length;
      for (const q of m.inIt) if (!q.up && !fell.has(q.id)) fell.set(q.id, Math.round((m.played - start) / 20));
      if (up !== last) { ups.push(`${Math.round((m.played - start) / 20)}s:${up}`); last = up; }
    }
    void fairs; void kinds; void why;
    out.push(`${level} ${map}: ${Math.round((m.played - start) / 20)} s, level ${m.level + 1}, walls crossed ${m.walls}, waves ${waves}, kinds ${m.kinds.join()}, bots' middle ${[...fell].filter(([i]) => i !== 'a').map(([, v]) => v).concat(m.inIt.filter((q) => q.bot && !fell.has(q.id)).map(() => 999)).sort((x, y) => x - y)[Math.floor(m.inIt.length / 2)]}, a ${fell.get('a')}, ms/tick ${((performance.now() - t0) / Math.max(1, m.played - start)).toFixed(2)} worst ${worst.toFixed(0)} | ${ups.join(' ')}`);
    writeFileSync(process.env.OUT!, out.join('\n'));
    a.leave();
  }
  writeFileSync(process.env.OUT!, out.join('\n'));
}, 600000);
