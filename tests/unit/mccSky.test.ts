import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { mcc } from './mccRig';
import { GAMES } from '../../src/mcc/games';
import { concreteOf, SKY_POINTS, SKY_TOP, type SkyBattle } from '../../src/mcc/games/skyBattle';
import type { RaiderBrain } from '../../src/mcc/bots/raider';
import { flood } from '../../src/mcc/bots/legs';
import { soon } from '../../src/mcc/games/index';
import { BLOCKS } from '../../src/world/blocks';

soon.clear();
const MAPS = GAMES.sky_battle.maps.map((m) => m.id), OUT = process.env.SKY_OUT;

describe('Sky Battle', () => {
  it.each(MAPS)('%s: eight fair islands, every chest to be got at, and nothing without ground under it', (map) => {
    const g = mcc(), a = g.join('a');
    expect(a.ask({ do: 'play', choice: g.choice({ game: 'sky_battle', mode: 'solo', map, rounds: 1 } as never) })).toBeNull();
    g.run(3);
    const m = g.match() as SkyBattle, bad: string[] = [], land = m.land, rel = (x: number, z: number) => `${Math.floor(x) - m.ox},${Math.floor(z) - m.oz}`;
    land.clear();
    expect(m.marks('start').length).toBe(32);
    const tiers = new Map<number, number[]>();
    for (const c of m.chests) {
      tiers.set(c.of, [...(tiers.get(c.of) ?? []), c.tier]);
      if (!/chest/.test(BLOCKS[g.world.getBlock(c.x, c.y, c.z)].name)) bad.push(`no chest at ${rel(c.x, c.z)} but ${BLOCKS[g.world.getBlock(c.x, c.y, c.z)].name}`);
      if (g.world.getBlock(c.x, c.y + 1, c.z) && BLOCKS[g.world.getBlock(c.x, c.y + 1, c.z)].opaque) bad.push(`chest shut at ${rel(c.x, c.z)}`);
    }
    for (let k = 0; k < 8; k++) if (String(tiers.get(k)) !== '0,0,0') bad.push(`isle ${k} has ${tiers.get(k)}`);
    if (![...tiers.values()].flat().includes(4)) bad.push('no best chest');
    for (const s of m.marks('start')) {
      const at = land.under(s.x, s.y, s.z);
      if (!at || Math.abs(at.h - s.y) > 0.1) { bad.push(`start ${s.of} at ${rel(s.x, s.z)} has no ground: ${at?.h}`); continue; }
      const mine = flood(land, at, 40, 3), own = m.chests.filter((c) => c.of === s.of);
      for (const c of own) if (!mine.spots.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < 2.1 && Math.abs(o.h - c.y) < 1.7)) bad.push(`isle ${s.of}: chest ${rel(c.x, c.z)} cannot be walked to from ${rel(s.x, s.z)}`);
      if (mine.size < 40) bad.push(`isle ${s.of}: only ${mine.size} places from ${rel(s.x, s.z)}`);
      // And back again from wherever one got to: no pit to be caught in.
      for (const c of own) for (const o of mine.spots) if (o.kind === 'floor' && Math.hypot(o.x - c.x, o.z - c.z) < 1.1 && Math.abs(o.h - c.y) < 0.6 && !flood(land, o, 90, 3).has(at)) bad.push(`isle ${s.of}: no way back from the chest ${rel(c.x, c.z)} at ${c.y}`);
    }
    // On the others: from where a bridge arrives, to every chest there.
    for (const q of m.marks('isle').filter((o) => (o.of ?? 0) >= 10)) {
      const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => land.under(q.x + dx, q.y, q.z + dz)).find((o) => o && Math.abs(o.h - q.y) < 1.1);
      if (!beside) { bad.push(`nobody can stand beside ${q.of} ${rel(q.x, q.z)}`); continue; }
      const mine = flood(land, beside, 160, 3), rim = mine.spots.filter((spot) => land.ways(spot).open.length).length;
      if (!rim) bad.push(`isle ${q.of} from ${rel(q.x, q.z)} has no edge to build from`);
      for (const c of m.chests.filter((o) => o.of === q.of)) if (!mine.spots.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < 2.1 && Math.abs(o.h - c.y) < 1.7)) bad.push(`isle ${q.of}: chest ${rel(c.x, c.z)} at ${c.y} cannot be walked to from ${rel(q.x, q.z)}`);
      for (const c of m.chests.filter((o) => o.of === q.of)) for (const o of mine.spots) if (o.kind === 'floor' && Math.hypot(o.x - c.x, o.z - c.z) < 1.1 && Math.abs(o.h - c.y) < 0.6 && !flood(land, o, 160, 3).has(beside)) bad.push(`isle ${q.of}: no way back from the chest ${rel(c.x, c.z)} at ${c.y}`);
    }
    if (OUT) writeFileSync(`${OUT}-${map}.txt`, [...new Set(bad)].join('\n'));
    expect([...new Set(bad)]).toEqual([]);
  });

  /** A round with people in it and no bots, at play. */
  function play(names: string[], over: Record<string, unknown> = {}) {
    const g = mcc(), all = names.map((n) => g.join(n));
    expect(all[0].ask({ do: 'play', choice: g.choice({ game: 'sky_battle', mode: 'solo', map: MAPS[0], rounds: 1, bots: false, ...over } as never) })).toBeNull();
    const m = g.match() as SkyBattle;
    for (const o of all.slice(1)) expect(o.ask({ do: 'join', key: m.key })).toBeNull();
    all[0].ask({ do: 'begin' });
    g.run(600, () => m.phase === 'play');
    expect(m.phase).toBe('play');
    return { g, m, all, seat: (n: string) => m.seats.find((s) => s.id === n)! };
  }

  it('starts everyone on an island of their own with sword, bow, pickaxe and blocks of their colour, and with the same in the chests', () => {
    const { g, m, all } = play(['a', 'b', 'c']);
    const isles = all.map(({ p }) => m.marks('start').reduce((n, q) => (Math.hypot(q.x - p.x, q.z - p.z) < Math.hypot(n.x - p.x, n.z - p.z) ? q : n)).of);
    expect(new Set(isles).size).toBe(3);
    for (const { p, id } of all) {
      const has = p.inventory.slots.slice(0, 9).map((s) => s?.item.slice(11) ?? '-');
      expect(has.slice(0, 5)).toEqual(['stone_sword', concreteOf(m.seats.find((s) => s.id === id)!.team), 'bow', 'iron_pickaxe', 'arrow']);
    }
    const inside = (c: { x: number; y: number; z: number }) => g.server.blockEntities.chestAt(c.x, c.y, c.z)!.items.filter(Boolean).map((s) => `${s!.count} ${s!.item}`).sort().join(', ');
    const of = (k: number) => m.chests.filter((c) => c.of === k && !c.tier).map(inside);
    for (let k = 1; k < 8; k++) expect(of(k)).toEqual(of(0));
    expect(of(0).every(Boolean)).toBe(true);
    // Better things lie further in.
    expect(m.chests.filter((c) => c.tier === 4).map(inside).join()).toMatch(/diamond/);
  });

  it('blocks never run out, chests cannot be broken, and nobody builds on top of the world', () => {
    const { g, m, all: [a], seat } = play(['a', 'b']);
    const own = `blockbound:${concreteOf(seat('a').team)}`, count = () => a.p.inventory.slots.reduce((n, s) => n + (s?.item === own ? s.count : 0), 0);
    for (let k = 0; k < 6; k++) { for (const s of a.p.inventory.slots) if (s?.item === own) s.count = Math.max(1, s.count - 40); g.run(12); }
    expect(count()).toBeGreaterThanOrEqual(48);
    expect(count()).toBeLessThanOrEqual(130);
    const c = m.chests[0];
    expect(m.mayBreak(c.x, c.y, c.z)).toBe(false);
    expect(m.mayBreak(c.x, c.y - 1, c.z)).toBe(true);
    expect(m.mayPlace(m.ox, SKY_TOP, m.oz)).toBe(true);
    expect(m.mayPlace(m.ox, SKY_TOP + 1, m.oz)).toBe(false);
    expect(m.mayPlace(m.ox + 100, 80, m.oz)).toBe(false);
  });

  it('counts what MCC counts: 40 for putting somebody out, 2 for each one outlived, 50 for the last, and the places; whoever hit last gets the fall', () => {
    const { g, m, all: [a, b, c], seat } = play(['a', 'b', 'c']);
    // b falls by itself.
    g.server.teleport(b.p, b.p.x, m.plan.kill - 3, b.p.z);
    g.run(5);
    expect(seat('b').up).toBe(false);
    expect([seat('a').score, seat('c').score]).toEqual([SKY_POINTS.outlive, SKY_POINTS.outlive]);
    // c is hit by a, and then falls.
    g.server.strike(c.p, 2, 'player', a.p as never);
    g.run(2);
    g.server.teleport(c.p, c.p.x, m.plan.kill - 3, c.p.z);
    g.run(5);
    expect(seat('c').up).toBe(false);
    expect(seat('a').kills).toBe(1);
    expect(seat('a').score).toBe(SKY_POINTS.outlive * 2 + SKY_POINTS.kill + SKY_POINTS.last + SKY_POINTS.place[0]);
    // And each side by how long it lasted.
    expect(seat('c').score).toBe(SKY_POINTS.outlive + SKY_POINTS.place[1]);
    expect(seat('b').score).toBe(SKY_POINTS.place[2]);
    expect(['round', 'over', 'done']).toContain(m.phase);
  });

  it('closes the border on time and hurts who stays outside, until there is nowhere left', () => {
    const { g, m, all: [a, b] } = play(['a', 'b']);
    expect(m.halfAt()).toBe(75);
    const heal = () => { for (const o of [a, b]) o.p.stats.health = 20; }, centre = (o: typeof a) => { g.server.teleport(o.p, m.ox + 0.5, 100, m.oz + 0.5); o.p.stats.health = 20; };
    // Something to stand on, high over the middle.
    for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) g.world.setBlock(m.ox + x, 99, m.oz + z, 1);
    centre(a);
    // It is a circle, and there is a lid on it that comes down with it: as at MCC it closes in from the sides and from above.
    expect(m.outside(m.ox + 0.5 + 60, m.oz + 0.5 + 60)).toBeCloseTo(Math.hypot(60, 60) - 75);
    expect(a.view.match!.ring).toMatchObject({ round: true, from: 75, lid: { from: 130, to: 130 } });
    while (m.halfAt() > 49 && m.played < 3000) { heal(); g.run(20); }
    expect(m.played).toBeLessThan(2400);
    expect(a.view.match!.ring).toMatchObject({ round: true, to: 48, lid: { from: 130, to: SKY_TOP + 1 } });
    expect(m.lidAt()).toBeLessThan(114);
    // b still stands on the island it started on, outside by now or soon.
    const out = () => m.outside(b.p.x, b.p.z);
    while (out() < 2 && m.played < 3400) { heal(); g.run(20); }
    expect(out()).toBeGreaterThan(1);
    b.p.stats.health = 20; a.p.stats.health = 20;
    g.run(60);
    expect(b.p.stats.health).toBeLessThan(18);
    expect(a.p.stats.health).toBe(20);
    // And above the lid one is as much outside as beside it.
    for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) g.world.setBlock(m.ox + x, 118, m.oz + z, 1);
    g.server.teleport(a.p, m.ox + 0.5, 119, m.oz + 0.5); heal(); g.run(60);
    expect(a.p.stats.health).toBeLessThan(18);
  });

  it('leaves what somebody carried where they were put out, but not their blocks', () => {
    const { g, all: [a, b], seat } = play(['a', 'b', 'c']);
    b.p.inventory.slots[7] = { item: 'blockbound:golden_apple', count: 2 };
    g.server.strike(b.p, 100, 'player', a.p as never);
    g.run(3);
    expect(seat('b').up).toBe(false);
    const lying = [...g.server.entities.items.values()].map((e) => (e as unknown as { stack: { item: string } }).stack.item);
    expect(lying).toContain('blockbound:golden_apple');
    expect(lying.some((i) => i.endsWith('_concrete'))).toBe(false);
  });

  it('bots search chests, build their way over the void and fight it out within the time', { timeout: 60_000 }, () => {
    const g = mcc(), a = g.join('a');
    a.ask({ do: 'play', choice: g.choice({ game: 'sky_battle', mode: 'solo', map: MAPS[0], rounds: 1, level: 'normal' } as never) });
    const m = g.match() as SkyBattle;
    g.run(600, () => m.phase === 'play');
    const brains = [...(g.hub as unknown as { bots: Map<string, { brain: RaiderBrain }> }).bots.values()].map((b) => b.brain);
    expect(brains.length).toBe(7);
    // The person stands still.
    let falls = 0;
    const news = m.news.bind(m);
    m.news = (o, to) => { if ((o as { how?: string }).how === 'fell') falls++; news(o, to); };
    g.run(m.roundTicks + 200, () => m.phase !== 'play');
    expect(m.phase).not.toBe('play');
    // No rush: they search first, and it takes its time.
    expect(m.played).toBeGreaterThan(60 * 20);
    expect(m.sidesUp().length).toBeLessThanOrEqual(1);
    expect(brains.reduce((n, b) => n + b.opened, 0)).toBeGreaterThan(7 * 3);
    expect(brains.filter((b) => b.bridges > 0).length).toBeGreaterThanOrEqual(5);
    expect(falls).toBeLessThanOrEqual(4);
  });
});
