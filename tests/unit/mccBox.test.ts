import { describe, expect, it } from 'vitest';
import { getItem } from '../../src/inventory/items';
import { BOX_MAPS, boxKit } from '../../src/mcc/boxKits';
import { BOX_KITS, GAMES } from '../../src/mcc/games';
import { mcc } from './mccRig';
import { LOCKED, woolOf, type BattleBox } from '../../src/mcc/games/battleBox';
import { BoxTeam } from '../../src/mcc/bots/boxTeam';
import type { BoxBrain } from '../../src/mcc/bots/boxBrain';
import { writeFileSync } from 'node:fs';

describe('Battle Box', () => {
  it.each(BOX_MAPS)('bots play a whole match on %s, it is counted once, and everything is put back', (map) => {
    const g = mcc(), a = g.join('a'), log: string[] = [];
    expect(a.ask({ do: 'play', choice: g.choice({ game: 'battle_box', mode: '4v4', map, rounds: 3 }) })).toBeNull();
    g.run(3);
    const m = g.match() as BattleBox;
    expect(m.seats.length).toBe(8);
    expect(new Set(m.seats.filter((s) => s.team === 'red')).size).toBe(4);
    const start = g.world.getBlock(m.ox, 64, m.oz);
    let round = 0;
    const n = g.run(20 * 60 * 12, () => { if (m.round !== round || m.phase === 'over' && log.at(-1) !== `over${round}`) { round = m.round; log.push(m.phase === 'over' ? `over${round}` : `${round} ${m.phase}`); if (m.phase === 'over') log.splice(-1, 0, `t${m.played} ${m.view('a').news.map((f) => f.what === 'out' ? `${f.by?.name ?? ''} ${f.how} ${f.who!.name}` : f.text).join('; ')}`); } return m.closing; });
    writeFileSync(`/tmp/claude-0/s/940779227825/scratchpad/box-${map}.txt`, `${n}\n${log.join('\n')}\n${m.seats.map((s) => `${s.name} ${s.team} ${s.score} k${s.kills} d${s.deaths}`).join('\n')}\n${JSON.stringify(g.outcomes)}`);
    expect(m.closing).toBe(true);
    expect(g.outcomes.length).toBe(1);
    g.run(30);
    expect(g.hub.matches.length).toBe(0);
    expect(g.hub.botCount).toBe(0);
    expect(g.world.getBlock(m.ox, 64, m.oz)).toBe(start);
    expect(a.view.at).toBe('lobby');
  }, 120_000);

  const begin = (over = {}) => {
    const g = mcc(), a = g.join('a');
    expect(a.ask({ do: 'play', choice: g.choice({ game: 'battle_box', mode: '4v4', map: 'crossfire', rounds: 3, ...over }) })).toBeNull();
    g.run(3);
    const m = g.match() as BattleBox, seat = m.seat('a')!;
    return { g, a, m, seat, wall: (kit: string) => m.stands().find((o) => o.team === seat.team && o.kit === kit)! };
  };
  /** Up to a kit on the wall, and a click on it. */
  const click = (o: ReturnType<typeof begin>, kit: string) => {
    const w = o.wall(kit), z = w.z + (w.yaw ? -2 : 2);
    o.g.server.teleport(o.a.p, w.x, w.y - 1, z, w.yaw);
    o.a.send({ t: 'move', x: w.x, y: w.y - 1, z, yaw: w.yaw, pitch: 0, onGround: true, flying: false, sprinting: false, sneaking: false, tp: o.a.p.teleportId } as never);
    o.a.send({ t: 'placeBlock', x: Math.floor(w.x), y: w.y, z: Math.floor(w.z), face: 0 } as never);
  };
  const has = (p: { inventory: { slots: ({ item: string } | null)[] } }, item: string) => p.inventory.slots.some((s) => s?.item === `blockbound:${item}`);

  it('begins in the team room: a click takes a kit off the wall, a side has one of each, and only then does the glass go', () => {
    const o = begin(), { g, a, m, seat } = o, gate = m.zones('gate')[m.end(seat.team)], glass = () => g.world.getBlock(gate.x0, gate.y0, gate.z0);
    expect(m.phase).toBe('count');
    expect(m.frozen(seat)).toBe(false);
    expect(m.inZone('room', a.p.x, a.p.y, a.p.z)).toBe(true);
    expect(a.view.match!.kits!.map((k) => k.by)).toEqual([undefined, undefined, undefined, undefined, undefined]);
    // The bots of one's own side wait; those of the other choose.
    // (Each after a while of its own, and it walks there: all of them long before the glass goes.)
    const theirs = () => m.free(seat.team === 'red' ? 'blue' : 'red').length;
    g.run(300, () => theirs() === 1 || m.timer <= 95);
    expect(theirs()).toBe(1);
    expect(m.free(seat.team).length).toBe(5);
    click(o, 'flanker');
    expect(m.kitOf(seat)).toBe('flanker');
    expect(a.p.inventory.armor.map((s) => s?.item ?? null)).toEqual([null, null, null, 'blockbound:leather_boots']);
    expect(has(a.p, 'swiftness_potion') && has(a.p, 'shears') && has(a.p, 'bow') && has(a.p, 'red_wool') === (seat.team === 'red')).toBe(true);
    click(o, 'healer');
    expect(m.kitOf(seat)).toBe('healer');
    expect(has(a.p, 'swiftness_potion')).toBe(false);
    expect(m.free(seat.team)).toContain('flanker');
    // Nothing is thrown away or built in there, and nobody gets out.
    a.send({ t: 'drop', all: false } as never);
    expect([...g.server.entities.all()].filter((e) => m.owns(e.x, e.z)).length).toBe(0);
    g.run(20 * 12, () => m.timer <= 61);
    expect(glass()).not.toBe(0);
    const calls: string[] = [];
    g.run(70, () => { const c = a.view.match!.call; if (calls.at(-1) !== c.big) calls.push(c.big); return m.phase === 'play'; });
    // Everybody in the arena has a kit, and no side has one of them twice.
    for (const t of m.sidesOf()) {
      const kits = m.inIt.filter((s) => s.team === t).map((s) => m.kitOf(s));
      expect(kits.every(Boolean)).toBe(true);
      expect(new Set(kits).size).toBe(4);
    }
    expect(calls.slice(-4)).toEqual(['3', '2', '1', 'Go!']);
    expect(a.view.match!.call.big).toBe('Go!');
    expect(glass()).toBe(0);
    expect(m.marks('potion').every((p) => m.potionThere(p.x, p.z))).toBe(true);
  });

  it('gives a bot\'s kit to a player who wants it, but not another player\'s, nor after some of it is used', () => {
    const g = mcc(), a = g.join('a'), b = g.join('b');
    g.parties.push(['a', 'b']);
    a.ask({ do: 'play', choice: g.choice({ game: 'battle_box', mode: '4v4', map: 'overgrown', rounds: 3 }) });
    g.run(3);
    const m = g.match() as BattleBox, [sa, sb] = [m.seat('a')!, m.seat('b')!], bot = m.inIt.find((s) => s.bot && s.team === sa.team)!;
    expect(sa.team).toBe(sb.team);
    expect(m.chooseKit(bot, 'scrapper')).toBeNull();
    expect(a.ask({ do: 'kit', kit: 'scrapper' })).toBeNull();
    expect(m.kitOf(sa)).toBe('scrapper');
    expect(m.kitOf(bot)).toBeUndefined();
    expect(b.ask({ do: 'kit', kit: 'scrapper' })).toMatch(/has that kit/);
    a.p.inventory.slots[3] = null;
    expect(a.ask({ do: 'kit', kit: 'healer' })).toMatch(/used some/);
    expect(m.kitOf(sa)).toBe('scrapper');
    g.run(20 * 20, () => m.phase === 'play');
    expect(m.kitOf(sb)).toBeDefined();
    expect(b.ask({ do: 'kit', kit: 'healer' })).toMatch(/before the round/);
  });

  it('is won with nine blocks, by more of them when time is up, and drawn with as many; putting the others out is not enough', () => {
    const { g, m, seat } = begin(), other = seat.team === 'red' ? 'blue' : 'red' as const;
    for (const b of g.hub.botsOf(m)) b.tick = () => undefined;
    const lay = (n: number, t: 'red' | 'blue', from = 0) => { for (let i = from; i < from + n; i++) g.server.setQuietly(...m.square[i], woolOf(t)); };
    g.run(400, () => m.phase === 'play');
    for (const s of m.inIt) if (s.team === other) m.eliminate(s);
    g.run(5);
    expect(m.phase).toBe('play');
    lay(9, seat.team as 'red'); g.run(1);
    expect(m.phase).toBe('over');
    expect(m.sideScore(seat.team)).toBe(1);
    // The next one: everything as it was, the kit kept, and back in the room.
    g.run(100, () => m.phase === 'count');
    expect(m.kitOf(seat)).toBeDefined();
    expect(m.square.every((_, i) => m.standsOn(i) === 'white')).toBe(true);
    expect(g.world.getBlock(m.zones('gate')[0].x0, m.zones('gate')[0].y0, m.zones('gate')[0].z0)).not.toBe(0);
    g.run(400, () => m.phase === 'play');
    lay(4, 'red'); lay(4, 'blue', 4); m.timer = 2; g.run(3);
    expect(m.phase).toBe('over');
    expect([m.sideScore('red') + m.sideScore('blue')]).toEqual([1]);
    g.run(400, () => m.round === 3 && m.phase === 'play');
    lay(5, other); lay(4, seat.team as 'red', 5); m.timer = 2; g.run(3);
    expect(m.sideScore(other)).toBe(1);
  });

  it('keeps the middle shut under glass for the first ten seconds, in every round', () => {
    const { g, a, m } = begin(), [x, y, z] = m.square[4], lid = () => m.square.map(([lx, ly, lz]) => g.world.getBlock(lx, ly + 1, lz) !== 0);
    for (const b of g.hub.botsOf(m)) b.tick = () => undefined;
    const cut = () => { g.server.teleport(a.p, x + 0.5, y + 2, z + 0.5); a.p.inventory.selected = 1; a.send({ t: 'startBreak', x, y, z, face: 0 } as never); a.send({ t: 'finishBreak', x, y, z, face: 0 } as never); };
    for (const round of [1, 2]) {
      g.run(500, () => m.round === round && m.phase === 'play');
      expect(lid().every(Boolean)).toBe(true);
      expect(m.open).toBe(false);
      expect(m.mayBreak(x, y + 1, z)).toBe(false);
      cut(); g.run(LOCKED - 5, () => m.played >= LOCKED - 3);
      expect(m.square.every((_, i) => m.standsOn(i) === 'white')).toBe(true);
      expect(m.task(m.inIt.find((s) => s.up))).toMatch(/opens in 1/);
      g.run(5);
      expect(m.open).toBe(true);
      expect(lid().some(Boolean)).toBe(false);
      expect(a.view.match!.news.filter((o) => o.text === 'The middle is open').length).toBe(1);
      m.timer = 2; g.run(3);
      expect(m.phase).toBe('over');
    }
  });

  it.each([['crossfire', 'hard'], ['sakura', 'normal'], ['icecap', 'expert']] as const)('bots play as a side on %s (%s): first the fight, from cover, then the wool', (map, level) => {
    const g = mcc({ wait: 40 }), a = g.join('a');
    a.ask({ do: 'play', choice: g.choice({ game: 'battle_box', mode: '4v4', map, rounds: 5, level }) });
    g.run(2);
    const m = g.match() as BattleBox, rounds: { len: number; wool: number }[] = [];
    // Nobody but bots.
    m.seats.splice(0); m.add('mcc-bot-x', '[BOT] Extra', true); Object.defineProperty(m, 'people', { get: () => 1 });
    let round = 0, alone = 0, longest = 0, posts = 0; const calls = new Set<string>();
    g.run(20 * 60 * 9, () => {
      if (m.phase === 'done') return true;
      if (m.phase !== 'play') return false;
      if (m.round !== round) { round = m.round; rounds.push({ len: 0, wool: 0 }); alone = 0; }
      const r = rounds.at(-1)!, left = m.sidesOf().map((t) => m.inIt.filter((s) => s.team === t && s.up).length);
      r.len = m.played;
      if (!r.wool && m.square.some((_, i) => m.standsOn(i) !== 'white')) r.wool = m.played;
      alone = left.includes(0) ? alone + 1 : 0; longest = Math.max(longest, alone);
      for (const t of m.sidesOf()) calls.add(BoxTeam.of(m, t).call);
      if (m.played === 160) for (const b of g.hub.botsOf(m)) if ((b as unknown as { brain: BoxBrain }).brain.team.from(b.physics.x, b.physics.z).z > 2) posts++;
      return false;
    });
    const h = g.hub.botsOf(m).map((b) => (b as unknown as { brain: BoxBrain }).brain.fighter.habits), sum = (f: (o: (typeof h)[0]) => number) => h.reduce((n, o) => n + f(o), 0) / rounds.length;
    const mean = rounds.reduce((n, r) => n + r.len, 0) / rounds.length / 20, told = `${map} ${level}: ${rounds.map((r) => (r.len / 20).toFixed(0)).join(' ')} s, wool at ${rounds.map((r) => (r.wool / 20).toFixed(0)).join(' ')}, alone at most ${longest / 20}, calls ${[...calls].join(' ')}, shots ${sum((o) => o.shots + o.bolts).toFixed(1)}`;
    expect(rounds.length, told).toBeGreaterThanOrEqual(3);
    for (const r of rounds) expect(r.wool === 0 || r.wool > LOCKED, told).toBe(true);
    expect(mean, told).toBeGreaterThan(22);
    // Eight seconds in, nearly everybody still in it is on their own half.
    expect(posts, told).toBeGreaterThan(rounds.length * 4.5);
    for (const c of ['poke', 'push']) expect(calls.has(c), told).toBe(true);
    expect(sum((o) => o.shots + o.bolts), told).toBeGreaterThan(8);
    // (Four of a side share five kits: now and then nobody is the healer, and then hardly anybody heals.)
    const healers = m.inIt.filter((s) => s.kit === 'healer').length;
    expect(sum((o) => o.healsThrown + o.potionsThrown + o.drinks), `${told}, ${healers} healers`).toBeGreaterThanOrEqual(0.6 * healers);
    // Nobody stands about when the others are out.
    expect(longest, told).toBeLessThan(20 * 20);
  }, 120_000);

  it('counts who got how many at the end, and hides those who are out', () => {
    const { g, a, m, seat } = begin({ rounds: 3 }), other = m.inIt.find((s) => s.team !== seat.team)!, mate = m.inIt.find((s) => s.team === seat.team && s !== seat)!;
    for (const b of g.hub.botsOf(m)) b.tick = () => undefined;
    g.run(400, () => m.phase === 'play');
    seat.score = 500; mate.kills = 3; seat.kills = 1;
    m.eliminate(other); m.eliminate(seat); g.run(4);
    // (Looking on oneself, one does not see the others who do.)
    expect(a.p.gameMode).toBe('spectator');
    expect(a.p.others.has(m.body(other)!.entityId)).toBe(false);
    expect(a.p.others.has(m.body(mate)!.entityId)).toBe(true);
    const side = m.inIt.filter((s) => s.team === seat.team).sort((x, y) => (m as unknown as { rank(p: typeof x, q: typeof y): number }).rank(x, y));
    expect(side.slice(0, 2)).toEqual([mate, seat]);
    expect(GAMES.battle_box.counts).toBe('kills');
  });

  it('has kits of its own on every map, made of things that exist, and nobody runs out of wool', () => {
    expect(GAMES.battle_box.maps.map((m) => m.id)).toEqual(BOX_MAPS);
    for (const m of BOX_MAPS) for (const k of BOX_KITS) { const o = boxKit(m, k); for (const s of [o.weapon, ...o.ranged, ...o.things]) expect(getItem(s.item), s.item).toBeTruthy(); }
    expect(new Set(BOX_MAPS.map((m) => JSON.stringify(BOX_KITS.map((k) => boxKit(m, k))))).size).toBe(BOX_MAPS.length);
    const { g, a, m, seat } = begin({ map: 'overgrown' });
    a.ask({ do: 'kit', kit: 'scrapper' });
    expect(a.p.inventory.armor.map((s) => s?.item ?? null)).toEqual([null, 'blockbound:chainmail_chestplate', null, 'blockbound:leather_boots']);
    g.run(400, () => m.phase === 'play');
    const wool = a.p.inventory.slots.find((s) => s?.item.endsWith('_wool'))!;
    wool.count = 5; g.run(1);
    expect(wool.count).toBe(64);
    a.send({ t: 'drop', all: true } as never); g.run(1);
    expect(a.p.inventory.slots[0]?.item).toBe('blockbound:stone_sword');
    expect(seat.up).toBe(true);
  });
});
