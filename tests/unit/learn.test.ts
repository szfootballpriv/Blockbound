import { describe, expect, it, vi } from 'vitest';
import { SKILLS, type Skill } from '../../src/bot/skill';
import type { Belief } from '../../src/bot/senses';
import { LEARNS, Study, TACTICS, Ways, against, suits, withTactic, type Style } from '../../src/bot/study';
import { BOT_LEVELS } from '../../src/pvp/kit';
import { placeIn } from '../../src/pvp/arena';
import type { Brain } from '../../src/bot/Brain';
import type { MccMatch, Seat } from '../../src/mcc/match';
import type { ParkourTag } from '../../src/mcc/games/parkourTag';
import type { LastUp } from '../../src/mcc/games/lastUp';
import { RaceNotes } from '../../src/mcc/bots/raceNotes';
import { RaidNotes } from '../../src/mcc/bots/raidNotes';
import { TagNotes } from '../../src/mcc/bots/tagNotes';
import { duel, seeded, swinger } from './duel';
import { mcc } from './mccRig';

/** Bots that find out in a match how others play, that try things, and that know nobody in the next one; and who starts where. */

vi.setConfig({ testTimeout: 120_000 });

const look = (o: Partial<Belief> = {}): Belief => ({ x: 0, y: 64, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, height: 1.8, onGround: true, sprinting: false, shieldUp: false, shieldTicks: 0, drawing: false, drawTicks: 0, loading: false, armed: false, eating: false, main: '', off: '', stale: 0, inView: true, threat: 0, ...o });
const NOBODY: Style = { guards: 0, jumps: 0, shoots: 0, rushes: 0, eats: 0, spams: 0, tricks: 0, side: 0 };
/** What a level is, in place of what it does: nothing it learns may touch these. */
const GIVEN = ['reaction', 'turn', 'settle', 'wander', 'patience', 'impatience', 'reachShort', 'clickDelay', 'think'] as const;

describe('what bots find out about somebody', () => {
  it('knows nobody after one round, something after two and all there is after four', () => {
    const s = new Study(), known: number[] = [];
    for (let r = 0; r < 5; r++) {
      for (let t = 0; t < 60; t++) s.watch('you', look({ shieldUp: true }), 3, 0, 3, r * 100 + t, t);
      s.round(); known.push(s.sure('you'));
    }
    expect(known[0]).toBe(0); expect(known[1]).toBeCloseTo(1 / 3); expect(known[3]).toBe(1); expect(known[4]).toBe(1);
    expect(s.sure('somebody else')).toBe(0);
  });

  it('tells one who hides behind the shield from one who jumps, one who shoots, one who eats and one who clicks away', () => {
    const s = new Study();
    for (let t = 0; t < 200; t++) {
      s.watch('shield', look({ shieldUp: true }), 3, 0, 3, t, t); s.watch('jumper', look({ onGround: t % 3 === 0 }), 3, 0, 3, t, t); s.watch('archer', look({ drawing: t % 5 > 0 }), 15, 0, 15, t, t);
      s.watch('eater', look({ eating: t % 2 === 0 }), 3, 0, 3, t, t); s.watch('runner', look({ vz: -0.25 }), 12, 0, 12, t, t); s.watch('plain', look(), 3, 0, 3, t, t);
      if (t % 4 === 0) s.swung('spammer', 'blockbound:iron_sword', t);
      if (t % 14 === 0) s.swung('plain', 'blockbound:iron_sword', t);
    }
    const most = (id: string) => { const { side: _, ...y } = s.style(id); return Object.entries(y).sort((a, b) => b[1] - a[1])[0]; };
    expect(most('shield')).toEqual(['guards', 1]); expect(most('jumper')[0]).toBe('jumps'); expect(most('archer')[0]).toBe('shoots'); expect(most('eater')[0]).toBe('eats'); expect(most('runner')[0]).toBe('rushes'); expect(most('spammer')[0]).toBe('spams');
    expect(most('plain')[1]).toBe(0);
  });

  it('two of a side who look at the same moment count once', () => {
    const a = new Study(), b = new Study();
    for (let t = 0; t < 100; t++) { a.watch('x', look({ shieldUp: t < 50 }), 3, 0, 3, t, t); b.watch('x', look({ shieldUp: t < 50 }), 3, 0, 3, t, t); b.watch('x', look({ shieldUp: t < 50 }), 3, 0, 3, t, t); }
    expect(b.style('x')).toEqual(a.style('x'));
  });
});

