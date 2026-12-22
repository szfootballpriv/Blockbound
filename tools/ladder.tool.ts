import { it } from 'vitest';
import { duel } from '../tests/unit/duel';
import { PRESETS, type BotLevel } from '../src/pvp/kit';
/** Who wins between two levels with a kit, and what they did: KIT=Potions PAIR=hard,expert N=6 npx vitest run -c tools/vitest.config.ts ladder */
it('ladder', () => {
  const kits = (process.env.KIT ?? 'Potions').split(','), [a, b] = (process.env.PAIR ?? 'hard,expert').split(',') as BotLevel[], n = Number(process.env.N ?? 6);
  for (const kit of kits) {
    const gear = { ...PRESETS.find((p) => p.name === kit)!.gear, ...JSON.parse(process.env.GEAR ?? '{}') };
    let won = 0, lost = 0, ticks = 0;
    const sum: Record<string, [number, number]> = {};
    for (let s = 1; s <= n; s++) {
      const d = duel({ arena: 'colosseum', rounds: 1, minutes: 5, ...gear }, a, b, s);
      ticks += d.run(7000, () => d.match.state.phase === 'over' || !!d.match.state.winner);
      if (d.match.state.winner === 'b') won++; else if (d.match.state.winner === 'a') lost++;
      for (const k of Object.keys(d.brainA.habits) as (keyof typeof d.brainA.habits)[]) { sum[k] ??= [0, 0]; sum[k][0] += d.brainA.habits[k]; sum[k][1] += d.brainB.habits[k]; }
    }
    console.log(`${kit}: ${b} beat ${a} ${won}:${lost} of ${n}, ${Math.round(ticks / n / 20)} s each | ` + Object.entries(sum).filter(([, v]) => v[0] || v[1]).map(([k, v]) => `${k} ${v[0]}/${v[1]}`).join(', '));
  }
}, 600000);
