import { beforeAll, describe, expect, it } from 'vitest';
import { mcc } from './mccRig';
import { soon } from '../../src/mcc/games/index';
import { GAMES } from '../../src/mcc/games';
import { findWay } from '../../src/mcc/bots/ground';
import { CRUMBLE, KARMA, LIGHTS, MODS, RACE_POINTS, RACE_TIME, worth, type Tgttos } from '../../src/mcc/games/tgttos';
import { FACE_NORTH } from '../../src/engine/tiles';
import { RACES, type Mod } from '../../src/mcc/maps/raceKit';

beforeAll(() => soon.clear());
const MAPS = GAMES.tgttos.maps.map((m) => m.id);
function start(o: { map?: string; ids?: string[]; mode?: string; rounds?: number; bots?: boolean; mod?: Mod | 'none'; level?: 'easy' | 'normal' | 'hard' } = {}) {
  const { map = 'cliffs', ids = ['a'], mode = 'race', rounds = 1, bots = false, mod = 'none', level = 'hard' } = o;
  const g = mcc(ids.length > 1 ? { wait: 200 } : {}), all = ids.map((id) => g.join(id));
  expect(all[0].ask({ do: 'play', choice: g.choice({ game: 'tgttos', mode, map, rounds, bots, level }) })).toBeNull();
  const m = g.match() as Tgttos;
  m.force = mod;
  for (const q of all.slice(1)) expect(q.ask({ do: 'join', key: m.key })).toBeNull();
  if (!bots || ids.length > 1) all[0].ask({ do: 'begin' });
  const play = () => g.run(900, () => m.phase === 'play');
  play();
  expect(m.phase).toBe('play');
  const seat = (id: string) => m.seat(id)!, race = (id: string) => m.raceOf(seat(id)), by = (id: string) => all.find((q) => q.id === id)!;
  /** Right in front of a chicken, and a blow at it. */
  const hit = (id: string, hen = 0) => { const h = m.places.hens[hen], p = by(id).p; g.server.teleport(p, h.x, h.y - 1, h.z + 1.8); g.run(1); g.server.handle(id, { t: 'attack', id: m.henAt(h)! }); g.run(1); };
  const home = (id: string) => { const p = by(id).p; return m.places.start.some((s) => Math.hypot(p.x - s.x, p.z - s.z) < 0.6 && Math.abs(p.y - s.y) < 0.3); };
  return { g, m, all, seat, race, by, hit, home, play };
}

describe('To Get to the Other Side: the maps', () => {
  it.each(MAPS)('%s: every way across is whole, from the start to the chickens', (map) => {
    const { g, m } = start({ map }), no: string[] = [], on = m.ground;
    expect(RACES[map]).toBeDefined();
    expect(m.places.start).toHaveLength(8); expect(m.places.hens.length).toBeGreaterThanOrEqual(4); expect(m.places.lanes.length).toBeGreaterThanOrEqual(3);
    for (const s of m.places.start) { expect(on.under(s.x, s.y, s.z)).not.toBeNull(); expect(m.farAt(s.x, s.y, s.z)).toBeLessThan(0.05); }
    for (const h of m.places.hens) expect(m.farAt(h.x, h.y, h.z)).toBeGreaterThan(0.95);
    m.places.lanes.forEach((lane, i) => {
      const all = [m.places.start[i % 8], ...lane, { ...m.places.hens[2], y: m.places.hens[2].y - 1, z: m.places.hens[2].z + 1.5, tag: undefined }];
      for (let k = 0; k + 1 < all.length; k++) {
        const from = all[k], to = all[k + 1], tag = from.tag ?? '';
        let s = on.under(from.x, from.y, from.z);
        if (tag.startsWith('cut')) { const n = Number(tag.slice(4)); for (let d = 1; d <= n; d++) for (const h of [0, 1]) g.server.setQuietly(Math.floor(from.x), from.y + h, Math.floor(from.z) - d, 0); s = on.under(from.x, from.y, from.z - n - 1) ?? s; }
        if (tag.startsWith('pad')) { const q = m.places.pads.find((o) => o.zone.of === Number(tag.slice(4))); s = q ? on.under(q.to.x, q.to.y, q.to.z) : null; }
        if (!s) { no.push(`way ${i}, place ${k}: nothing to stand on`); continue; }
        const way = findWay(on, s, to, { drop: 16, most: 9000, avoid: (q) => m.places.pits.some((p) => q.x >= p.x0 && q.x <= p.x1 && q.z >= p.z0 && q.z <= p.z1 && q.h >= p.y0 && q.h <= p.y1 + 1), ...(m.info_.wool ? { toll: 4.2, blocks: 60, build: (x, y, z) => m.mayPlace(x, y, z) } : {}) }, 1.3);
        if (!way.whole) no.push(`way ${i}: from ${k} no way on`);
      }
    });
    expect(no).toEqual([]);
  }, 60_000);
  it.each(MAPS)('%s: bots get across in time', (map) => {
    const { g, m } = start({ map, bots: true });
    g.run(RACE_TIME.round * 20 + 40, () => m.phase !== 'play' || m.inIt.every((s) => !s.bot || m.raceOf(s).done !== null));
    const done = m.inIt.filter((s) => s.bot && m.raceOf(s).done !== null);
    expect(done.length).toBeGreaterThanOrEqual(5);
    // And nobody faster than somebody can run that far.
    expect(Math.min(...done.map((s) => m.raceOf(s).done!))).toBeGreaterThan(14 * 20);
  }, 90_000);
});