describe('what they make of it', () => {
  const styles: Style[] = [{ ...NOBODY, guards: 1 }, { ...NOBODY, jumps: 1 }, { ...NOBODY, shoots: 1 }, { ...NOBODY, rushes: 1 }, { ...NOBODY, eats: 1 }, { ...NOBODY, spams: 1 }, { ...NOBODY, tricks: 1, side: 1 }, { guards: 1, jumps: 1, shoots: 1, rushes: 1, eats: 1, spams: 1, tricks: 1, side: -1 }];
  it.each(BOT_LEVELS)('%s: other habits, but never quicker, never a better aim, and nothing it does not know how to do', (level) => {
    const base = SKILLS[level];
    for (const t of TACTICS) for (const y of styles) {
      const s = against(withTactic(base, t, LEARNS[level], 1), y, LEARNS[level]);
      for (const q of GIVEN) expect(s[q], `${t} ${q}`).toBe(base[q]);
      for (const q of Object.keys(base) as (keyof Skill)[]) {
        if (base[q] === 0) expect(s[q], `${t} ${q}`).toBe(0);
        if (typeof base[q] === 'number' && base[q] !== Infinity && (base[q] as number) <= 1 && q !== 'foresight') { expect(s[q] as number, `${t} ${q}`).toBeGreaterThanOrEqual(0); expect(s[q] as number, `${t} ${q}`).toBeLessThanOrEqual(1); }
      }
    }
  });

  it('somebody not known yet changes nothing, and the better the level, the more it makes of it', () => {
    for (const y of styles) expect(against(SKILLS.hard, y, 0)).toEqual(SKILLS.hard);
    const jumpy = styles[1], gain = (l: 'normal' | 'hard') => (against(SKILLS[l], jumpy, LEARNS[l]).dodge - SKILLS[l].dodge) / (1 - SKILLS[l].dodge);
    expect(LEARNS.easy).toBeLessThan(LEARNS.normal); expect(LEARNS.normal).toBeLessThan(LEARNS.hard); expect(LEARNS.hard).toBeLessThan(LEARNS.expert);
    expect(gain('hard')).toBeGreaterThan(gain('normal')); expect(gain('normal')).toBeGreaterThan(0);
  });

  it('goes at one who hides or shoots, and waits for one who comes and clicks', () => {
    const best = (y: Style) => [...TACTICS].sort((a, b) => suits(b, y, 1) - suits(a, y, 1))[0];
    expect(best(styles[0])).toBe('press'); expect(best(styles[2])).toBe('press'); expect(best(styles[1])).toBe('counter'); expect(best(styles[5])).toBe('counter');
  });

  it('tries something else when it went wrong, keeps to what works, and never does what cannot be done now', () => {
    let changed = 0, kept = 0; const first = new Set<string>();
    for (let n = 0; n < 200; n++) {
      const lost = new Ways(['a', 'b', 'c', 'never'] as const, seeded(n)), won = new Ways(['a', 'b', 'c'] as const, seeded(n + 1000)), fit = (t: string) => (t === 'never' ? 0 : 1);
      const x = lost.pick(fit, 1); lost.result(-1); if (lost.pick(fit, 1) !== x) changed++;
      const y = won.pick(fit, 1); won.result(1); if (won.pick(fit, 1) === y) kept++;
      first.add(x); expect(lost.past).not.toContain('never');
    }
    expect(first.size).toBe(3); expect(changed).toBeGreaterThan(180); expect(kept).toBeGreaterThan(90);
  });

  it('in a real match: the same as ever at first, another way after a few rounds, and nothing of it in a new match', () => {
    const play = (seed: number, rounds: number) => {
      const d = duel({ rounds: 10 }, swinger(), 'hard', seed), b = d.brainB as Brain, at: { sure: number; crit: number; tactic: string }[] = [];
      for (let r = 1; r <= rounds; r++) { d.run(6000, () => d.match.state.round > r || d.match.state.phase === 'done'); at.push({ sure: b.study.sure('a'), crit: b.skill.crit, tactic: b.ways.now }); if (d.match.state.phase === 'done') break; }
      return { b, at };
    };
    const { b, at } = play(3, 6);
    expect(b.base).toBe(SKILLS.hard);
    expect(at.length).toBeGreaterThanOrEqual(5);
    expect(at.at(-1)!.sure).toBe(1);
    expect(new Set(b.ways.past).size, b.ways.past.join()).toBeGreaterThan(1);
    const again = play(4, 1);
    expect(again.b.study.sure('a')).toBe(0); expect(again.b.ways.past.length).toBeLessThanOrEqual(2);
  });
});

