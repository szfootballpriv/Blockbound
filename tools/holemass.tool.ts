import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { mcc } from '../tests/unit/mccRig';
import type { HoleWall } from '../src/mcc/games/holeWall';
import { placeAt, sideAt, rowsAt, type Glider } from '../src/world/gliding';
import { CELLS, FLOOR, HALF, SPAN, passAt } from '../src/mcc/walls';
/** When many fall at once: what was under way, and how each stood to it. */
it('mass', () => {
  const out: string[] = [];
  for (let n = 0; n < Number(process.env.TIMES ?? 3); n++) {
    const g = mcc(), a = g.join('a');
    a.ask({ do: 'play', choice: g.choice({ game: 'hole_in_the_wall', mode: 'squads', map: process.env.MAP ?? 'arcade', rounds: 1, level: 'expert', bots: true } as never) });
    const m = g.match() as HoleWall; g.run(900, () => m.phase === 'play');
    const f = () => m.field, log: { t: number; pos: Map<string, [number, number, number]>; }[] = [], outAt = new Map<string, number>(); let done = 0;
    const waves = new Map<number, string>(), every: Glider[] = [];
    while (m.phase === 'play' && done < 3) {
      const before = m.field.all.length; g.run(1);
      for (const w of f().all) if (!waves.has(w.id)) { every.push(w); waves.set(w.id, `w${w.id} side ${w.side}${w.next ? ` MORPH at ${w.next.at}` : ''}${w.turn ? ` TURN ${w.turn.from}-${w.turn.to}->${w.turn.side}` : ''} way ${w.way.map((v) => Math.round(v * 10) / 10).join(',')}`); }
      void before;
      log.push({ t: m.tick, pos: new Map(m.inIt.filter((s) => s.up && s.bot).map((s) => { const p = m.body(s)!; return [s.id, [p.x - f().x, p.y - f().y, p.z - f().z]]; })) }); if (log.length > 80) log.shift();
      for (const s of m.inIt) if (!s.up && !outAt.has(s.id)) outAt.set(s.id, m.tick);
      const just = [...outAt].filter(([, t]) => m.tick - t < 12);
      if (just.length >= 9) {
        done++; out.push(`\n=== round ${n} t${m.tick} level ${m.level + 1}: ${just.length} fell, kinds ${m.kinds.join()}, all up ${m.inIt.filter((s) => s.up).length}`);
        const near = every.filter((w) => w.way[w.way.length - 2] > m.tick - 75); for (const w of near) out.push(waves.get(w.id)! + ` now ${placeAt(w, m.tick)?.toFixed(1)}`);
        for (const back of [75, 70, 65, 60, 55, 50, 45, 40, 35, 30]) { const l = log[log.length - 1 - back]; if (!l) continue; out.push(`-${back}: ${near.map((w) => { const d = placeAt(w, l.t); return d === null ? '' : `w${w.id}@${d.toFixed(1)}/${sideAt(w, l.t)}`; }).join(' ')} :: ${just.slice(0, 7).map(([id]) => l.pos.get(id)?.map((v) => v.toFixed(1)).join(',')).join('  ')}`); }
        const t = log[log.length - 1 - 45].t;
        // A picture of the floor, 45 ticks ago.
        const grid: string[] = []; for (let z = -FLOOR; z <= FLOOR; z++) { let r = ''; for (let x = -FLOOR; x <= FLOOR; x++) { const c = (z + FLOOR) * SPAN + x + FLOOR; r += m.floorAt(c, t) ? (just.some(([id]) => { const q = log[log.length - 46].pos.get(id); return q && Math.round(q[0]) === x && Math.round(q[2]) === z; }) ? 'O' : '.') : ' '; } grid.push(r); } out.push(...grid);
        for (const w of near) out.push(`w${w.id}: ` + Array.from({ length: 19 }, (_, i) => passAt(rowsAt(w, m.tick - 40), i)).join(''));
        for (const [id] of just) outAt.set(id, -99);
        void CELLS; void HALF;
      }
    }
    writeFileSync(process.env.OUT!, out.join('\n')); a.leave();
  }
}, 600000);
