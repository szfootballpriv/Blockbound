import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { mcc } from './mccRig';
import { GAMES } from '../../src/mcc/games';
import { HEAD_START, TAG_POINTS, VISION, VISION_REST, type ParkourTag } from '../../src/mcc/games/parkourTag';
import type { TagBrain } from '../../src/mcc/bots/tagBrain';
import { flood } from '../../src/mcc/bots/legs';
import type { Seat } from '../../src/mcc/match';
import { soon } from '../../src/mcc/games/index';

soon.clear();
const MAPS = GAMES.parkour_tag.maps.map((m) => m.id), OUT = process.env.TAG_OUT;

describe('Parkour Tag', () => {
  it.each(MAPS)('%s: both arenas are the same, the hunter can get wherever a runner can, and out of everywhere again', (map) => {
    const g = mcc(), a = g.join('a');
    expect(a.ask({ do: 'play', choice: g.choice({ game: 'parkour_tag', mode: '4v4', map, rounds: 1 } as never) })).toBeNull();
    g.run(3);
    const m = g.match() as ParkourTag;
    (m as unknown as { openGates(): void }).openGates(); m.arena.clear();
    const all = [0, 1].map((of) => {
      const den = m.marks('den').find((q) => q.of === of)!, c = m.marks('centre').find((q) => q.of === of)!, sign = of ? -1 : 1, from = m.arena.under(den.x, den.y, den.z)!, far = flood(m.arena, from, 400, 12);
      expect(from).toBeTruthy();
      const places = far.spots.filter((o) => o.kind === 'floor').map((o) => `${(o.x + 0.5 - c.x) * sign},${o.h},${(o.z + 0.5 - c.z) * sign}`).sort();
      // Every runner stands where the hunter gets to, and nobody needs longer than a third of the round.
      for (const r of m.marks('run').filter((q) => q.of === of)) { const s = m.arena.under(r.x, r.y, r.z); expect(s, `${r.x},${r.z}`).toBeTruthy(); expect(far.has(s!)).toBe(true); }
      for (const o of far.spots) expect(m.arena.ways(o).edges.length, `${o.x - c.x},${o.h},${o.z - c.z}`).toBeGreaterThan(0);
      // (Three ticks a step for a hunter, who is quicker.)
      expect(Math.max(...far.spots.map((o) => far.of(o))) * 3.2).toBeLessThan(400);
      return places;
    });
    // (The user, 27 Dec: "these maps are tiny". The first ones had 700 to 1100 places to stand.)
    expect(all[0].length).toBeGreaterThan(4500);
    expect(all[0]).toEqual(all[1]);
  }, 60_000);

  it.each(MAPS)('bots play a whole match on %s', (map) => {
    const g = mcc(), a = g.join('a'), log: string[] = [];
    expect(a.ask({ do: 'play', choice: g.choice({ game: 'parkour_tag', mode: '4v4', map, rounds: 4, level: 'normal' }) })).toBeNull();
    g.run(3);
    const m = g.match() as ParkourTag, hunts = new Map<Seat, number>();
    let round = 0, was = '', high = 0;
    const t0 = performance.now();
    const n = g.run(20 * 60 * 9, () => {
      if (m.phase === 'play') for (const s of m.inIt) { const p = m.body(s); if (p && s.up) high = Math.max(high, p.y); }
      if (m.phase !== was || m.round !== round) {
        was = m.phase; round = m.round;
        if (m.phase === 'play') for (const h of m.hunters.values()) hunts.set(h, (hunts.get(h) ?? 0) + 1);
        if (m.phase === 'over') log.push(`round ${round}: ${m.played} ticks, left ${m.sidesOf().map((t) => `${t} ${m.runners(t).filter((r) => r.up).length}/${m.runners(t).length}`).join(' ')}, won ${m.won.at(-1) || 'nobody'}`);
      }
      return m.closing;
    });
    const legs = [...(g.hub as unknown as { bots: Map<string, { brain: TagBrain }> }).bots.values()];
    if (OUT) writeFileSync(`${OUT}/tag-${map}.txt`, `${n} ticks, ${((performance.now() - t0) / n).toFixed(2)} ms each, highest ${high.toFixed(1)}\n${log.join('\n')}\n${m.seats.map((s) => `${s.name} ${s.team} ${s.score} points, ${s.kills} tags, tagged ${s.deaths}, hunted ${hunts.get(s) ?? 0}`).join('\n')}\n${legs.length}\n`);
    expect(m.closing).toBe(true);
    expect(m.won.length).toBe(4);
    // Four on a side, four rounds: whoever did not volunteer hunts once.
    expect([...hunts.values()].reduce((x, y) => x + y, 0)).toBe(8);
    expect(Math.max(...hunts.values())).toBeLessThanOrEqual(2);
    expect(m.seats.reduce((x, s) => x + s.kills, 0)).toBeGreaterThan(3);
    expect(g.outcomes.length).toBe(1);
    g.run(30);
    expect(g.hub.matches.length).toBe(0);
  }, 240_000);

  // (The user, 27 Dec: "they just stay in the corner and only run when they see me", "none of my teammates hunt".)
  it.each(MAPS)('runners on %s never stop running, in no corner, seen or not; and a bot hunts when its real mate does not want to', (map) => {
    const g = mcc(), a = g.join('a');
    expect(a.ask({ do: 'play', choice: g.choice({ game: 'parkour_tag', mode: '4v4', map, rounds: 4, level: 'normal' }) })).toBeNull();
    g.run(3);
    const m = g.match() as ParkourTag, me = m.seat('a')!, at = new Map<Seat, { x: number; y: number; z: number; since: number }>();
    let ticks = 0, still = 0, corner = 0, worst = 0, rested = 0, rounds = 0, was = '';
    g.run(20 * 60 * 6, () => {
      if (m.phase === 'play' && was !== 'play') { rounds++; expect(m.hunters.get(me.team)?.bot, `round ${m.round}`).toBe(true); expect(m.hunters.get(m.other(me.team))?.bot).toBe(true); at.clear(); }
      was = m.phase;
      if (m.phase === 'play') for (const s of m.inIt) {
        const p = m.body(s); if (!p || !s.up || !s.bot || m.isHunter(s)) continue;
        const [c] = m.marks('centre').filter((q) => q.of === m.arenaOf(s)), l = at.get(s);
        // (The user, 1 Jan: "standing is okay if they're safe there, really safe": a hunter who has at least so far to go.)
        const h = m.body(m.against(s)[0]), from = h && m.arena.under(h.x, h.y, h.z), here = m.arena.under(p.x, p.y, p.z), safe = !!from && !!here && m.fieldOf(from, m.played).of(here) >= 22;
        if (safe && l && m.played - l.since > 30) { rested++; l.since = Math.max(l.since, m.played - 31); }
        if (!l || Math.hypot(p.x - l.x, p.y - l.y, p.z - l.z) > 1.5) at.set(s, { x: p.x, y: p.y, z: p.z, since: m.played }); else { worst = Math.max(worst, m.played - l.since); if (m.played - l.since > 30) still++; }
        // (The outer third, both ways: of thirteen that was nine, of thirty it is twenty-one.)
        ticks++; if (Math.abs(p.x - c.x) > 21 && Math.abs(p.z - c.z) > 21) corner++;
      }
      return m.closing || m.phase === 'done';
    });
    expect(rounds).toBe(4);
    // It was 20 seconds at a time, and more than half of the round in the corners.
    expect(worst / 20, 'longest stand where it is not safe').toBeLessThan(8);
    expect(rested / ticks, 'standing where it is safe').toBeLessThan(0.15);
    expect(still / ticks, 'standing about').toBeLessThan(0.12);
    expect(corner / ticks, 'in corners').toBeLessThan(0.15);
  }, 120_000);

  const begin = (over = {}) => {
    const g = mcc(), a = g.join('a');
    expect(a.ask({ do: 'play', choice: g.choice({ game: 'parkour_tag', mode: '4v4', map: 'obelisks', rounds: 4, ...over }) })).toBeNull();
    g.run(3);
    const m = g.match() as ParkourTag;
    return { g, a, m, seat: m.seat('a')! };
  };
  const put = (m: ParkourTag, s: Seat, x: number, y: number, z: number, yaw = 0) => { m.server.teleport(m.body(s)!, x, y, z, yaw); const p = m.body(s)!; p.unsettled = 0; };

  it('a side chooses its hunter before the round, by the bell or by asking, and nobody too often', () => {
    const { g, a, m, seat } = begin();
    expect(m.phase).toBe('count'); expect(m.choosing).toBe(true); expect(m.frozen(seat)).toBe(false);
    expect(a.view.match!.hunt).toEqual({ left: 2 });
    const bell = m.marks('bell').find((b) => b.of === m.end(seat.team))!;
    put(m, seat, bell.x, bell.y - 1, bell.z - 2 * (m.end(seat.team) ? -1 : 1));
    a.send({ t: 'placeBlock', x: Math.floor(bell.x), y: bell.y, z: Math.floor(bell.z), face: 0 } as never);
    expect(m.hunters.get(seat.team)).toBe(seat);
    expect(a.view.match!.hunt).toMatchObject({ mine: true, by: 'a' });
    expect(a.ask({ do: 'hunt' })).toBeNull(); // not after all
    expect(m.hunters.get(seat.team)).toBeUndefined();
    expect(a.ask({ do: 'hunt' })).toBeNull();
    // Into the arena of the others, behind glass; the runners go where they like.
    g.run(400, () => m.timer <= HEAD_START - 1);
    expect(m.hunters.get(seat.team)).toBe(seat);
    const den = m.marks('den').find((d) => d.of === m.end(m.other(seat.team)))!;
    expect(Math.hypot(a.p.x - den.x, a.p.z - den.z)).toBeLessThan(0.1);
    expect(a.p.inventory.slots[0]?.name).toBe('Tagger');
    const gate = m.zones('gate')[m.end(m.other(seat.team))];
    expect(g.world.getBlock(gate.x0, gate.y0, gate.z0)).not.toBe(0);
    expect(a.ask({ do: 'hunt' })).toMatch(/before the round/);
    g.run(200, () => m.phase === 'play');
    expect(g.world.getBlock(gate.x0, gate.y0, gate.z0)).toBe(0);
    expect(m.huntsLeft(seat)).toBe(1);
    // Whoever hunts is a little quicker, for this round only; runners are not.
    expect(a.p.stats.effects.get('speed')?.amplifier).toBe(0);
    for (const r of m.inIt) if (!m.isHunter(r)) expect(m.body(r)!.stats.effects.has('speed')).toBe(false);
    g.run(3000, () => m.round === 2);
    expect(m.round).toBe(2); expect(m.inIt.every((r) => !m.body(r)!.stats.effects.has('speed'))).toBe(true);
  });

  it('one touch and a runner is out: points for it, for lasting, for having them all, and for being first', () => {
    const { g, a, m, seat } = begin();
    a.ask({ do: 'hunt' });
    g.run(600, () => m.phase === 'play');
    const prey = m.runners(m.other(seat.team)), hit = (r: Seat) => {
      // From whichever side of them there is nothing in between: nobody is touched through a wall.
      const p = m.body(r)!, free = (dx: number, dz: number) => [0.6, 1.2].every((k) => [0, 1].every((h) => [-0.31, 0.31].every((w) => !g.world.getBlock(Math.floor(p.x + dx * k + (dx ? 0 : w)), Math.floor(p.y + h), Math.floor(p.z + dz * k + (dz ? 0 : w))))));
      const [dx, dz] = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).find(([x, z]) => free(x, z))!;
      put(m, seat, p.x + dx * 1.2, p.y, p.z + dz * 1.2, Math.atan2(dx, dz)); a.send({ t: 'attack', id: p.entityId } as never);
    };
    expect(prey.length).toBe(3);
    // Other hands do nothing: a mate cannot be tagged, and nobody loses hearts.
    const mate = m.runners(seat.team)[0], mp = m.body(mate)!;
    put(m, seat, mp.x + 1, mp.y, mp.z, Math.PI / 2); a.send({ t: 'attack', id: mp.entityId } as never);
    expect(mate.up).toBe(true);
    hit(prey[0]);
    expect(prey[0].up).toBe(false); expect(seat.kills).toBe(1); expect(seat.score).toBe(TAG_POINTS.tag); expect(m.body(prey[0])!.gameMode).toBe('spectator');
    const news = a.view.match!.news.filter((o) => o.what === 'out');
    expect(news).toMatchObject([{ how: 'tagged', pts: 6, left: 2, by: { id: 'a' }, who: { id: prey[0].id, team: prey[0].team } }]);
    // The same one again: nothing, and no second notice.
    a.send({ t: 'attack', id: m.body(prey[0])!.entityId } as never); g.run(2);
    expect(seat.kills).toBe(1); expect(a.view.match!.news.filter((o) => o.what === 'out').length).toBe(1);
    hit(prey[1]); g.run(12); hit(prey[2]);
    expect(seat.score).toBe(3 * TAG_POINTS.tag + TAG_POINTS.all + TAG_POINTS.first / 4);
    expect(m.runners(seat.team).every((r) => !r.up || r.score >= TAG_POINTS.first / 4)).toBe(true);
    // The other hunt goes on until time is up or they have all been tagged.
    if (m.phase === 'play') { g.run(20 * 61, () => m.phase !== 'play'); expect(m.phase).toBe('over'); }
    expect(m.won.length).toBe(1);
  });

  it('Runner Vision shows the hunter to whoever used it, for three seconds, and needs ten to rest', () => {
    const { g, a, m, seat } = begin();
    const b = g.join('watcher'); void b;
    g.run(700, () => m.phase === 'play');
    if (m.isHunter(seat)) return; // (chosen by lot: the test above is about hunters)
    const h = m.hunters.get(m.other(seat.team))!, use = () => a.send({ t: 'useItem', yaw: 0, pitch: 0, hand: 'main' } as never), eye = a.p.inventory.slots.findIndex((s) => s?.item === 'blockbound:ender_eye');
    a.send({ t: 'selectSlot', slot: eye } as never);
    use();
    expect(a.view.match!.outline).toEqual([h.id]);
    expect(a.p.inventory.slots[eye]?.count).toBe(1);
    expect([...g.server.entities.all()].some((e) => e.kind === 'thrown')).toBe(false);
    expect(g.hub.view(m.runners(seat.team).find((r) => r !== seat)!.id).match!.outline).toBeUndefined();
    const up = g.run(VISION + 5, () => !a.view.match?.outline || !seat.up);
    if (!seat.up) return;
    expect(Math.abs(up - VISION)).toBeLessThan(3);
    use(); expect(a.view.match!.outline).toBeUndefined();
    g.run(VISION_REST - VISION + 2, () => !seat.up);
    if (seat.up && m.phase === 'play') { use(); expect(a.view.match!.outline).toEqual([h.id]); }
  });
});