describe('To Get to the Other Side: the rules', () => {
  it('all start at once; whoever falls is back at the start, with no harm done', () => {
    const { g, m, by, race, home } = start({ ids: ['a', 'b'] });
    expect(home('a') && home('b')).toBe(true);
    for (const id of ['a', 'b']) {
      g.server.teleport(by(id).p, m.ox + 0.5, m.plan.kill - 2, m.oz + 0.5); g.run(3);
      expect(race(id).falls).toBe(1); expect(home(id)).toBe(true);
      expect(by(id).p.stats.health).toBe(20); expect(m.seat(id)!.up).toBe(true);
    }
  });
  it('hitting a chicken is the finish: 120 for the first, 114 for the second, and the order and the times are kept', () => {
    const { g, m, seat, race, hit } = start({ ids: ['a', 'b', 'c'] });
    g.run(200);
    hit('b', 2);
    expect(race('b')).toMatchObject({ place: 1, far: 1 });
    expect(race('b').done).toBeGreaterThanOrEqual(200);
    expect(seat('b').score).toBe(120); expect(seat('b').up).toBe(false);
    g.run(60);
    hit('a');
    expect(race('a').place).toBe(2); expect(race('a').done! - race('b').done!).toBeGreaterThanOrEqual(60);
    expect(seat('a').score).toBe(114);
    // Nobody is through twice.
    hit('b'); expect(seat('b').score).toBe(120); expect(seat('b').finishes).toBe(1);
    // Whoever never gets there has nothing for it, and the round ends by the clock.
    expect(m.phase).toBe('play');
    g.run(RACE_TIME.round * 20, () => m.phase !== 'play');
    expect(m.phase).toBe('over');
    expect(seat('c').score).toBe(0); expect(seat('c').missed).toBe(1); expect(race('c').done).toBeNull();
    g.run(600, () => m.phase === 'done');
    expect(m.standings().map((s) => s.id)).toEqual(['b', 'a', 'c']);
    expect(g.outcomes.map(([id]) => id).sort()).toEqual(['a', 'b', 'c']);
  });
  it('the points are those of MCC', () => {
    expect(Array.from({ length: 12 }, (_, i) => worth(i + 1))).toEqual([120, 114, 108, 102, 96, 90, 84, 78, 72, 66, 30, 29]);
    expect(worth(40)).toBe(1); expect(worth(41)).toBe(1);
    expect(RACE_POINTS.team).toEqual([100, 75, 50, 25]);
  });
  it('from afar, or from behind a wall, no chicken counts', () => {
    const { g, m, race } = start();
    g.server.handle('a', { t: 'attack', id: m.henAt(m.places.hens[0])! }); g.run(2);
    expect(race('a').done).toBeNull();
  });
  it('the first whole team through shares 100 more', () => {
    const ids = ['a', 'b', 'c', 'd'], { m, seat, hit } = start({ ids, mode: 'duos' });
    expect(m.sided).toBe(true);
    seat('c').team = seat('a').team; seat('d').team = seat('b').team;
    const [x, y] = ['a', 'c'];
    hit(x); expect(seat(x).score).toBe(120);
    hit(y, 1); expect(seat(y).score).toBe(114 + 50); expect(seat(x).score).toBe(120 + 50);
    expect(m.sideScore(seat(x).team)).toBe(334);
  });
  it('a blow at another player pushes and hurts nobody, and pushes less the more often they are hit', () => {
    const { g, m, by, seat } = start({ ids: ['a', 'b'] }), a = by('a').p, b = by('b').p, [s] = m.places.start;
    const shove = () => { g.server.teleport(a, s.x + 4, s.y, s.z); g.server.teleport(b, s.x + 4, s.y, s.z - 1.5); g.run(14); const n = by('b').msgs.length; g.server.handle('a', { t: 'attack', id: b.entityId }); g.run(1); const k = by('b').msgs.slice(n).find((q) => q.t === 'knockback') as { vx: number; vz: number } | undefined; return k ? Math.hypot(k.vx, k.vz) : 0; };
    const first = shove();
    expect(first).toBeGreaterThan(0.2); expect(b.stats.health).toBe(20);
    expect(m.sway(seat('b'))).toBeCloseTo(1 - KARMA.less);
    const later = [shove(), shove(), shove(), shove(), shove()];
    expect(later.at(-1)!).toBeLessThan(first * 0.65);
    expect(m.sway(seat('b'))).toBeGreaterThanOrEqual(KARMA.least);
    expect(b.stats.health).toBe(20);
    g.run(KARMA.ticks + 20);
    expect(m.sway(seat('b'))).toBe(1);
  });
  it('six rounds are on six different maps, and no modifier comes twice', () => {
    const { g, m, hit, play } = start({ map: 'any', rounds: 6 }), maps: string[] = [], mods: (string | null)[] = [];
    m.force = null;
    for (let r = 1; r <= 6; r++) {
      expect(m.round).toBe(r); maps.push(m.map); mods.push(m.mod);
      if (m.mod) expect(RACES[m.map].mods).toContain(m.mod);
      hit('a');
      expect(m.phase).toBe('over');
      if (r < 6) { g.run(40, () => m.phase !== 'over'); play(); }
    }
    expect(new Set(maps).size).toBe(6);
    const had = mods.filter((x) => x); expect(new Set(had).size).toBe(had.length);
    expect(m.seat('a')!.score).toBe(720);
    g.run(600, () => m.phase === 'done');
    expect(m.phase).toBe('done');
    expect(g.outcomes).toHaveLength(1);
  }, 60_000);
});