describe('notes of a side in the minigames', () => {
  it('belong to one match: the next one begins with empty ones', () => {
    const g = mcc(), a = g.join('a');
    const begin = (game: string, mode: string) => { expect(a.ask({ do: 'play', choice: g.choice({ game, mode, rounds: 3 } as never) })).toBeNull(); g.run(3); return g.hub.matches.at(-1)!; };
    const end = () => { a.ask({ do: 'leave' } as never); g.run(60); };
    const one = begin('parkour_tag', '4v4') as ParkourTag, n = TagNotes.of(one, 'red');
    expect(TagNotes.of(one, 'red')).toBe(n); expect(TagNotes.of(one, 'blue')).not.toBe(n);
    n.settle(1, new Map([['a', 0.1]])); expect(n.easy(one.seat('a')!)).toBeCloseTo(0.9);
    end();
    const two = begin('parkour_tag', '4v4') as ParkourTag;
    expect(two).not.toBe(one); expect(TagNotes.of(two, 'red').easy(two.seat('a')!)).toBe(0.5); expect(TagNotes.of(two, 'red').sure).toBe(0);
    end();
    const sky = begin('sky_battle', 'solo') as LastUp, r = RaidNotes.of(sky, sky.inIt[0].team);
    expect(r.hunted).toBe(0); expect(r.sure).toBe(0);
    const races = RaceNotes.of(sky); races.took('cliffs', 1, 'x', 1, 1); races.took('cliffs', 1, 'x', 1, 1);
    expect(races.worth('cliffs', 1)).toBeCloseTo(0.5); expect(races.worth('cliffs', 2)).toBe(0);
  });
});

describe('who starts where', () => {
  it('in Bot PvP: everybody has a place of their own, and in the next round another one', () => {
    for (let of = 1; of <= 3; of++) for (const side of [0, 1]) {
      for (let r = 0; r < 6; r++) expect(new Set(Array.from({ length: of }, (_, i) => placeIn(side, i, of, r).x)).size).toBe(of);
      expect(new Set(Array.from({ length: of }, (_, r) => placeIn(side, 0, of, r).x)).size).toBe(of);
    }
    expect(placeIn(0, 0, 1, 5).x).toBe(placeIn(0, 0, 1, 2).x);
  });

  type Inside = { round: number; place(s: Seat): { x: number; z: number } };
  it.each([['battle_box', '4v4', 'crossfire', 4], ['parkour_tag', '4v4', 'rooftops', 4], ['sky_battle', 'squads', 'blossom', 2], ['tgttos', 'race', 'cliffs', 4], ['parkour_warrior', 'race', 'ascent', 1], ['survival_games', 'duos', 'crossroads', 2]] as const)('in %s: nobody shares a place, and you are not always on the left', (game, mode, map, least) => {
    const g = mcc(), a = g.join('a');
    expect(a.ask({ do: 'play', choice: g.choice({ game, mode, map, rounds: 3 } as never) })).toBeNull();
    g.run(3);
    const m = g.match() as MccMatch, me = m.seat('a')!, at = m as unknown as Inside, was = at.round, mine = new Set<string>();
    for (let r = 1; r <= 8; r++) {
      at.round = r;
      const all = m.inIt.map((s) => { const p = at.place(s); return `${p.x.toFixed(1)}/${p.z.toFixed(1)}`; });
      // (Parkour Tag has its runners start from the same few places once the hunters are chosen.)
      expect(new Set(all).size, all.join(' ')).toBe(all.length);
      const p = at.place(me); mine.add(`${p.x.toFixed(1)}/${p.z.toFixed(1)}`);
    }
    at.round = was;
    expect(mine.size).toBeGreaterThanOrEqual(least);
  });
});
