import { writeFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { mcc } from './mccRig';
import { GAMES } from '../../src/mcc/games';
import { CRATE_EVERY, CRATE_FALL, GRACE, HEART_EVERY, LAST_STAND, SG_POINTS, type SurvivalGames } from '../../src/mcc/games/survivalGames';
import { SG_LOOT, pull } from '../../src/mcc/loot';
import { Ground, findWay, flood, type Spot } from '../../src/mcc/bots/ground';
import { Legs } from '../../src/mcc/bots/legs';
import type { BotClient } from '../../src/bot/BotClient';
import { soon } from '../../src/mcc/games/index';
import { canSeeBox } from '../../src/server/pvp';
import { AIR, AIRDROP_CRATE, BLOCKS, ENCHANTING_TABLE, IS_OPAQUE } from '../../src/world/blocks';
import { getItem } from '../../src/inventory/items';
import { PLANS } from '../../src/mcc/maps';
import { drawn } from '../../src/mcc/world';

soon.clear();
const MAPS = GAMES.survival_games.maps.map((m) => m.id);

describe('Survival Games', () => {
  it('has five maps and eight teams of four', () => {
    expect(MAPS.length).toBe(5);
    expect(GAMES.survival_games.modes[0]).toMatchObject({ teams: 8, size: 4 });
  });

  it.each(MAPS)('%s: every chest, table and crate can be walked to from every start, and nobody is caught anywhere', { timeout: 30_000 }, (map) => {
    const g = mcc({ wait: 0 }), a = g.join('a'), bad: string[] = [];
    a.ask({ do: 'play', choice: g.choice({ game: 'survival_games', mode: 'solo', map, rounds: 1 } as never) });
    g.run(400, () => g.match()?.phase === 'count');
    const m = g.match() as SurvivalGames, land = new Ground(g.world, 44, 128, 8, false), at = (s: { x: number; y?: number; h?: number; z: number }) => `${Math.floor(s.x) - m.ox},${s.y ?? s.h},${Math.floor(s.z) - m.oz}`;
    land.swims = true;
    land.learn(m.ox - 80, m.oz - 80, m.ox + 79, m.oz + 79);
    const spots = m.marks('start').map((q) => land.under(q.x, q.y, q.z)), sides = new Map<number, number>();
    expect(spots.length).toBe(32);
    for (const q of m.marks('start')) sides.set(q.of!, (sides.get(q.of!) ?? 0) + 1);
    expect([...sides.values()]).toEqual([4, 4, 4, 4, 4, 4, 4, 4]);
    const far = flood(land, spots[0]!, 9999, 8);
    spots.forEach((s, i) => { if (!s || !far.has(s)) bad.push(`start ${i} is cut off`); });
    for (const c of m.chests) {
      let ok = false;
      for (let dz = -2; dz <= 2 && !ok; dz++) for (let dx = -2; dx <= 2 && !ok; dx++) if (dx || dz) ok = land.spots(c.x + dx, c.z + dz).some((s) => s.kind !== 'ladder' && Math.abs(s.h - c.y) <= 2.1 && far.has(s) && canSeeBox(g.world, s.x + 0.5, s.h + 1.62, s.z + 0.5, c.x + 0.5, c.y + 0.9, c.z + 0.5, 0.3, 0.3));
      if (!ok) bad.push(`chest ${at(c)}`);
      if (!/chest/.test(BLOCKS[g.world.getBlock(c.x, c.y, c.z)].name)) bad.push(`no chest at ${at(c)}`);
    }
    for (const kind of ['table', 'drop']) for (const d of m.marks(kind)) if (![[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([x, z]) => { const s = land.under(d.x + x, d.y, d.z + z); return s && far.has(s); })) bad.push(`${kind} ${at(d)}`);
    expect(bad).toEqual([]);
    expect(m.chests.length).toBeGreaterThanOrEqual(80);
    expect(m.chests.filter((c) => c.tier === 2).length).toBeGreaterThanOrEqual(1);
    expect(m.marks('drop').length).toBeGreaterThanOrEqual(5);
    // (Marked is where one stands to use it. Each has books enough for the best enchantments close by.)
    expect(m.marks('table').length).toBe(2);
    for (const t of m.marks('table')) expect([0, 1, 2, 3, 4].flatMap((i) => [0, 1, 2, 3, 4].map((k) => g.world.getBlock(Math.floor(t.x) + i - 2, Math.floor(t.y), Math.floor(t.z) + k - 2))), at(t)).toContain(ENCHANTING_TABLE);
    // Fair: every side has as good as the same number of chests close by.
    const near = [...Array(8).keys()].map((k) => { const s = m.marks('start').find((q) => q.of === k)!; return m.chests.filter((c) => Math.hypot(c.x - s.x, c.z - s.z) < 32).length; });
    expect(Math.min(...near), near.join()).toBeGreaterThanOrEqual(6);
    // The ways turned round: from everywhere one gets to there is a way back. (A single ledge high up, from which one can only jump, does not count.)
    const back = new Map<number, Spot[]>();
    for (const s of far.spots) for (const e of land.ways(s).edges) { let l = back.get(e.to.n); if (!l) back.set(e.to.n, l = []); l.push(s); }
    const home = new Set([spots[0]!.n]), q = [spots[0]!];
    while (q.length) for (const s of back.get(q.pop()!.n) ?? []) if (!home.has(s.n)) { home.add(s.n); q.push(s); }
    expect(far.spots.filter((s) => !home.has(s.n) && Math.max(Math.abs(s.x - m.ox), Math.abs(s.z - m.oz)) < 76).map(at).length).toBeLessThanOrEqual(2);
  });

  /** A match with people in it and no bots, at play. */
  function play(names: string[], over: Record<string, unknown> = {}) {
    const g = mcc(), all = names.map((n) => g.join(n));
    expect(all[0].ask({ do: 'play', choice: g.choice({ game: 'survival_games', mode: 'solo', map: MAPS[0], rounds: 1, bots: false, ...over } as never) })).toBeNull();
    const m = g.match() as SurvivalGames;
    for (const o of all.slice(1)) expect(o.ask({ do: 'join', key: m.key })).toBeNull();
    all[0].ask({ do: 'begin' });
    g.run(600, () => m.phase === 'play');
    expect(m.phase).toBe('play');
    return { g, m, all, seat: (n: string) => m.seats.find((s) => s.id === n)! };
  }
  /** Time goes on by itself, without all the ticks between. */
  const at = (m: SurvivalGames, t: number) => { m.played = t; };

  it('begins with nothing in hand, and 25 seconds in which nobody can hurt anybody', () => {
    const { g, m, all: [a, b] } = play(['a', 'b']);
    for (const o of [a, b]) expect(o.p.inventory.slots.filter(Boolean)).toEqual([]);
    const beside = () => { g.server.teleport(b.p, a.p.x, a.p.y, a.p.z - 1.5); b.p.stats.health = 20; g.run(12); };
    beside(); a.p.yaw = 0; a.p.pitch = 0;
    a.send({ t: 'attack', id: b.p.entityId } as never); g.run(2);
    expect(b.p.stats.health).toBe(20);
    expect(a.view.match!.task).toMatch(/Nobody can be hurt for \d+ s/);
    while (m.played <= GRACE) g.run(1);
    beside(); a.p.yaw = 0; a.p.pitch = 0;
    a.send({ t: 'attack', id: b.p.entityId } as never); g.run(2);
    expect(b.p.stats.health).toBeLessThan(20);
  });

  it('never lets anybody hurt their own team', () => {
    const { g, m, seat } = play(['a', 'b', 'c'], { mode: 'duos' });
    while (m.played <= GRACE) g.run(1);
    const mate = m.seats.find((s) => s.id !== 'a' && s.team === seat('a').team), other = m.seats.find((s) => s.team !== seat('a').team)!;
    if (mate) expect(m.allied('a', mate.id)).toBe(true);
    expect(m.allied('a', other.id)).toBe(false);
  });

  it('counts what MCC counts: 65 for an elimination, 3 for everybody else who goes, and the places', () => {
    const { g, m, all: [a, b, c], seat } = play(['a', 'b', 'c']);
    while (m.played <= GRACE) g.run(1);
    g.server.strike(b.p, 100, 'player', a.p as never); g.run(3);
    expect(seat('b').up).toBe(false);
    expect([seat('a').score, seat('b').score, seat('c').score]).toEqual([SG_POINTS.kill + 3, SG_POINTS.place[2], 3]);
    g.server.strike(c.p, 100, 'player', a.p as never); g.run(3);
    expect(seat('a').score).toBe(2 * SG_POINTS.kill + 6 + SG_POINTS.place[0]);
    expect(seat('c').score).toBe(3 + SG_POINTS.place[1]);
    expect(m.phase).not.toBe('play');
    g.run(1200, () => g.outcomes.length >= 3);
    // Once each, and the one who was left has won.
    expect(g.outcomes.length).toBe(3);
  });

  it('what somebody carried lies where they were put out', () => {
    const { g, m, all: [a, b] } = play(['a', 'b', 'c']);
    while (m.played <= GRACE) g.run(1);
    b.p.inventory.slots[3] = { item: 'blockbound:golden_apple', count: 2 };
    g.server.strike(b.p, 100, 'player', a.p as never); g.run(3);
    expect([...g.server.entities.items.values()].map((e) => (e as unknown as { stack: { item: string } }).stack.item)).toContain('blockbound:golden_apple');
  });

  it('sends a crate every 90 seconds, five in all; it needs eight seconds by hand and is paid once, shared by the team', () => {
    const { g, m, all: [a], seat } = play(['a', 'b', 'c'], { mode: 'duos' });
    const mates = m.inIt.filter((s) => s.team === seat('a').team).length;
    for (const p of [...g.server.players.values()]) p.stats.health = 20;
    at(m, CRATE_EVERY - 2); g.run(3);
    expect(a.view.match!.drops).toMatchObject([{ n: 1, state: 'falling' }]);
    const d = m.drops[0];
    expect(g.world.getBlock(d.x, d.y, d.z)).toBe(AIR);
    expect(Math.hypot(d.x - m.ox, d.z - m.oz)).toBeLessThan(54);
    expect(m.mayBreak(d.x, d.y, d.z)).toBe(false);
    g.run(CRATE_FALL + 2);
    expect(g.world.getBlock(d.x, d.y, d.z)).toBe(AIRDROP_CRATE);
    expect(m.drops[0].state).toBe('landed');
    // By hand, and with the best pickaxe and axe as well: no faster.
    const block = BLOCKS[AIRDROP_CRATE];
    expect(block.hardness * 1.5).toBeCloseTo(8);
    g.server.teleport(a.p, d.x + 0.5, d.y, d.z + 2); g.run(5);
    const was = seat('a').score;
    a.send({ t: 'startBreak', x: d.x, y: d.y, z: d.z }); g.run(162); a.send({ t: 'breakBlock', x: d.x, y: d.y, z: d.z }); g.run(3);
    expect(g.world.getBlock(d.x, d.y, d.z)).toBe(AIR);
    expect(m.drops[0].state).toBe('broken');
    expect(seat('a').score - was).toBe(SG_POINTS.crate / mates);
    a.send({ t: 'breakBlock', x: d.x, y: d.y, z: d.z }); g.run(3);
    expect(seat('a').score - was).toBe(SG_POINTS.crate / mates);
    for (let n = 2; n <= 7; n++) { for (const p of g.server.players.values()) p.stats.health = 20; at(m, n * CRATE_EVERY - 2); if (m.phase === 'play') g.run(3); }
    expect(Math.max(...m.drops.map((o) => o.n))).toBeLessThanOrEqual(5);
  });

  it('the land stays as it is: nothing can be dug, built or blown up, but chests and tables open', () => {
    const { g, m, all: [a], seat } = play(['a', 'b']);
    const c = m.chests[0], x = Math.floor(a.p.x), y = Math.floor(a.p.y) - 1, z = Math.floor(a.p.z), was = g.world.getBlock(x, y, z);
    expect([m.mayBreak(x, y, z), m.mayPlace(), m.mayBlast(), m.mayBreak(c.x, c.y, c.z)]).toEqual([false, false, false, false]);
    a.send({ t: 'startBreak', x, y, z }); g.run(300); a.send({ t: 'breakBlock', x, y, z }); g.run(2);
    expect(g.world.getBlock(x, y, z)).toBe(was);
    expect(m.clicked(seat('a'), c.x, c.y, c.z)).toBe(false); // (not kept from them: it opens)
    const t = m.marks('table')[0];
    expect(m.clicked(seat('a'), Math.floor(t.x), Math.floor(t.y), Math.floor(t.z))).toBe(false);
  });

  it('levels to enchant with never run out', () => {
    const { g, all: [a] } = play(['a', 'b']);
    g.run(25);
    expect(a.p.stats.xp.level).toBeGreaterThanOrEqual(60);
    a.p.stats.xp.level = 3; g.run(25);
    expect(a.p.stats.xp.level).toBeGreaterThanOrEqual(60);
  });

  it('closes a square border, and at the last stand takes half a heart every three seconds down to one, which everybody gets back afterwards', () => {
    const { g, m, all: [a, b] } = play(['a', 'b']);
    expect(m.outside(m.ox + 0.5 + 74, m.oz + 0.5 + 74)).toBe(0);
    expect(a.view.match!.ring).not.toHaveProperty('round');
    for (const o of [a, b]) g.server.teleport(o.p, m.ox + 0.5 + (o === a ? 0 : 3), 110, m.oz + 0.5);
    for (let x = -3; x <= 6; x++) for (let z = -3; z <= 3; z++) g.world.setBlock(m.ox + x, 109, m.oz + z, 1);
    at(m, LAST_STAND - 1);
    g.run(41);
    expect(a.p.stats.maxHealth).toBe(20);
    g.run(HEART_EVERY * 4);
    expect(a.p.stats.maxHealth).toBeLessThanOrEqual(16);
    expect(a.p.stats.health).toBeLessThanOrEqual(a.p.stats.maxHealth);
    at(m, LAST_STAND + HEART_EVERY * 30); g.run(21);
    expect(a.p.stats.maxHealth).toBe(2);
    g.server.strike(b.p, 100, 'player', a.p as never); g.run(3);
    expect(a.p.stats.maxHealth).toBe(20);
    expect(b.p.stats.maxHealth).toBe(20);
  });

  it('only has loot there is, and neither iron chestplates nor iron axes', () => {
    const seen = new Set<string>();
    let n = 1; const r = () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
    for (const t of SG_LOOT) for (let i = 0; i < 600; i++) for (const s of pull(t, r)) { seen.add(s.item); expect(getItem(s.item), s.item).toBeTruthy(); expect(s.count).toBeGreaterThan(0); expect(s.count).toBeLessThanOrEqual(getItem(s.item)!.maxStack ?? 64); }
    expect(seen.has('blockbound:iron_chestplate') || seen.has('blockbound:iron_axe')).toBe(false);
    for (const i of ['lapis_lazuli', 'golden_apple', 'wind_charge', 'chorus_fruit', 'bow', 'arrow', 'bread']) expect(seen.has(`blockbound:${i}`), i).toBe(true);
  });

  it('chests are filled anew for every round', () => {
    const { g, m } = play(['a', 'b'], { rounds: 2 });
    const inside = () => m.chests.map((c) => g.server.blockEntities.chestAt(c.x, c.y, c.z)!.items.filter(Boolean).length);
    expect(inside().every((n) => n > 1)).toBe(true);
    for (const c of m.chests) g.server.blockEntities.chestAt(c.x, c.y, c.z)!.items.fill(null);
    while (m.played <= GRACE) g.run(1);
    const b = m.seats.find((s) => s.id === 'b')!;
    g.server.strike(m.body(b)!, 100, 'generic'); g.run(1200, () => m.round === 2 && m.phase === 'play');
    expect(m.round).toBe(2);
    expect(inside().every((n) => n > 1)).toBe(true);
  });

  it('plays with 32: three bots beside the player and seven teams of four, who search, arm themselves and go for one another', { timeout: 60_000 }, () => {
    const g = mcc({ bots: 32 }), a = g.join('a');
    a.ask({ do: 'play', choice: g.choice({ game: 'survival_games', mode: 'squads', map: MAPS[0], rounds: 1, level: 'normal' } as never) });
    const m = g.match() as SurvivalGames;
    g.run(600, () => m.phase === 'play');
    expect(m.inIt.length).toBe(32);
    const sides = new Map<string, number>(); for (const s of m.inIt) sides.set(s.team, (sides.get(s.team) ?? 0) + 1);
    expect([...sides.values()]).toEqual([4, 4, 4, 4, 4, 4, 4, 4]);
    expect(g.match().inIt.filter((s) => s.bot).every((s) => s.name.startsWith('[BOT] '))).toBe(true);
    expect(new Set(m.inIt.map((s) => s.name)).size).toBe(32);
    g.run(GRACE, () => m.phase !== 'play');
    // Nobody is put out while nobody can be hurt (but for a fall).
    expect(m.inIt.filter((s) => s.up).length).toBeGreaterThanOrEqual(30);
    g.run(70 * 20, () => m.phase !== 'play');
    const bots = m.inIt.filter((s) => s.bot), armed = bots.filter((s) => s.up && m.body(s)!.inventory.slots.some((o) => /sword|axe|bow/.test(o?.item ?? '')));
    expect(armed.length).toBeGreaterThan(bots.filter((s) => s.up).length * 0.8);
    expect(bots.filter((s) => s.up && (m.body(s)!.inventory.armor ?? []).filter(Boolean).length >= 2).length).toBeGreaterThan(8);
    expect(m.inIt.reduce((n, s) => n + s.kills, 0)).toBeGreaterThan(0);
  });

  it('bots play a whole match to its end within the time', { timeout: 60_000 }, () => {
    const g = mcc(), a = g.join('a');
    a.ask({ do: 'play', choice: g.choice({ game: 'survival_games', mode: 'solo', map: MAPS[0], rounds: 1, level: 'normal' } as never) });
    const m = g.match() as SurvivalGames;
    g.run(14 * 60 * 20, () => m.phase === 'done' || m.closing);
    expect(['done', 'over']).toContain(m.phase);
    const ends = a.view.match!.results!;
    expect(ends.length).toBe(8);
    expect(ends[0].score).toBeGreaterThan(ends[7].score);
  });
});

describe('how bots run', () => {
  it('keeps its speed over hills: a good deal quicker than stopping on every step, at hardly less than full speed on open land', { timeout: 60_000 }, () => {
    const g = mcc({ bots: 32 }), a = g.join('a');
    a.ask({ do: 'play', choice: g.choice({ game: 'survival_games', mode: 'squads', map: 'harvest', rounds: 1, level: 'hard' } as never) });
    const m = g.match() as SurvivalGames;
    g.run(600, () => m.phase === 'play');
    const all = (g.hub.botsOf(m) as BotClient[]).slice(0, 24), ground = (all[0] as unknown as { brain: { ground: Ground } }).brain.ground, spot = (x: number, z: number) => { for (let y = 120; y > 50; y--) { const s = ground.under(m.ox + x + 0.5, y, m.oz + z + 0.5); if (s?.kind === 'floor') return s; } return null; };
    // Every one of them straight through the land by itself, half of them as they used to run.
    const took = [[0, 0], [0, 0]];
    all.forEach((b, i) => {
      const legs = new Legs(ground), turn = (i >> 1) * 0.55, far = 62, from = spot(Math.round(Math.cos(turn) * far), Math.round(Math.sin(turn) * far)), to = spot(Math.round(-Math.cos(turn) * 22), Math.round(-Math.sin(turn) * 22)), side = i % 2;
      legs.flows = side ? 1 : null;
      if (from && to) g.server.teleport(b.player, from.x + 0.5, from.h, from.z + 0.5);
      let there = !from || !to || !findWay(ground, from, { x: to.x + 0.5, y: to.h, z: to.z + 0.5 }, { drop: 3, most: 9000 }, 1).whole, was: { x: number; z: number } | null = null;
      b.passes = true;
      (b as unknown as { brain: { play(me: BotClient): void } }).brain = { play: (me) => {
        me.input.releaseAll();
        const p = me.physics;
        if (there) return;
        if (was) { const d = Math.hypot(p.x - was.x, p.z - was.z); if (d < 1) { took[side][0] += d; took[side][1]++; } }
        was = { x: p.x, z: p.z };
        if (legs.go(me, { x: to!.x + 0.5, y: to!.h, z: to!.z + 0.5 }, { drop: 3, most: 3000 }, 1) === 'there') there = true;
      } };
    });
    g.run(20 * 14, () => m.phase !== 'play');
    const [before, now] = took.map(([d, n]) => 20 * d / n);
    if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify([before, now, took]));
    expect(now).toBeGreaterThan(before * 1.15);
    expect(now).toBeGreaterThan(5.3);
  });
});

describe('where crates come down', () => {
  it('is open ground under open sky on every map', () => {
    for (const p of PLANS.filter((q) => q.game === 'survival_games')) {
      const c = drawn(p), spots = c.marks.drop;
      expect(spots.length, p.id).toBeGreaterThanOrEqual(9);
      for (const m of spots) {
        const x = Math.floor(m.x), z = Math.floor(m.z);
        expect(IS_OPAQUE[c.at(x, m.y - 1, z)], `${p.id} ${x},${m.y},${z}`).toBe(1);
        for (let y = m.y; y < m.y + 60; y++) expect(c.at(x, y, z), `${p.id} ${x},${y},${z}`).toBe(AIR);
      }
      expect(new Set(spots.map((m) => `${m.x},${m.z}`)).size, p.id).toBe(spots.length);
    }
  });
});

describe('a host that cannot keep up', () => {
  it('lets bots far from every person take longer steps, and goes back to all of them when it can', { timeout: 60_000 }, () => {
    let clock = 1000, step = 50;
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => clock);
    try {
      const g = mcc({ wait: 0 }), a = g.join('a');
      a.ask({ do: 'play', choice: g.choice({ game: 'survival_games', mode: 'squads', map: 'crossroads', rounds: 1 } as never) });
      const run = (n: number) => { for (let i = 0; i < n; i++) { clock += step; g.run(1); } };
      run(200);
      expect(g.hub.resting).toBe(0);
      step = 90;
      run(200);
      expect(g.hub.resting).toBe(5);
      // Those near somebody still act every tick.
      const m = g.match(), acted = new Map<string, number>(), bots = g.hub.botsOf(m);
      for (const b of bots) { const was = b.tick.bind(b); b.tick = () => { acted.set(b.player.id, (acted.get(b.player.id) ?? 0) + 1); was(); }; }
      g.run(120, () => m.phase === 'play');
      acted.clear();
      const near = (b: (typeof bots)[number]) => Math.max(Math.abs(b.player.x - a.p.x), Math.abs(b.player.z - a.p.z)), close = bots.filter((b) => near(b) < 30), far = bots.filter((b) => near(b) > 70);
      run(30);
      expect(close.length).toBeGreaterThan(0); expect(far.length).toBeGreaterThan(0);
      for (const b of close) expect(acted.get(b.player.id)).toBe(30);
      for (const b of far) expect(acted.get(b.player.id) ?? 0).toBeLessThanOrEqual(6);
      step = 50;
      run(1200);
      expect(g.hub.resting).toBe(0);
    } finally { spy.mockRestore(); }
  });
});
