import { it } from 'vitest';
import { appendFileSync } from 'node:fs';
import type { Brain } from '../src/bot/Brain';
import { SKILLS, type Skill } from '../src/bot/skill';
import { PRESETS, type BotLevel, type MatchSetup } from '../src/pvp/kit';
import { duel } from '../tests/unit/duel';

/**
 * Do bots get better against somebody they have come to know? Long matches
 * against fighters who always do the same, with a bot that learns and with
 * one that does not. OUT: where to write. WHO: whom against. LEVEL, SEEDS, ROUNDS.
 */
const WHO: Record<string, Partial<Skill>> = {
  same: {}, turtle: { shield: 1, axeWary: 0, dodge: 0, sprintHit: 0.2, crit: 0.2 }, archer: { bow: 1, sprintHit: 0.1, strafe: 1 },
  rusher: { sprintHit: 1, dodge: 0, shield: 0, bow: 0, wTap: 1, crit: 0.1, healAt: 3 }, jumper: { crit: 1, shield: 0, dodge: 0 }, spammer: { impatience: 1, clickDelay: 0, shield: 0 }, eater: { healAt: 15, healRoom: 1.5 },
};
it('learns', () => {
  if (process.env.SWEEP || process.env.PAIRS) return;
  const who = (process.env.WHO ?? 'same').split(','), level = (process.env.LEVEL ?? 'hard') as BotLevel, seeds = (process.env.SEEDS ?? '1,2,3,4').split(',').map(Number), rounds = Number(process.env.ROUNDS ?? 9), setup = JSON.parse(process.env.SETUP ?? '{}') as Partial<MatchSetup>;
  for (const w of who) for (const fixed of [true, false]) {
    const won = Array.from({ length: rounds }, () => 0), n = Array.from({ length: rounds }, () => 0), ways: Record<string, number> = {};
    for (const seed of seeds) {
      const d = duel({ rounds: 99, ...setup }, { ...SKILLS[level], ...WHO[w] }, level, seed), b = d.b.brain as Brain;
      (d.a.brain as Brain).fixed = true; b.fixed = fixed;
      let round = 0, last = '';
      d.run(rounds * 2600, () => {
        const s = d.match.state;
        if (b.ways.past.length && !fixed) { const k = `${s.round}${b.ways.past.length}`; if (k !== last) { last = k; ways[b.ways.now] = (ways[b.ways.now] ?? 0) + 1; } }
        if (s.phase === 'over' && round < s.round) { round = s.round; if (round <= rounds) { n[round - 1]++; won[round - 1] += s.winner === 'b' ? 1 : s.winner ? 0 : 0.5; } }
        return round >= rounds;
      });
    }
    const part = (a: number, b: number) => { const x = won.slice(a, b).reduce((p, q) => p + q, 0), y = n.slice(a, b).reduce((p, q) => p + q, 0); return `${(100 * x / Math.max(1, y)).toFixed(0)}% of ${y}`; };
    appendFileSync(process.env.OUT ?? '/dev/stdout', `${level} against ${w}, ${fixed ? 'as before' : 'learning'}: rounds 1-2 ${part(0, 2)}, 3-5 ${part(2, 5)}, 6- ${part(5, rounds)}, all ${part(0, rounds)}${fixed ? '' : ` ${JSON.stringify(ways)}`}\n`);
  }
}, 3600000);

/** What works against whom: one habit after the other turned up or down in a bot that does not learn. SWEEP: whom against. */
const MODS: Record<string, Partial<Skill>> = {
  none: {}, half: { crit: 0.45 }, 'shield+': { shield: 1, axeWary: 0 }, 'shield-': { shield: 0 }, 'dodge+': { dodge: 1 }, 'dodge-': { dodge: 0 }, 'sprint+': { sprintHit: 1, wTap: 1 }, 'sprint-': { sprintHit: 0.3, wTap: 0.2 }, 'stap+': { sTap: 1 }, 'stap-': { sTap: 0 },
  'crit+': { crit: 1 }, 'crit-': { crit: 0.1 }, 'bow-': { bow: 0 }, 'bow+': { bow: 1 }, 'heal-': { healAt: 4 }, 'heal+': { healAt: 14 }, 'axe+': { axeSwap: 2 }, 'strafe-': { strafe: 0 }, 'strafe+': { strafe: 1 }, 'room-': { healRoom: 2.5 }, 'jump+': { jumpReset: 1 },
};
it('sweep', () => {
  if (!process.env.SWEEP) return;
  const level = (process.env.LEVEL ?? 'hard') as BotLevel, seeds = (process.env.SEEDS ?? '1,2,3').split(',').map(Number), rounds = Number(process.env.ROUNDS ?? 20), setup = JSON.parse(process.env.SETUP ?? '{}') as Partial<MatchSetup>, mods = (process.env.MODS ?? Object.keys(MODS).join()).split(',');
  for (const w of process.env.SWEEP.split(',')) for (const m of mods) {
    let won = 0, n = 0, crits = 0, hits = 0;
    for (const seed of seeds) {
      const d = duel({ rounds: 99, ...setup }, { ...SKILLS[level], ...WHO[w] }, { ...SKILLS[level], ...MODS[m] }, seed);
      (d.a.brain as Brain).fixed = (d.b.brain as Brain).fixed = true;
      let round = 0;
      d.run(rounds * 2600, () => { const s = d.match.state; if (s.phase === 'over' && round < s.round) { round = s.round; n++; won += s.winner === 'b' ? 1 : s.winner ? 0 : 0.5; } return round >= rounds; });
      crits += d.brainB.habits.critTries; hits += d.brainB.habits.hits;
    }
    appendFileSync(process.env.OUT ?? '/dev/stdout', `${w}\t${m}\t${(100 * won / n).toFixed(0)}\t${n}\tcrits ${(crits / hits).toFixed(2)} a hit\n`);
  }
}, 7200000);

/** Is the better level still the better one when both learn? PAIRS: easy:normal,normal:hard,hard:expert; KIT: name of a kit. */
it('order', () => {
  if (!process.env.PAIRS) return;
  const seeds = (process.env.SEEDS ?? '1,2,3,4').split(',').map(Number), rounds = Number(process.env.ROUNDS ?? 9), gear = process.env.KIT ? PRESETS.find((p) => p.name === process.env.KIT)!.gear : {};
  for (const pair of process.env.PAIRS.split(',')) {
    const [a, b] = pair.split(':') as BotLevel[]; let won = 0, n = 0; const late = [0, 0];
    for (const seed of seeds) {
      const d = duel({ rounds: 99, ...gear }, a, b, seed); let round = 0;
      d.run(rounds * 2600, () => { const s = d.match.state; if (s.phase === 'over' && round < s.round) { round = s.round; n++; const w = s.winner === 'b' ? 1 : s.winner ? 0 : 0.5; won += w; if (round > 4) { late[0] += w; late[1]++; } } return round >= rounds; });
    }
    appendFileSync(process.env.OUT ?? '/dev/stdout', `${process.env.KIT ?? 'usual kit'}: ${b} beats ${a} ${(100 * won / n).toFixed(0)}% of ${n} (from the fifth round ${(100 * late[0] / Math.max(1, late[1])).toFixed(0)}%)\n`);
  }
}, 3600000);
