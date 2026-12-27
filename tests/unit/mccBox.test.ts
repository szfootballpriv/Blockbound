import { describe, expect, it } from 'vitest';
import { getItem } from '../../src/inventory/items';
import { BOX_MAPS, boxKit } from '../../src/mcc/boxKits';
import { BOX_KITS, GAMES } from '../../src/mcc/games';
import { mcc } from './mccRig';
import { woolOf, type BattleBox } from '../../src/mcc/games/battleBox';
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
    const n = g.run(20 * 60 * 12, () => { if (m.round !== round || m.phase === 'over' && log.at(-1) !== `over${round}`) { round = m.round; log.push(m.phase === 'over' ? `over${round}` : `${round} ${m.phase}`); if (m.phase === 'over') log.splice(-1, 0, `t${m.played} ${m.feed.map((f) => f.text).join('; ')}`); } return m.closing; });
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
    g.run(120);
    expect(m.free(seat.team).length).toBe(5);
    expect(m.free(seat.team === 'red' ? 'blue' : 'red').length).toBe(1);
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
    const kits = m.inIt.filter((s) => s.team === seat.team).map((s) => m.kitOf(s));
    expect(new Set(kits).size).toBe(4);
    const calls: string[] = [];
    g.run(70, () => { const c = a.view.match!.call; if (calls.at(-1) !== c.big) calls.push(c.big); return m.phase === 'play'; });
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
