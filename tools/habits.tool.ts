import { it } from 'vitest';
import { duel, swinger } from '../tests/unit/duel';
import { BOT_LEVELS, PRESETS } from '../src/pvp/kit';
/** How often each level does what a good player does, per minute of fighting a plain fighter. KIT, ROUNDS. */
it('habits', () => {
  const gear = PRESETS.find((p) => p.name === (process.env.KIT ?? 'Axe & Shield'))!.gear, N = Number(process.env.ROUNDS ?? 10);
  for (const level of BOT_LEVELS) {
    const sum: Record<string, number> = {}; let ticks = 0, landed = 0;
    for (let n = 0; n < N; n++) {
      const d = duel({ ...gear, rounds: 1 }, swinger(), level, 200 + n);
      d.run(4000, () => { if (d.match.state.phase === 'fight') ticks++; return d.match.state.phase === 'done'; });
      for (const [k, v] of Object.entries(d.brainB.habits)) sum[k] = (sum[k] ?? 0) + v;
      landed += d.match.tally.b.hits;
    }
    const m = ticks / 1200;
    console.log(`HB ${level} (${m.toFixed(1)} min) landed ${Math.round(100 * landed / Math.max(1, sum.hits))}%`, Object.entries(sum).map(([k, v]) => `${k} ${(v / m).toFixed(1)}`).join(', '));
  }
});
