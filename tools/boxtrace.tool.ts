import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { mcc } from '../tests/unit/mccRig';
import type { BattleBox } from '../src/mcc/games/battleBox';
import { BoxTeam, type Opening } from '../src/mcc/bots/boxTeam';

/** Where both sides of Battle Box are as a round goes on, each opening as told: A, B, MAP, R. */
it('box trace', () => {
  const g = mcc({ wait: 40 }), a = g.join('a'), out: string[] = [], [A, B] = [(process.env.A ?? 'ambush') as Opening, (process.env.B ?? 'poke') as Opening];
  a.ask({ do: 'play', choice: g.choice({ game: 'battle_box', mode: '4v4', map: process.env.MAP ?? 'crossfire', rounds: Number(process.env.R ?? 3), level: 'hard' } as never) });
  g.run(2);
  const m = g.match() as BattleBox;
  m.seats.splice(0, m.seats.length); m.add('mcc-bot-x', '[BOT] Extra', true); Object.defineProperty(m, 'people', { get: () => 1 });
  g.run(20 * 60 * 8, () => {
    const [r, b] = m.sidesOf().map((t) => BoxTeam.of(m, t));
    if (m.phase === 'count') { r.always = A; b.always = B; }
    if (m.phase === 'play' && m.played % 60 === 20) out.push(`r${m.round} ${(m.played / 20).toFixed(0)}s ${[r, b].map((t, i) => { const own = m.inIt.filter((s) => s.team === m.sidesOf()[i] && s.up).map((s) => { const p = m.body(s)!, q = t.from(p.x, p.z), f = (g.hub.botsOf(m).find((o) => o.player.id === s.id) as unknown as { brain: { fighter: { doing: string } } })?.brain.fighter.doing; return `${q.x.toFixed(0)},${q.z.toFixed(0)}${f ? f[0] + f[1] : ''}`; }); return `${i ? B : A} ${t.call} push ${((t as unknown as { pushAt: number }).pushAt / 20).toFixed(0)} [${own.join(' ')}]`; }).join('  |  ')}`);
    return m.phase === 'done' || m.closing;
  });
  const t = BoxTeam.of(m, m.sidesOf()[0]) as unknown as { long: number; wide: number }; writeFileSync(process.env.OUT!, `long ${t.long} wide ${t.wide}\n${out.join('\n')}\n`);
}, 100_000);
