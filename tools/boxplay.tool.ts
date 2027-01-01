import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { mcc } from '../tests/unit/mccRig';
import type { BattleBox } from '../src/mcc/games/battleBox';
import type { Seat } from '../src/mcc/match';

/** How rounds of Battle Box go between bots: how long, who wins with what, on which floors they are, and who gets nowhere. MAP, LEVEL, R. */
it('box play', () => {
  const map = process.env.MAP ?? 'crossfire', level = (process.env.LEVEL ?? 'normal') as 'normal', t0 = performance.now(), out: string[] = [];
  const g = mcc({ wait: 40 }), a = g.join('a');
  a.ask({ do: 'play', choice: g.choice({ game: 'battle_box', mode: '4v4', map, rounds: Number(process.env.R ?? 9), level } as never) });
  g.run(2);
  const m = g.match() as BattleBox;
  m.seats.splice(0, m.seats.length); m.add('mcc-bot-x', '[BOT] Extra', true); Object.defineProperty(m, 'people', { get: () => 1 });
  let was = '', worst = 0, last = performance.now(), ticks = 0; const heights = new Map<number, number>(), at = new Map<Seat, { x: number; y: number; z: number; n: number; d: string }>(), stuck = new Map<string, number>(), doing = new Map<string, number>(), lens: number[] = [], left: string[] = [], fell: string[] = [];
  let alone = 0;
  g.run(20 * 60 * 20, () => {
    const now = performance.now(); if (m.phase === 'play') { ticks++; worst = Math.max(worst, now - last); } last = now;
    if (m.phase !== was) { was = m.phase; if (m.phase === 'over') { lens.push(m.played / 20); left.push(`${m.won.at(-1) || 'draw'}:${m.sidesOf().map((t) => m.inIt.filter((s) => s.team === t && s.up).length).join('-')}:${m.sidesOf().map((t) => m.holding(t)).join('-')}`); } at.clear(); }
    if (m.phase === 'done' || m.closing || now - t0 > 70_000) return true;
    if (m.phase !== 'play') { alone = 0; return false; }
    // Who is left when the others are out, and what keeps them.
    alone = m.sidesOf().some((t) => !m.inIt.some((s) => s.team === t && s.up)) ? alone + 1 : 0;
    if (alone > 199 && alone % 40 === 0) out.push(`  ALONE ${alone / 20}s round ${m.round} at ${m.played / 20}s: ${m.inIt.filter((s) => s.up).map((s) => { const p = m.body(s)!, b = (g.hub as unknown as { bots: Map<string, { brain: { fighter: { doing: string } }; client: { input: Record<string, unknown> } }> }).bots.get(s.id); return `${s.name.slice(6)} ${s.kit} ${(p.x - m.ox).toFixed(1)},${p.y.toFixed(1)},${(p.z - m.oz).toFixed(1)} ${b?.brain.fighter.doing}`; }).join(' | ')}, holding ${m.sidesOf().map((t) => m.holding(t)).join('-')}`);
    for (const s of m.inIt) {
      const p = m.body(s); if (!p || !s.up) continue;
      const h = Math.round(p.y) - 65; heights.set(h, (heights.get(h) ?? 0) + 1);
      const b = (g.hub as unknown as { bots: Map<string, { brain: { fighter: { doing: string } } }> }).bots.get(s.id)?.brain.fighter.doing ?? '?'; doing.set(b, (doing.get(b) ?? 0) + 1);
      const q = at.get(s); if (!q || Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) > 1.3) at.set(s, { x: p.x, y: p.y, z: p.z, n: 0, d: b }); else if (++q.n === 80 && b !== 'post') { const k = `${b} ${Math.round(p.x - m.ox)},${h},${Math.round(p.z - m.oz)}`; stuck.set(k, (stuck.get(k) ?? 0) + 1); }
      if (p.y < 58 - 2) fell.push(s.name);
    }
    return false;
  });
  const hab = g.hub.botsOf(m).map((b) => (b as unknown as { brain: { fighter: { habits: Record<string, number> } } }).brain.fighter.habits), keys = Object.keys(hab[0]).filter((k) => typeof hab[0][k] === 'number');
  out.push(`  a round: ${keys.map((k) => `${k} ${(hab.reduce((n, h) => n + h[k], 0) / Math.max(1, lens.length)).toFixed(1)}`).filter((t) => !t.endsWith(' 0.0')).join(', ')}`);
  const all = [...heights.values()].reduce((x, y) => x + y, 0), sum = [...doing.values()].reduce((x, y) => x + y, 0);
  out.push(`${map} ${level}: rounds ${lens.map((l) => l.toFixed(0)).join(' ')} s, mean ${(lens.reduce((x, y) => x + y, 0) / lens.length).toFixed(0)}, longest tick ${worst.toFixed(0)} ms, ${((performance.now() - t0) / Math.max(1, ticks)).toFixed(1)} ms each`, `  ended ${left.join(' ')}`, `  kills ${m.seats.reduce((n, s) => n + s.kills, 0)} deaths ${m.seats.reduce((n, s) => n + s.deaths, 0)}`);
  out.push(`  floors ${[...heights].sort((x, y) => x[0] - y[0]).filter(([, n]) => n / all > 0.01).map(([h, n]) => `${h}:${(n / all * 100).toFixed(0)}%`).join(' ')}`, `  doing ${[...doing].sort((x, y) => y[1] - x[1]).slice(0, 9).map(([k, n]) => `${k} ${(n / sum * 100).toFixed(0)}%`).join(', ')}`, `  stuck ${[...stuck].sort((x, y) => y[1] - x[1]).slice(0, 14).map(([k, n]) => `${n}x ${k}`).join(' | ')}`);
  writeFileSync(process.env.OUT ?? 'box.txt', out.join('\n') + '\n');
}, 100_000);
