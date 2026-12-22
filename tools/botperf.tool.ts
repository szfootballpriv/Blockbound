import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { it } from 'vitest';
import { duel } from '../tests/unit/duel';
import { PRESETS } from '../src/pvp/kit';

/** What the bot costs: its own time each tick, and memory over a long session. MINUTES of play. */
it('botperf', () => {
  const minutes = Number(process.env.MINUTES ?? 40), gc = (setFlagsFromString('--expose_gc'), runInNewContext('gc')) as () => void;
  let n = 0; // (room for the times is taken beforehand: a list that grows would be counted as the game's memory)
  const d = duel({ ...PRESETS[4].gear, rounds: 10 }, 'expert', 'expert', 7);
  const times = new Float64Array(minutes * 1200 + 10), play = d.brainB.play.bind(d.brainB);
  d.brainB.play = (me) => { const t = performance.now(); play(me); times[n++] = performance.now() - t; };
  const heap: number[] = [];
  let rounds = 0, matches = 0, last = 0;
  d.run(minutes * 1200, () => {
    if (d.match.state.round !== last) { last = d.match.state.round; rounds++; }
    if (d.match.state.phase === 'done') { matches++; d.match.start(); }
    if (d.server.tickCount % (minutes * 120) === 0) { gc(); heap.push(Math.round(process.memoryUsage().heapUsed / 1e5) / 10); }
    return false;
  });
  times.subarray(0, n).sort();
  const q = (f: number) => times[Math.floor((n - 1) * f)].toFixed(3);
  console.log(`BOT ${minutes} min of play, ${rounds} rounds, ${matches} matches: brain median ${q(0.5)} ms, 99% ${q(0.99)}, 99.9% ${q(0.999)}, max ${q(1)}; searches ${d.brainB.nav.searches}; heap MB ${heap.join(' ')}`);
});