describe('To Get to the Other Side: what is different about a round', () => {
  it('every modifier has a name and something to say, and a map that it suits', () => {
    for (const k of Object.keys(MODS) as Mod[]) { expect(MODS[k].name).not.toBe(''); expect(Object.values(RACES).some((r) => r.mods.includes(k))).toBe(true); }
    for (const [id, r] of Object.entries(RACES)) { expect(r.mods.length).toBeGreaterThan(3); if (r.mods.includes('crumble')) expect(r.wool, id).toBe(true); }
  });
  it('Double Time: very fast, and half the time', () => {
    const { m, by } = start({ mod: 'double' });
    expect(by('a').p.stats.effects.get('speed')?.amplifier).toBe(2);
    expect(m.view('a').left!).toBeLessThanOrEqual(RACE_TIME.double * 20);
  });
  it('One Life: a fall is the end of it', () => {
    const { g, m, by, seat, race } = start({ mod: 'one_life', ids: ['a', 'b'] });
    g.server.teleport(by('a').p, m.ox + 0.5, m.plan.kill - 2, m.oz + 0.5); g.run(3);
    expect(seat('a').up).toBe(false); expect(race('a').out).toBe(true); expect(seat('b').up).toBe(true); expect(m.phase).toBe('play');
  });
  it('Red Light, Green Light: moving on red leads back to the start, standing still does not', () => {
    const { g, m, by, race } = start({ mod: 'lights', ids: ['a', 'b'] }), [s] = m.places.start;
    expect(m.view('a').left!).toBeGreaterThan(RACE_TIME.round * 20);
    for (const id of ['a', 'b']) { g.server.teleport(by(id).p, s.x, s.y, s.z + 2); by(id).p.onGround = true; }
    expect(m.light.is).toBe('green');
    g.run(400, () => m.light.is === 'yellow'); g.run(40, () => m.light.is === 'red');
    g.run(LIGHTS.grace + 3);
    for (const d of [0.25, 0.5, 0.75]) { by('a').p.x = s.x + d; by('a').p.onGround = true; g.run(1); }
    expect(race('a').falls).toBe(1); expect(race('b').falls).toBe(0);
    expect(by('a').msgs.some((q) => q.t === 'explosion')).toBe(true);
    g.run(80, () => m.light.is === 'green');
    expect(m.light.is).toBe('green');
  });
  it('Slapstick and Crack Shot: a stick and a bow that push, arrows that come back one by one, and never more than two', () => {
    const slap = start({ mod: 'slap' }).by('a').p.inventory.slots.find((o) => o?.item === 'blockbound:stick');
    expect(slap?.ench?.knockback).toBe(3);
    const { g, by } = start({ mod: 'bow' }), inv = by('a').p.inventory, arrows = () => inv.slots.reduce((n, o) => n + (o?.item === 'blockbound:arrow' ? o.count : 0), 0);
    expect(inv.slots.find((o) => o?.item === 'blockbound:bow')?.ench?.punch).toBe(3);
    expect(arrows()).toBe(2);
    inv.slots[8] = null;
    g.run(61); expect(arrows()).toBe(1);
    g.run(200); expect(arrows()).toBe(2);
  });
  it('Crumbling Blocks: what is built goes again', () => {
    const { g, m, by } = start({ mod: 'crumble', map: 'treetops' }), p = by('a').p;
    const [s] = m.places.start; g.server.teleport(p, s.x, s.y, s.z - 2.6); g.run(1);
    // The edge of the start, and a block against it, out over the drop.
    const x = Math.floor(p.x), y = Math.floor(p.y) - 1;
    let z = Math.floor(p.z);
    while (g.world.getBlock(x, y, z - 1) !== 0) z--;
    g.server.teleport(p, x + 0.5, p.y, z + 0.6); g.run(1);
    p.inventory.selected = 0;
    by('a').send({ t: 'placeBlock', x, y, z, face: FACE_NORTH }); g.run(1);
    const at = 1;
    expect(g.world.getBlock(x, y, z - at)).not.toBe(0);
    g.run(CRUMBLE + 3);
    expect(g.world.getBlock(x, y, z - at)).toBe(0);
  });
  it('Early Birds: some are out on the way, and hitting one is being through', () => {
    const { g, m, by, race, seat } = start({ mod: 'early' });
    g.run(200, () => m.loose.length > 0);
    const [b] = m.loose;
    expect(m.farAt(b.x, b.y, b.z)).toBeLessThan(0.93);
    g.server.teleport(by('a').p, b.x, b.y, b.z + 1.4); g.run(1);
    g.server.handle('a', { t: 'attack', id: m.henAt(b)! }); g.run(1);
    expect(race('a').done).not.toBeNull(); expect(seat('a').score).toBe(120); expect(m.loose).toHaveLength(0);
  });
  it('TNT Time: it breaks the map, hurts nobody, and the next match finds the map whole', () => {
    const { g, m, by } = start({ mod: 'tnt', map: 'span' }), p = by('a').p, [s] = m.places.start, broken = new Set<string>(), was = new Map<string, number>();
    const all = () => { let n = 0; for (let z = -50; z <= 50; z++) for (let x = -14; x <= 14; x++) for (let y = 55; y < 75; y++) { const k = `${x},${y},${z}`, id = g.world.getBlock(m.ox + x, y, m.oz + z); if (!was.has(k)) was.set(k, id); else if (was.get(k) !== id) { broken.add(k); n++; } } return n; };
    all();
    const v = m.places.lanes[0][2];
    for (let i = 0; i < 12; i++) { g.server.teleport(p, v.x, v.y, v.z); g.run(30); }
    g.run(60);
    expect(all()).toBeGreaterThan(0);
    expect(p.stats.health).toBe(20);
    void s;
    const key = m.key, slot = m.oz;
    by('a').ask({ do: 'leave' }); g.run(40);
    expect(g.hub.matches.some((q) => q.key === key)).toBe(false);
    by('a').ask({ do: 'play', choice: g.choice({ game: 'tgttos', mode: 'race', map: 'span', rounds: 1, bots: false }) });
    const n = g.match() as Tgttos; n.force = 'none'; by('a').ask({ do: 'begin' }); g.run(900, () => n.phase === 'play');
    expect(n.oz).toBe(slot);
    expect(all()).toBe(0);
  });
  it('goes on to the next map although a block was broken far off on the last one, whose land is gone by then', () => {
    const { g, m } = start({ map: 'span', rounds: 3, mod: 'tnt' }), w = g.world, was = m.plan;
    // (A small phone: nothing stays loaded but what is held.)
    const r = Math.floor;
    const host = m.host as { hold(n: string, x: number, z: number, r: number): void }, hold = host.hold.bind(host);
    host.hold = (n, x, z, d) => { for (const c of [...w.allChunks()]) if (Math.max(Math.abs(c.cx - r(x / 16)), Math.abs(c.cz - r(z / 16))) > d && Math.abs(c.cx) > 6) w.removeChunk(c.cx, c.cz); hold(n, x, z, d); };
    const v = m.places.lanes[0][2], x = r(v.x), y = Math.round(v.y) - 1, z = r(v.z);
    expect(w.getBlock(x, y, z)).toBeGreaterThan(0);
    w.setBlock(x, y, z, 0);
    expect(m.changedBlocks.size).toBeGreaterThan(0);
    (m as never as { timer: number }).timer = 2;
    g.run(900, () => m.round === 2 && m.phase === 'play');
    expect(m.plan).not.toBe(was);
    expect([m.round, m.phase]).toEqual([2, 'play']);
    expect(w.hasChunk(r(x / 16), r(z / 16))).toBe(false);
  });
});
