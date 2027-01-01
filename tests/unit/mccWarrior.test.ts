import { beforeAll, describe, expect, it } from 'vitest';
import { mcc } from './mccRig';
import { soon } from '../../src/mcc/games/index';
import { GAMES } from '../../src/mcc/games';
import { flood } from '../../src/mcc/bots/legs';
import { BEAT } from '../../src/mcc/beats';
import { MAIN, OVERTIME, WAY_POINTS, type ParkourWarrior } from '../../src/mcc/games/parkourWarrior';
import type { Mark } from '../../src/mcc/maps/Canvas';
import { CourseBrain } from '../../src/mcc/bots/courseBrain';
import type { BotLevel } from '../../src/pvp/kit';

beforeAll(() => soon.clear());
const MAPS = GAMES.parkour_warrior.maps.map((m) => m.id);
function start(map = 'ascent', ids = ['a'], over = {}) {
  const g = mcc({ bots: 0, ...(ids.length > 1 ? { wait: 200 } : {}), ...over }), all = ids.map((id) => g.join(id));
  all[0].ask({ do: 'play', choice: g.choice({ game: 'parkour_warrior', mode: 'race', map, rounds: 1 }) });
  g.run(1);
  for (const o of all.slice(1)) expect(o.ask({ do: 'join', key: g.match().key })).toBeNull();
  all[0].ask({ do: 'begin' });
  g.run(600, () => g.match().phase === 'play');
  const m = g.match() as ParkourWarrior;
  const stand = (o: typeof all[0], at: Mark) => { g.server.teleport(o.p, at.x, at.y, at.z); o.p.onGround = true; g.run(1); };
  return { g, m, all, seat: (id: string) => m.seat(id)!, stand, run: (id: string) => m.runOf(m.seat(id)!) };
}

describe('Parkour Warrior: the courses', () => {
  it.each(MAPS)('%s: every obstacle can be done, and falls have a place to come back to', (map) => {
    const { m } = start(map), p = m.places, no: string[] = [];
    expect(m.phase).toBe('play');
    expect(p.checks).toHaveLength(16); expect(p.sides).toHaveLength(20); expect(p.ends).toHaveLength(3);
    const way = (from: Mark, to: Mark, what: string) => {
      const s = m.ground.under(from.x, from.y, from.z), t = m.ground.under(to.x, to.y, to.z), low = Number.parseFloat(from.tag!);
      if (!s || !t) { no.push(`${what}: no floor`); return; }
      if (low > from.y - 2.9 || low > to.y - 2.9) no.push(`${what}: falls too late`);
      if (!flood(m.ground, s, 90, 14, (q) => q.h >= low).has(t)) no.push(what);
    };
    for (let i = 0; i < MAIN; i++) way(p.checks[i], p.checks[i + 1], `main ${i + 1}`);
    for (let i = 0; i < 5; i++) { way({ ...p.checks[i * 3] }, p.sides[i * 4], `way out ${i + 1}`); for (let j = 0; j < 3; j++) if (!m.tricky(i, j)) way(p.sides[i * 4 + j], p.sides[i * 4 + j + 1], `side ${i + 1}-${j + 1}`); }
    const [f] = m.marks('finish');
    p.ends.forEach((e, i) => way(e, f, `end ${i}`));
    expect(no).toEqual([]);
  }, 60_000);
});

