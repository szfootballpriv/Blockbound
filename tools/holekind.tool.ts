import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { mcc } from '../tests/unit/mccRig';
import type { HoleWall } from '../src/mcc/games/holeWall';
import { HARD, KINDS, chance, holes, make, stay, type Kind } from '../src/mcc/walls';
import type { Side } from '../src/world/gliding';
/** Each sort of wall by itself: how many of 31 good bots one of them costs. */
it('kinds', () => {
  const out: string[] = [], lv = Number(process.env.LV ?? 2), only = process.env.ONLY?.split(',') as Kind[] | undefined;
  for (const kind of only ?? (Object.keys(KINDS) as Kind[])) {
    const g = mcc(), a = g.join('a');
    a.ask({ do: 'play', choice: g.choice({ game: 'hole_in_the_wall', mode: 'squads', map: process.env.MAP ?? 'arcade', rounds: 1, level: (process.env.LEVEL ?? 'expert') as never, bots: true } as never) });
    const m = g.match() as HoleWall; g.run(900, () => m.phase === 'play');
    const x = m as unknown as { sendAt: number; played: number; level: number; crossing: unknown[] }; let ids = 0; const lost: string[] = [];
    (m as unknown as { absent: () => void }).absent = () => undefined;
    for (let n = 0; n < 7 && m.phase === 'play'; n++) {
      x.sendAt = Infinity; x.played = 0;
      const h = HARD[lv]; let w = null, fair = 0;
      for (let i = 0; i < 20 && fair < h.fair; i++) { w = make(Math.random, { kind, side: Math.floor(Math.random() * 4) as Side, start: m.tick + 2, far: h.far, v: h.speed / 20, rows: holes(Math.random, h), look: 0 }, () => ++ids, h); fair = chance(w, m.floorAt, m.tick, 14, 4); }
      m.field.all = w!;
      const before = m.inIt.filter((s) => s.up).length, end = Math.max(...w!.map((q) => q.way[q.way.length - 2]));
      g.run(end - m.tick + 45, () => { x.sendAt = Infinity; x.played = 0; return m.phase !== 'play'; });
      lost.push(`${before - m.inIt.filter((s) => s.up).length}(${fair.toFixed(2)})`);
      void stay;
    }
    out.push(`${kind}: lost ${lost.join(' ')}`);
    writeFileSync(process.env.OUT!, out.join('\n')); a.leave();
  }
}, 600000);
