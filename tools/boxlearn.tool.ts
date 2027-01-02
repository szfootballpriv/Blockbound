import { appendFileSync } from 'node:fs';
import { it } from 'vitest';
import { mcc } from '../tests/unit/mccRig';
import type { BattleBox } from '../src/mcc/games/battleBox';
import { BoxTeam, type Opening } from '../src/mcc/bots/boxTeam';
import type { BotLevel } from '../src/pvp/kit';

/** Do sides of Battle Box get better against one that opens every round the same and learns nothing? STYLE, MAP, LEVEL, N matches. */
it('box learn', () => {
  const level = (process.env.LEVEL ?? 'hard') as BotLevel, style = (process.env.STYLE ?? 'early') as Opening, map = process.env.MAP ?? 'crossfire', n = Number(process.env.N ?? 2), won = [0, 0, 0], of = [0, 0, 0], tried: string[] = [], said: string[] = [], out: string[] = [];
  const t0 = performance.now();
  for (let k = 0; k < n && performance.now() - t0 < Number(process.env.MS ?? 90_000); k++) {
    const g = mcc({ wait: 40 }), a = g.join('a');
    a.ask({ do: 'play', choice: g.choice({ game: 'battle_box', mode: '4v4', map, rounds: 9, level } as never) });
    g.run(2);
    const m = g.match() as BattleBox;
    m.seats.splice(0, m.seats.length); m.add('mcc-bot-x', '[BOT] Extra', true); Object.defineProperty(m, 'people', { get: () => 1 });
    let round = 0;
    g.run(20 * 60 * 20, () => {
      if (m.phase === 'count') { const [r] = m.sidesOf(); const t = BoxTeam.of(m, r); t.always = style; for (const b of g.hub.botsOf(m)) if (m.seat(b.player.id)?.team === r) { const f = (b as unknown as { brain: { fighter?: { fixed: boolean } } }).brain.fighter; if (f) f.fixed = true; } }
      if (m.won.length > round) { round = m.won.length; const [r, b] = m.sidesOf(), w = m.won[round - 1], i = round < 3 ? 0 : round < 6 ? 1 : 2; of[i]++; won[i] += w === b ? 1 : w === r ? 0 : 0.5; tried.push(`${BoxTeam.of(m, b).opening}${w === b ? '+' : w === r ? '-' : '='}`); const q = BoxTeam.of(m, b).manner(); out.push(`${m.round}: ${(m.played / 20).toFixed(0)}s rush ${q.rush.toFixed(1)} slow ${q.slow.toFixed(1)} wool ${q.wool.toFixed(1)} ${JSON.stringify((BoxTeam.of(m, b) as unknown as { lesson: object }).lesson)} push ${((BoxTeam.of(m, b) as unknown as { pushAt: number }).pushAt / 20).toFixed(0)}`); }
      return m.phase === 'done' || m.closing || performance.now() - t0 > Number(process.env.MS ?? 90_000);
    });
    said.push(...g.talk.map(([, l]) => JSON.stringify(l).slice(0, 120)));
  }
  appendFileSync(process.env.OUT ?? '/dev/stdout', `${map} ${level} against always ${style}: rounds 1-2 ${won[0]}/${of[0]}, 3-5 ${won[1]}/${of[1]}, 6-9 ${won[2]}/${of[2]} | ${tried.join(' ')} | ${out.slice(0, 9).join('; ')} | said ${said.length}\n`);
}, 600_000);
