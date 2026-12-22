import { it } from 'vitest';
import { duel } from '../tests/unit/duel';
import { BOT_LEVELS, PRESETS, type BotLevel } from '../src/pvp/kit';
import { ARENAS } from '../src/pvp/arena';

/** How the levels fare against one another: rounds won, how long they last and which habits show. ROUNDS=n, KIT=name. */
const N = Number(process.env.ROUNDS ?? 12), KIT = process.env.KIT ?? 'Sword';
it('duels', () => {
  const gear = PRESETS.find((p) => p.name === KIT)!.gear;
  const pairs: [BotLevel, BotLevel][] = process.env.PAIR ? [process.env.PAIR.split(',') as [BotLevel, BotLevel]] : [];
  if (!pairs.length) for (let i = 0; i < BOT_LEVELS.length; i++) for (let j = i; j < BOT_LEVELS.length; j++) pairs.push([BOT_LEVELS[i], BOT_LEVELS[j]]);
  for (const [a, b] of pairs) {
    const t0 = performance.now();
    let wa = 0, wb = 0, draws = 0, unfinished = 0, ticks = 0;
    const sum: Record<string, number>[] = [{}, {}], tally = [{ hits: 0, damage: 0 }, { hits: 0, damage: 0 }], ends: Record<string, number> = {};
    for (let n = 0; n < N; n++) {
      const d = duel({ ...gear, rounds: 1, arena: ARENAS[n % 3] }, a, b, 100 + n);
      const took = d.run(6000, () => d.match.state.phase === 'over' || d.match.state.phase === 'done');
      ticks += took;
      const w = d.match.state.winner;
      if (d.match.state.phase === 'fight') unfinished++; else if (w === 'a') wa++; else if (w === 'b') wb++; else draws++;
      const m = d.match.state.message.replace(/\b[AB]\b/g, '_'); ends[m] = (ends[m] ?? 0) + 1;
      [d.brainA, d.brainB].forEach((br, i) => { for (const [k, v] of Object.entries(br.habits)) sum[i][k] = (sum[i][k] ?? 0) + v; });
      ['a', 'b'].forEach((k, i) => { tally[i].hits += d.match.tally[k].hits; tally[i].damage += d.match.tally[k].damage; });
    }
    const show = (i: number) => `landed ${(tally[i].hits / N).toFixed(1)} dmg ${(tally[i].damage / N).toFixed(1)} | ` + Object.entries(sum[i]).filter(([, v]) => v).map(([k, v]) => `${k} ${(v / N).toFixed(1)}`).join(' ');
    console.log(`${a} v ${b}: ${wa}-${wb}${draws ? ` draws ${draws}` : ''}${unfinished ? ` UNFINISHED ${unfinished}` : ''}, ${(ticks / N / 20).toFixed(0)} s a round, ${((performance.now() - t0) / ticks).toFixed(3)} ms/tick ${JSON.stringify(ends)}\n   ${show(0)}\n   ${show(1)}`);
  }
});
