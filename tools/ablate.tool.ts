import { it } from 'vitest';
import { duel } from '../tests/unit/duel';
import { SKILLS, type Skill } from '../src/bot/skill';
import { PRESETS, type BotLevel } from '../src/pvp/kit';
import { ARENAS } from '../src/pvp/arena';

/** Is a habit worth having? A level with it against the same level without. OFF=footwork,sidestep KIT=name LEVEL=expert ROUNDS=n. */
it('ablate', () => {
  const N = Number(process.env.ROUNDS ?? 40), level = (process.env.LEVEL ?? 'expert') as BotLevel, kit = process.env.KIT ?? 'UHC';
  const gear = { ...PRESETS.find((p) => p.name === kit)!.gear, ...JSON.parse(process.env.GEAR ?? '{}') }, without: Skill = { ...SKILLS[level] };
  for (const k of (process.env.OFF ?? 'footwork').split(',')) (without as unknown as Record<string, number>)[k] = 0;
  let won = 0, lost = 0, dealt = 0, taken = 0;
  for (let n = 0; n < N; n++) {
    // Each side gets each end of the arena equally often.
    const flip = n % 2 === 1, d = duel({ ...gear, rounds: 1, arena: ARENAS[(n >> 1) % 3] }, flip ? without : level, flip ? level : without, Number(process.env.SEED ?? 900) + (n >> 1));
    d.run(5000, () => d.match.state.phase === 'over' || d.match.state.phase === 'done');
    const me = flip ? 'b' : 'a', w = d.match.state.winner;
    if (w === me) won++; else if (w) lost++;
    dealt += d.match.tally[me].damage; taken += d.match.tally[flip ? 'a' : 'b'].damage;
  }
  console.log(`AB ${kit} ${level} without ${process.env.OFF}: with it ${won} won, ${lost} lost of ${N}; damage ${(dealt / N).toFixed(1)} against ${(taken / N).toFixed(1)}`);
});