describe('Parkour Warrior: the rules', () => {
  it('counts obstacles one after the other only, and brings back whoever falls', () => {
    const { g, m, all: [a], seat, stand, run } = start(), { checks } = m.places;
    stand(a, checks[2]);
    expect(run('a').at).toBe(0);
    stand(a, checks[1]); stand(a, checks[2]);
    expect(run('a').at).toBe(2);
    expect(seat('a').score).toBe(WAY_POINTS.main * 2);
    g.server.teleport(a.p, a.p.x + 30, Number.parseFloat(checks[2].tag!) - 1, a.p.z); g.run(2);
    expect(Math.hypot(a.p.x - checks[2].x, a.p.z - checks[2].z)).toBeLessThan(1);
    expect(a.p.stats.health).toBe(20);
    expect(run('a').falls).toBe(1);
    // By themselves as well, with what they have in hand.
    g.server.teleport(a.p, checks[2].x + 1, checks[2].y, checks[2].z); g.run(1);
    expect(m.used(seat('a'), 'blockbound:feather')).toBe(true);
    expect(Math.abs(a.p.x - checks[2].x)).toBeLessThan(0.01);
  });
  it('a side way gives each medal once, and the scroll leads back', () => {
    const { g, m, all: [a], seat, stand, run } = start(), { checks, sides } = m.places;
    stand(a, sides[0]);
    expect(run('a').side).toMatchObject({ stage: 0, got: 0 });
    expect(a.p.inventory.slots[7]?.item).toBe('blockbound:paper');
    stand(a, sides[1]); stand(a, sides[2]);
    expect(seat('a').score).toBe(WAY_POINTS.bonus[0] + WAY_POINTS.bonus[1]);
    expect(run('a').medals[0]).toBe(2);
    m.used(seat('a'), 'blockbound:paper');
    expect(run('a').side).toBeNull();
    expect(Math.hypot(a.p.x - checks[0].x, a.p.z - checks[0].z)).toBeLessThan(1);
    // Once more: on from where one was, and after the third one is brought back.
    stand(a, sides[0]);
    expect(run('a').side).toMatchObject({ got: 2 });
    stand(a, sides[3]);
    expect(seat('a').score).toBe(WAY_POINTS.bonus.reduce((x, y) => x + y, 0));
    g.run(40);
    expect(run('a').side).toBeNull();
    stand(a, sides[0]);
    expect(run('a').side).toBeNull();
  });
  it('the way to the finish is chosen, the first there gets most, and the time is kept', () => {
    const { g, m, all: [a, b], seat, stand, run } = start('depths', ['a', 'b']), { checks, ends } = m.places, [f] = m.marks('finish');
    for (const o of [a, b]) for (let i = 1; i <= MAIN; i++) stand(o, checks[i]);
    stand(a, f);
    expect(run('a').done).toBeNull(); // no way chosen yet
    stand(a, ends[2]); stand(a, f);
    expect(run('a').done).toBeGreaterThan(0);
    expect(seat('a').score).toBe(MAIN * WAY_POINTS.main + WAY_POINTS.end[2] + WAY_POINTS.place[0]);
    expect(a.p.gameMode).toBe('spectator');
    expect(m.phase).toBe('play');
    stand(b, ends[0]); stand(b, f);
    expect(seat('b').score).toBe(MAIN * WAY_POINTS.main + WAY_POINTS.end[0] + WAY_POINTS.place[1]);
    expect(m.phase).toBe('over');
    g.run(200);
    expect(m.phase).toBe('done');
    const mine = g.outcomes.find(([id]) => id === 'a')![1];
    expect(mine).toMatchObject({ place: 1, won: true, finishes: 1, missed: 0 });
    expect(mine.times.depths).toBe(run('a').done);
  });
  it('in the last thirty seconds a fall is the end of it', () => {
    const { g, m, all: [a], seat } = start();
    (m as never as { timer: number }).timer = OVERTIME - 5;
    g.server.teleport(a.p, a.p.x, 40, a.p.z); g.run(2);
    expect(seat('a').up).toBe(false);
    expect(['over', 'done']).toContain(m.phase);
  });
  it('blocks come and go in turns, and are all there again afterwards', () => {
    const { g, m } = start('depths'), w = g.world, { beats } = m.places, there = (i: number) => w.getBlock(beats[i].x0, beats[i].y0, beats[i].z0) !== 0;
    expect(beats.length).toBeGreaterThan(2);
    const seen = new Set<string>();
    for (let i = 0; i < BEAT.every; i++) { g.run(1); seen.add(`${there(0)}${there(1)}`); expect(there(0) || there(1)).toBe(true); }
    expect([...seen].sort()).toEqual(['falsetrue', 'truefalse', 'truetrue']);
  });
  it('bots run the whole course themselves, in order, and keep to the rules', () => {
    const g = mcc({ bots: 7 }), a = g.join('a');
    a.ask({ do: 'play', choice: g.choice({ game: 'parkour_warrior', mode: 'race', map: 'funfair', level: 'expert', rounds: 1 }) });
    g.run(900, () => g.match().phase === 'play');
    const m = g.match() as ParkourWarrior, bots = m.inIt.filter((s) => s.bot), was = new Map(bots.map((s) => [s.id, 0]));
    expect(bots).toHaveLength(7);
    let jumped = 0;
    // The player stands at the start all the while: bots alone do not end it.
    g.run(9000, () => { for (const s of bots) { const at = m.runOf(s).at; if (at > was.get(s.id)! + 1) jumped++; was.set(s.id, at); } return m.phase !== 'play' || bots.every((s) => m.runOf(s).done !== null); });
    expect(jumped).toBe(0);
    expect(bots.filter((s) => m.runOf(s).done !== null).length).toBeGreaterThanOrEqual(6);
    for (const s of bots) { const r = m.runOf(s); expect(r.medals.reduce((n, k) => n + [0, 8, 22, 46][k], 0) + r.at * WAY_POINTS.main).toBeLessThanOrEqual(s.score); if (r.done !== null) expect(r.done).toBeGreaterThan(20 * 80); } // (Without any side way the best of them need 98 seconds.)
    expect(m.phase).toBe('play');
  }, 90_000);

  it('has bots that mostly stay on the main way: a side way now and then, and not two of them on the same', () => {
    const per = (level: BotLevel) => { const { m, seat } = start(); let n = 0, most = 0; for (let i = 0; i < 300; i++) { const b = (new CourseBrain(m, seat('a'), level) as unknown as { sides: boolean[] }).sides.filter(Boolean).length; n += b; most = Math.max(most, b); } return [n / 300, most]; };
    const [easy] = per('easy'), [normal, mostN] = per('normal'), [hard, mostH] = per('hard'), [expert, mostE] = per('expert');
    expect(easy).toBeLessThan(0.25); expect(normal).toBeLessThan(0.55); expect(hard).toBeLessThan(0.95); expect(expert).toBeLessThan(1.6);
    expect(expert).toBeGreaterThan(normal);
    expect([mostN, mostH, mostE]).toEqual([1, 1, 2]);
    // One is on it already: the next one goes on.
    const { m, seat } = start(), me = new CourseBrain(m, seat('a'), 'hard') as unknown as { sides: boolean[]; crowd(stage: number): boolean };
    me.sides = [true, true, true, true, true];
    expect(me.crowd(2)).toBe(false);
    const other = m.add('mcc-bot-x', '[BOT] Extra', true); other.up = true;
    m.runOf(other).side = { stage: 2, got: 0, home: 0 };
    expect(me.crowd(2)).toBe(true);
    expect(me.sides).toEqual([true, true, false, true, true]);
  });
});
