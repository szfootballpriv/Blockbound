import { describe, expect, it } from 'vitest';
import { mcc } from './mccRig';
import type { BattleBox } from '../../src/mcc/games/battleBox';
import { writeFileSync } from 'node:fs';

describe('Battle Box', () => {
  it.each(['crossfire', 'overgrown'])('bots play a whole match on %s, it is counted once, and everything is put back', (map) => {
    const g = mcc(), a = g.join('a'), log: string[] = [];
    expect(a.ask({ do: 'play', choice: g.choice({ game: 'battle_box', mode: '4v4', map, rounds: 3 }) })).toBeNull();
    g.run(3);
    const m = g.match() as BattleBox;
    expect(m.seats.length).toBe(8);
    expect(new Set(m.seats.filter((s) => s.team === 'red')).size).toBe(4);
    const start = g.world.getBlock(m.ox, 64, m.oz);
    let round = 0;
    const n = g.run(20 * 60 * 12, () => { if (m.round !== round || m.phase === 'over' && log.at(-1) !== `over${round}`) { round = m.round; log.push(m.phase === 'over' ? `over${round}` : `${round} ${m.phase}`); if (m.phase === 'over') log.splice(-1, 0, `t${m.played} ${m.feed.map((f) => f.text).join('; ')}`); } return m.closing; });
    writeFileSync(`/tmp/claude-0/s/940779227825/scratchpad/box-${map}.txt`, `${n}\n${log.join('\n')}\n${m.seats.map((s) => `${s.name} ${s.team} ${s.score} k${s.kills} d${s.deaths}`).join('\n')}\n${JSON.stringify(g.outcomes)}`);
    expect(m.closing).toBe(true);
    expect(g.outcomes.length).toBe(1);
    g.run(30);
    expect(g.hub.matches.length).toBe(0);
    expect(g.hub.botCount).toBe(0);
    expect(g.world.getBlock(m.ox, 64, m.oz)).toBe(start);
    expect(a.view.at).toBe('lobby');
  }, 120_000);
});
