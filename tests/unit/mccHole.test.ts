import { afterEach, describe, expect, it, vi } from 'vitest';
import { writeFileSync } from 'node:fs';
import { mcc } from './mccRig';
import { MoveGuard } from '../../src/server/moveGuard';
import { GAMES } from '../../src/mcc/games';
import { HW_POINTS, type HoleWall } from '../../src/mcc/games/holeWall';
import { drawn } from '../../src/mcc/world';
import { planOf } from '../../src/mcc/maps/index';
import { TOP } from '../../src/mcc/maps/holeKit';
import { EDGE, FLOOR, HALF, HARD, HIGH, KINDS, OFF, PALETTES, SPAN, TRICKS, cellOf, chance, holes, make, mirror, opposite, passAt, stay, type Kind } from '../../src/mcc/walls';
import { GO_X, GO_Z, GliderField, placeAt, rowsAt, sideAt, type Glider, type Side } from '../../src/world/gliding';
import { World } from '../../src/world/World';
import { Chunk } from '../../src/world/Chunk';
import { MCC } from '../../src/world/dimensions';
import { PLAYER_WIDTH, createPhysicsState, poseHeight, tickPhysics, type MoveInput } from '../../src/player/physics';
import { slide } from '../../src/player/shove';
import { AIR, BLOCKS, blockByName } from '../../src/world/blocks';
import { Random } from '../../src/world/gen/random';
import type { ServerMessage } from '../../src/game/protocol';

const MAPS = GAMES.hole_in_the_wall.maps.map((m) => m.id), FULL = (1 << HALF * 2 + 1) - 1, still: MoveInput = { forward: 0, strafe: 0, jump: false, descend: false, sprint: false, yaw: 0 };
const dice = (seed: number): (() => number) => { const r = new Random(seed); return () => r.next(); };
/** A wall with one hole, two high, at a cell across. */
const door = (at: number, y0 = 0, y1 = 2): number[] => Array.from({ length: HIGH }, (_, y) => (y >= y0 && y <= y1 ? FULL & ~(1 << at + HALF) : FULL));
const wall = (more: Partial<Glider> = {}): Glider => ({ id: 1, side: 0, rows: door(0), way: [0, -20, 200, 13], look: 0, ...more });

describe('Hole in the Wall: the walls', () => {
  it('have a way through at every level, at most as wide as that level says, and nobody has to duck', () => {
    const r = dice(3);
    for (const h of HARD) for (let n = 0; n < 400; n++) {
      const rows = holes(r, h), ways = Array.from({ length: HALF * 2 + 1 }, (_, i) => passAt(rows, i));
      expect(rows).toHaveLength(HIGH);
      expect(rows.every((v) => v >= 0 && v <= FULL)).toBe(true);
      // One that can be got to from the floor, and the ends of a wall are solid at the foot.
      expect(ways.slice(1, -1).some(Boolean)).toBe(true);
      expect(ways.filter(Boolean).length).toBeLessThan(HALF * 2);
    }
    for (const [a, b] of PALETTES) { expect(blockByName(`blockbound:${a}`)).toBeTruthy(); expect(blockByName(`blockbound:${b}`)).toBeTruthy(); }
  });

  it('go the ways their names say', () => {
    const r = dice(8), h = HARD[2], v = h.speed / 20;
    for (let n = 0; n < 60; n++) for (const kind of Object.keys(KINDS) as Kind[]) {
      let id = 0;
      const side = (n % 4) as Side, all = make(r, { kind, side, start: 100, far: h.far, v, rows: holes(r, h), look: 0 }, () => ++id, h, 0);
      for (const g of all) {
        for (let i = 2; i < g.way.length; i += 2) expect(g.way[i]).toBeGreaterThanOrEqual(g.way[i - 2]);
        // Never so fast that one could not see it coming.
        for (let t = g.way[0] + 1; t <= g.way[g.way.length - 2]; t++) if (Math.abs(placeAt(g, t)!) < EDGE) expect(Math.abs(placeAt(g, t)! - placeAt(g, t - 1)!)).toBeLessThan(1);
      }
      const [g] = all, last = g.way[g.way.length - 1];
      if (kind === 'sike') { expect(all.map(stay)).toEqual([null]); continue; }
      if (kind === 'ender') { expect(all).toHaveLength(2); expect(all[1].side).toBe(opposite(side)); expect(all[1].way[0]).toBe(g.way[g.way.length - 2]); expect(stay(g)).toBeNull(); expect(stay(all[1])).not.toBeNull(); continue; }
      if (kind === 'sandwich') { expect(all.map((w) => w.side).sort()).toEqual([side, opposite(side)].sort()); for (const w of all) expect(w.way[w.way.length - 1]).toBeLessThan(-1); continue; }
      if (kind === 'returning') expect(last).toBe(-OFF); else expect(last).toBeGreaterThanOrEqual(OFF);
      if (kind === 'returning') expect(Math.max(...g.way.filter((_, i) => i % 2))).toBeGreaterThan(EDGE);
      if (kind === 'morph') { expect(g.next!.rows).not.toEqual(g.rows); expect(placeAt(g, g.next!.at)!).toBeLessThan(-EDGE - v * 13); }
      if (kind === 'sideswipe') { expect(sideAt(g, g.turn!.from + 3)).toBeNull(); expect((g.turn!.side - side + 4) % 2).toBe(1); expect(placeAt(g, g.turn!.to)!).toBeLessThan(-EDGE); }
      if (kind === 'rush') { const a = placeAt(g, 103)! - placeAt(g, 102)!, t = stay(g)![0]; expect(a).toBeGreaterThan(v * 2.5); expect(placeAt(g, t + 5)! - placeAt(g, t + 4)!).toBeCloseTo(v, 1); }
    }
  });

  it('one that swings round a corner keeps its holes where they were, as if it were one piece', () => {
    const r = dice(5), h = HARD[1];
    for (let n = 0; n < 80; n++) {
      const side = (n % 4) as Side, rows = holes(r, h), [g] = make(r, { kind: 'sideswipe', side, start: 0, far: 24, v: 0.2, rows, look: 0 }, () => 1, h), to = g.turn!.side, d = placeAt(g, g.turn!.from)!, cw = (to - side + 4) % 4 === 1;
      // Each hole's place on the floor's plane before, turned by a quarter, is where a hole is after.
      const at = (s: Side, i: number): [number, number] => (s % 2 === 0 ? [i - HALF, GO_Z[s] * d] : [GO_X[s] * d, i - HALF]), after = rowsAt(g, g.turn!.to);
      for (let y = 0; y < HIGH; y++) for (let i = 0; i <= HALF * 2; i++) { const [x, z] = at(side, i), [u, w] = cw ? [-z, x] : [z, -x], k = Array.from({ length: HALF * 2 + 1 }, (_, j) => j).find((j) => { const [a, b] = at(to, j); return Math.abs(a - u) < 1e-6 && Math.abs(b - w) < 1e-6; })!; expect(after[y] >> k & 1).toBe(rows[y] >> i & 1); }
    }
    expect(mirror(mirror(0b1011))).toBe(0b1011);
  });

  it('what can be got through is told from what cannot', () => {
    const floor = () => true, v = 0.2, one = (rows: number[], side: Side = 0): Glider => wall({ side, rows, way: [0, -24, Math.round((24 + OFF) / v), OFF] });
    expect(chance([one(door(0))], floor, 0, 12, 4.65)).toBe(1);
    expect(chance([one(new Array<number>(HIGH).fill(FULL))], floor, 0, 12, 4.65)).toBe(0);
    // Two from corner to corner at the same moment, with a hole each: still one place for both.
    expect(chance([one(door(3)), one(door(-2), 1)], floor, 0, 12, 4.65)).toBeGreaterThan(0.5);
    // The same hole, but the floor there is gone by then.
    expect(chance([one(door(0))], (c) => c % SPAN - FLOOR !== 0, 0, 12, 4.65)).toBe(0);
  });
});

describe('Hole in the Wall: a body and a wall', () => {
  const ground = blockByName('blockbound:stone')!.id;
  /** A floor of stone with a field of walls over it. */
  function place() {
    const world = new World(MCC), f = new GliderField(1000.5, 120, 1000.5, HALF);
    for (let cz = 60; cz <= 64; cz++) for (let cx = 60; cx <= 64; cx++) world.addChunk(new Chunk(cx, cz));
    for (let z = -FLOOR; z <= FLOOR; z++) for (let x = -FLOOR; x <= FLOOR; x++) world.setBlock(1000 + x, 119, 1000 + z, ground);
    world.gliders.fields.set('t', f);
    return { world, f };
  }
  const walk = (o: ReturnType<typeof place>, x: number, z: number, ticks: number, input: (t: number, b: ReturnType<typeof createPhysicsState>) => Partial<MoveInput> = () => ({}), from = 0) => {
    const b = createPhysicsState(1000.5 + x, 120, 1000.5 + z); let inside = 0;
    o.f.tick = o.f.was = from;
    for (let t = from + 1; t <= from + ticks; t++) {
      o.f.to(t);
      const h = poseHeight(b.crouching);
      o.f.shove(b, h, (q, dx, dy, dz) => slide(o.world, q, PLAYER_WIDTH / 2, h, dx, dy, dz));
      tickPhysics(b, { ...still, ...input(t, b) }, o.world);
      if (o.f.within(b.x, b.y, b.z, h, t, 0.05)) inside++;
    }
    return { x: b.x - 1000.5, y: b.y - 120, z: b.z - 1000.5, inside };
  };

  it('pushes whoever is not where the hole is off the floor, from all four sides and at every speed', () => {
    for (const side of [0, 1, 2, 3] as Side[]) for (const v of [0.15, 0.3, 0.45, 0.9]) {
      const o = place(), n = Math.round(33 / v);
      o.f.all = [wall({ side, rows: door(4), way: [0, -20, n, 13] })];
      const e = walk(o, side % 2 ? 0 : -2, side % 2 ? -2 : 0, n);
      expect(e.y, `side ${side} at ${v}`).toBeLessThan(-1);
      expect((side % 2 ? e.x * GO_X[side] : e.z * GO_Z[side])).toBeGreaterThan(8);
      expect(e.inside).toBe(0);
    }
  });
  it('leaves whoever stands in the hole, or nearly: a shoulder in its frame slips in', () => {
    for (const off of [0, 0.19, 0.3, -0.3]) { const o = place(); o.f.all = [wall({ rows: door(3) })]; const e = walk(o, 3 + off, 0, 200); expect(e.y, `${off}`).toBe(0); expect(Math.abs(e.x - 3)).toBeLessThan(0.25); expect(Math.abs(e.z)).toBeLessThan(0.05); expect(e.inside).toBe(0); }
    // But not half a body beside it.
    const o = place(); o.f.all = [wall({ rows: door(3) })]; expect(walk(o, 3.6, 0, 200).y).toBeLessThan(-1);
  });
  it('a hole that begins a block up is jumped through, if one jumps in time', () => {
    const rows = door(0, 1, 3), v = 33 / 200, hop = (gap: number) => { const o = place(); o.f.all = [wall({ rows })]; let done = false; return walk(o, 0, 0, 200, (t, b) => { const d = placeAt(o.f.all[0], t)!; void b; if (!done && -d <= gap) { done = true; return { jump: true }; } return {}; }); };
    expect(hop(-99).y).toBeLessThan(-1);
    const e = hop(0.8 + v * 3);
    expect(e.y).toBe(0);
    expect(e.inside).toBe(0);
    expect(Math.abs(e.z)).toBeLessThan(0.6);
  });
  it('running against one does not get through it, nor does jumping on top of the world', () => {
    const o = place();
    o.f.all = [wall({ rows: door(7), way: [0, -9, 150, 13] })];
    let off = NaN;
    const e = walk(o, 0, 4, 200, (_, b) => { if (Number.isNaN(off) && b.y < 119.8) off = b.z - 1000.5; return { forward: 1, sprint: true, jump: true, yaw: 0 }; });
    expect(e.y).toBeLessThan(-1);
    expect(off).toBeGreaterThan(8);
    expect(e.inside).toBe(0);
  });
});

describe('Hole in the Wall: the maps', () => {
  it.each(MAPS)('%s: a floor that shrinks four times and stays in one piece, free lanes, and nothing to rest on below it', (id) => {
    const plan = planOf(id), c = drawn(plan), cells = c.marks.cell, [mid] = c.marks.mid;
    expect(mid).toMatchObject({ x: 0.5, y: TOP, z: 0.5 });
    expect(c.marks.watch).toHaveLength(1);
    const at = (x: number, y: number, z: number) => BLOCKS[c.at(x, y, z)];
    for (const q of cells) { expect(Math.max(Math.abs(q.x - 0.5), Math.abs(q.z - 0.5))).toBeLessThanOrEqual(FLOOR); expect(at(q.x - 0.5, TOP - 1, q.z - 0.5).solid).toBe(true); expect(at(q.x - 0.5, TOP - 4, q.z - 0.5).solid).toBeFalsy(); }
    for (let stage = 0; stage <= 4; stage++) {
      const left = new Set(cells.filter((q) => (q.of ?? 0) === 0 || q.of! > stage).map((q) => cellOf(q.x - 0.5, q.z - 0.5))), seen = new Set<number>(), todo = [[...left][0]];
      if (stage) expect(cells.some((q) => q.of === stage)).toBe(true);
      while (todo.length) { const k = todo.pop()!; if (seen.has(k) || !left.has(k)) continue; seen.add(k); if (k % SPAN) todo.push(k - 1); if (k % SPAN < SPAN - 1) todo.push(k + 1); todo.push(k - SPAN, k + SPAN); }
      expect(seen.size, `after ${stage}`).toBe(left.size);
      expect(left.size).toBeGreaterThanOrEqual(stage ? 55 : 190);
    }
    // Where walls come along there is nothing, as far as they begin.
    const far = Math.max(...HARD.map((h) => h.far)) + 1;
    for (let y = TOP; y < TOP + HIGH; y++) for (let a = -HALF - 1; a <= HALF + 1; a++) for (let d = -far; d <= far; d++) { expect(c.at(a, y, d)).toBe(AIR); expect(c.at(d, y, a)).toBe(AIR); }
    // And nobody who leaps off it lands on anything: by the way one falls in the time.
    const safe: string[] = [];
    for (let z = -40; z <= 40; z++) for (let x = -40; x <= 40; x++) for (let y = Math.floor(plan.kill); y < TOP + 2; y++) {
      if (!at(x, y, z).solid || at(x, y + 1, z).solid || (Math.abs(x) <= FLOOR && Math.abs(z) <= FLOOR && y === TOP - 1) || y + 1 <= plan.kill) continue;
      let vy = 0.42, up = 0, t = 0; while (t < 90) { up += vy; vy = (vy - 0.08) * 0.98; t++; if (vy < 0 && up <= y + 1 - TOP) break; }
      if (Math.min(...cells.map((q) => Math.hypot(q.x - 0.5 - x, q.z - 0.5 - z))) - 1.1 < t * 0.36) safe.push(`${x},${y},${z} ${at(x, y, z).name}`);
    }
    expect(safe).toEqual([]);
  });
});

/** A round with people in it and no bots, at play; no wall comes but those that are sent. */
function play(names: string[], over: Record<string, unknown> = {}, quiet = true) {
  const g = mcc(), all = names.map((n) => g.join(n));
  expect(all[0].ask({ do: 'play', choice: g.choice({ game: 'hole_in_the_wall', mode: 'solo', map: 'arcade', rounds: 1, bots: false, ...over } as never) })).toBeNull();
  const m = g.match() as HoleWall, own = m as unknown as { sendAt: number; played: number; timer: number };
  for (const o of all.slice(1)) expect(o.ask({ do: 'join', key: m.key })).toBeNull();
  if (names.length > 1 || over.bots === false || !over.bots) all[0].ask({ do: 'begin' });
  g.run(700, () => m.phase === 'play');
  expect(m.phase).toBe('play');
  const here = () => { for (const { p } of all) p.stirred = g.server.tickCount; };
  const run = (n: number, until?: () => boolean) => g.run(n, () => { if (quiet) own.sendAt = Infinity; here(); return until?.() ?? false; });
  const send = (...w: Partial<Glider>[]) => { m.field.all = w.map((q, i) => wall({ id: 900 + i, ...q, way: (q.way ?? [0, -20, 100, 13]).map((v, k) => (k % 2 ? v : v + m.tick)) })); };
  return { g, m, all, own, run, send, seat: (n: string) => m.seats.find((s) => s.id === n)!, fall: (n: string) => { const p = all.find((o) => o.id === n)!.p; g.server.teleport(p, p.x, 50, p.z); } };
}

describe('Hole in the Wall: a round', () => {
  it('begins with standard and sike and one more, gets harder by time, and brings two more sorts of walls as it goes', () => {
    const { m, own, run } = play(['a', 'b', 'c', 'd']);
    expect(m.kinds.slice(0, 2)).toEqual(['standard', 'sike']);
    expect(m.kinds).toHaveLength(3);
    const seen: number[] = [];
    for (const [sec, level] of [[29, 0], [31, 1], [66, 2], [101, 3], [141, 4]]) { own.played = sec * 20; run(3); seen.push(m.kinds.length); expect(m.level, `${sec} s`).toBe(level); }
    expect(seen).toEqual([3, 3, 4, 5, 5]);
    expect(new Set(m.kinds).size).toBe(5);
    expect(m.kinds.slice(2).every((k) => TRICKS.includes(k))).toBe(true);
  });
  it('gets harder sooner the more have fallen', () => {
    const { m, run, fall } = play(['a', 'b', 'c', 'd', 'e', 'f']);
    fall('a'); fall('b'); run(5);
    expect(m.level).toBe(1);
    fall('c'); fall('d'); run(5);
    expect(m.level).toBe(2);
  });
  it('pays two for each wall that has passed, two for everybody else who falls, and 100, 70 and 30 by place', () => {
    const { m, all, run, fall, seat } = play(['a', 'b', 'c', 'd']), pts = (n: string) => seat(n).score;
    const x = m as unknown as { crossing: { at: number }[] };
    x.crossing = [{ at: m.tick + 2 }]; run(4);
    expect(all.map((o) => pts(o.id))).toEqual([2, 2, 2, 2]);
    fall('a'); run(10);
    expect(all.map((o) => pts(o.id))).toEqual([2, 4, 4, 4]);
    x.crossing = [{ at: m.tick + 2 }]; run(4);
    expect(all.map((o) => pts(o.id))).toEqual([2, 6, 6, 6]);
    fall('b'); run(10); fall('c'); run(10);
    expect(m.phase).not.toBe('play');
    // d: three walls' worth and three who fell, and the first place; b fell before c.
    expect(pts('d')).toBe(2 + 2 + 2 * 3 + HW_POINTS.place[0]);
    expect(pts('c')).toBe(2 + 2 + 2 * 2 + HW_POINTS.place[1]);
    expect(pts('b')).toBe(2 + 2 + 2 + HW_POINTS.place[2]);
    expect(pts('a')).toBe(2);
  });
  it('whoever falls in the same moment shares a place; and who is left when time is up shares the first', () => {
    const one = play(['a', 'b', 'c']);
    one.fall('a'); one.fall('b'); one.run(10);
    expect(one.m.phase).not.toBe('play');
    // (Two who share the second place get half of it each.)
    expect(one.seat('a').score).toBe(one.seat('b').score - (one.seat('b').score > one.seat('a').score ? 2 : 0));
    const two = play(['a', 'b', 'c']);
    two.fall('a'); two.run(5);
    two.own.timer = 2; two.run(6);
    expect(two.m.phase).not.toBe('play');
    expect(two.seat('b').score).toBe(two.seat('c').score);
    expect(two.seat('b').score).toBe(2 + HW_POINTS.place[0] / 2);
  });
  it('a side has what all of its people made together, and the sides come in the order of that', () => {
    const { g, m, run, seat } = play(['a', 'b', 'c', 'd'], { mode: 'duos', bots: true, level: 'easy' });
    // (The best single one of them is not what counts.)
    seat('a').score = 30;
    for (const s of m.inIt) if (s.id !== 'a') g.server.teleport(m.body(s)!, m.field.x, 50, m.field.z);
    run(1200, () => m.phase === 'done');
    const r = m.view('a').results!, sum = (t: string) => m.inIt.filter((s) => s.team === t).reduce((n, s) => n + s.score, 0), teams = [...new Set(r.map((o) => o.team))];
    expect(teams.map(sum)).toEqual(teams.map(sum).sort((a, b) => b - a));
    for (const o of r) expect(o.place).toBe(1 + teams.filter((t) => sum(t) > sum(o.team)).length);
    expect(r.find((o) => o.id === 'a')!.note).toMatch(/^\d+ walls?$/);
  });
  it('a team stays in as long as one of them is up, and the round is over with the last team', () => {
    const { m, run, fall, seat } = play(['a', 'b', 'c', 'd'], { mode: 'duos' });
    const mate = ['b', 'c', 'd'].find((n) => seat(n).team === seat('a').team), foes = ['b', 'c', 'd'].filter((n) => seat(n).team !== seat('a').team);
    if (mate) { fall(mate); run(6); expect(m.phase).toBe('play'); }
    for (const f of foes) { expect(m.phase).toBe('play'); fall(f); run(6); }
    expect(m.phase).not.toBe('play');
  });
  it('parts of the floor blink, go, and are back in the next round; nothing of the walls is left over', () => {
    const { g, m, own, run, send } = play(['a', 'b'], { rounds: 3 }), f = m.field, edge = { x: f.x - 0.5 + 8, z: f.z - 0.5 }, at = () => g.world.getBlock(edge.x, f.y - 1, edge.z), was = at();
    expect(was).not.toBe(AIR);
    own.played = 31 * 20; run(25);
    expect([blockByName('blockbound:orange_concrete')!.id, blockByName('blockbound:red_concrete')!.id]).toContain(at());
    expect(m.floorAt(cellOf(8, 0), m.tick)).toBe(true);
    expect(m.floorAt(cellOf(8, 0), m.tick + 70)).toBe(false);
    run(60);
    expect(at()).toBe(AIR);
    expect(g.world.getBlock(edge.x, f.y - 2, edge.z)).toBe(AIR);
    send({});
    own.timer = 2;
    run(1200, () => m.phase === 'play' && m.round === 2);
    expect(m.round).toBe(2);
    if (m.choice.map === 'arcade' && g.world.getBlock(m.field.x - 0.5 + 8, m.field.y - 1, m.field.z - 0.5) === AIR) expect(m.marks('cell').some((c) => c.x === m.field.x + 8 && c.z === m.field.z)).toBe(false);
    expect(m.field.all).toEqual([]);
    expect(m.level).toBe(0);
    expect([...g.world.gliders.fields.keys()]).toEqual([m.key]);
  });
  it('nobody is spared because their game stands still: the wall takes them along', () => {
    const { g, m, send, seat, own } = play(['a', 'b']);
    send({ rows: door(20) });
    g.run(260, () => { own.sendAt = Infinity; g.server.players.get('b')!.stirred = g.server.tickCount; return !seat('a').up; });
    expect(seat('a').up).toBe(false);
    void m;
  });
  it('sends waves that can be got through, never one against the other but for a sandwich, and tells every screen of them', () => {
    const { m, all, g, run, own } = play(['a', 'b'], {}, false), met = new Set<number>(), sides: string[] = [];
    let waves = 0, told = 0;
    for (let t = 0; t < 3500 && m.phase === 'play'; t++) {
      run(1);
      const fresh = m.field.all.filter((w) => !met.has(w.id));
      if (fresh.length) { waves++; fresh.forEach((w) => met.add(w.id)); sides.push(String(fresh[0].side)); if (all[0].view.match!.walls?.some((w) => w.id === fresh[0].id)) told++; }
      const on = m.field.all.flatMap((w) => { const d = placeAt(w, m.tick), s = d === null ? null : sideAt(w, m.tick); return s !== null && Math.abs(d!) < EDGE ? [{ d: d!, s, twin: w.way.at(-1)! === -1.05 }] : []; });
      for (const a of on) for (const b of on) if (a !== b && a.s === opposite(b.s) && !a.twin && a.d + b.d < 0) expect(a.d + b.d, `at ${t}`).toBeGreaterThan(0.5);
    }
    void g; void own;
    expect(waves).toBeGreaterThan(30);
    expect(told).toBe(waves);
    expect(new Set(sides).size).toBe(4);
    expect(m.walls).toBeGreaterThan(30);
  }, 30000);
  it('bots last well into it, are not pushed through walls, and fall in the end', () => {
    const g = mcc(), a = g.join('a');
    expect(a.ask({ do: 'play', choice: g.choice({ game: 'hole_in_the_wall', mode: 'squads', map: 'coral_lagoon', rounds: 1, level: 'hard', bots: true } as never) })).toBeNull();
    const m = g.match() as HoleWall; g.run(900, () => m.phase === 'play');
    expect(m.inIt).toHaveLength(32);
    const stuck = new Map<string, number>();
    let inside = 0, half = 0, steps = 0;
    while (m.phase === 'play' && steps < 3700) {
      g.run(1); steps++;
      for (const s of m.inIt) { const p = s.up && s.bot ? m.body(s) : undefined, n = p && p.y > m.field.y - 0.5 && m.field.within(p.x, p.y, p.z, 1.8, m.tick, 0.1) ? (stuck.get(s.id) ?? 0) + 1 : 0; stuck.set(s.id, n); inside = Math.max(inside, n); }
      if (!half && m.inIt.filter((s) => s.up).length <= 16) half = m.played;
    }
    expect(m.phase).not.toBe('play');
    // (Where two meet at right angles they may pass somebody from one to the other for a moment.)
    expect(inside).toBeLessThanOrEqual(3);
    expect(half / 20).toBeGreaterThan(60);
    expect(half / 20).toBeLessThan(180);
  }, 60000);
});

describe('Hole in the Wall: from afar', () => {
  afterEach(() => { vi.restoreAllMocks(); });
  /**
   * Somebody `lag` ticks away who sees the walls as they were when that was
   * told, plays on by their own reckoning, and says which moment that was.
   */
  function afar(lag: number, cheat: 'none' | 'ignores' | 'freezes' | 'flies' = 'none', seed = 1) {
    const luck = new Random(seed * 77 + lag);
    vi.spyOn(Math, 'random').mockImplementation(() => luck.next());
    const { g, m, all, run, seat } = play(['a', 'b'], {}, false), me = all[0], guard = new MoveGuard(g.world, () => g.server.tickCount, () => 0, () => g.server.tickCount * 50);
    guard.gliders = g.world.gliders; g.server.guard = guard; me.p.lag = lag ? lag * 2 + 3 : 0;
    const f = m.field, mine = new GliderField(f.x, f.y, f.z, f.half), body = createPhysicsState(me.p.x, me.p.y, me.p.z), r = dice(seed), up: { at: number; f: () => void }[] = [];
    // (Of the floor as well they have a picture of their own, that hears of everything later.)
    const floor = new Map<string, number>(), key = (x: number, y: number, z: number) => `${x},${y},${z}`, news: { at: number; k: string; id: number }[] = [];
    for (let y = f.y - 4; y < f.y; y++) for (let z = -FLOOR; z <= FLOOR; z++) for (let x = -FLOOR; x <= FLOOR; x++) { const a = f.x - 0.5 + x, c = f.z - 0.5 + z; floor.set(key(a, y, c), g.world.getBlock(a, y, c)); }
    g.world.onBlockChanged((c) => { guard.blockChanged(c.x, c.y, c.z); news.push({ at: g.server.tickCount + lag, k: key(c.x, c.y, c.z), id: c.id }); });
    const own = { off: false, get size() { return cheat === 'ignores' ? 0 : mine.all.length; }, collide: (b: never, out: never) => { if (!own.off) mine.collide(b, out, mine.tick); } };
    const view = { tick: m.tick - lag }, world = new Proxy(g.world, { get: (o, k) => (k === 'getBlock' ? (x: number, y: number, z: number) => floor.get(key(x, y, z)) ?? o.getBlock(x, y, z) : k === 'getBlockOr' ? (x: number, y: number, z: number, or: number) => floor.get(key(x, y, z)) ?? o.getBlockOr(x, y, z, or) : k === 'gliders' ? own : Reflect.get(o, k, o)) });
    const trace: string[] = [], o0 = { t: 0 };
    let tp = me.p.teleportId, back = 0, yaw = 0, on: Partial<MoveInput> = {}; mine.tick = mine.was = view.tick;
    const said: ServerMessage[] = me.msgs; let read = said.length;
    const step = () => {
      for (; read < said.length; read++) { const q = said[read]; if (q.t === 'teleport') { Object.assign(body, { x: q.x, y: q.y, z: q.z, vx: 0, vy: 0, vz: 0 }); tp = q.tp; back++; } }
      const now = g.server.tickCount - lag;
      while (news.length && news[0].at <= g.server.tickCount) { const c = news.shift()!; if (floor.has(c.k)) floor.set(c.k, c.id); }
      mine.all = f.all.filter((w) => w.way[0] <= now);
      if (cheat !== 'freezes') mine.to(now);
      const h = poseHeight(false), b0 = { ...body };
      if (cheat !== 'ignores') mine.shove(body, h, (q, dx, dy, dz) => slide(world, q, PLAYER_WIDTH / 2, h, dx, dy, dz));
      const b1 = { ...body };
      if (r() < 0.12) { yaw = Math.atan2(body.x - f.x, body.z - f.z) + (r() - 0.5) * 2.4; on = { forward: r() < 0.75 ? 1 : 0, strafe: Math.floor(r() * 3) - 1, sprint: r() < 0.5 }; }
      tickPhysics(body, { ...still, ...(cheat === 'none' ? on : {}), jump: cheat === 'none' && r() < 0.06, yaw }, world);
      if (process.env.DBG) { const dd = (p: number, q: number) => (p - q).toFixed(3); void o0; trace.push(`${g.server.tickCount} w${mine.tick}(${mine.was}) ${(body.x - f.x).toFixed(2)},${(body.y - f.y).toFixed(2)},${(body.z - f.z).toFixed(2)} v ${body.vx.toFixed(2)},${body.vy.toFixed(2)},${body.vz.toFixed(2)} ${mine.all.map((q) => `w${q.id}/${sideAt(q, mine.tick)}@${placeAt(q, mine.tick)?.toFixed(2)}`).join(' ')} shove ${dd(b1.x, b0.x)},${dd(b1.y, b0.y)},${dd(b1.z, b0.z)} vy ${b0.vy.toFixed(2)}>${b1.vy.toFixed(2)} go ${dd(body.x, b1.x)},${dd(body.y, b1.y)},${dd(body.z, b1.z)} ${b0.onGround ? 'g' : '-'}${body.onGround ? 'g' : '-'} total ${guard.total} ${guard.why}`); }
      const msg = { t: 'move' as const, x: body.x, y: body.y, z: body.z, yaw, pitch: 0, onGround: body.onGround, flying: false, sprinting: body.sprinting, sneaking: body.crouching, jumped: body.jumped, tp, w: mine.tick };
      up.push({ at: g.server.tickCount + lag, f: () => g.server.handle('a', msg) });
      while (up.length && up[0].at <= g.server.tickCount) up.shift()!.f();
    };
    return { g, m, me, guard, body, run, seat, step, back: () => back, mine, trace };
  }
  it.each([[0], [2], [5], [9]])('somebody %i ticks away who plays by the rules is never put back, whatever walls do with them', (lag) => {
    let moves = 0, pushed = 0;
    for (let seed = +(process.env.FROM ?? 1); seed <= +(process.env.SEEDS ?? 4); seed++) {
      const o = afar(lag, 'none', seed + lag * 10), from = o.back();
      for (let t = 0; t < 1400 && o.m.phase === 'play' && o.seat('a').up; t++) { o.step(); o.run(1); moves++; if (o.mine.beside(o.body.x, o.body.y, o.body.z, o.mine.tick) !== null) pushed++; }
      if (process.env.DBG && o.guard.total) { const i = o.trace.findIndex((q) => !/total 0/.test(q)); writeFileSync(process.env.DBG, o.trace.slice(Math.max(0, i - 14 - lag * 2), i + 3).join('\n')); }
      expect(`${o.guard.total} ${o.guard.why}`.trim(), `lag ${lag} seed ${seed}`).toBe('0');
      // (Put somewhere but at the end: in the seats of those who look on.)
      expect(o.back() - from).toBeLessThanOrEqual(1);
    }
    expect(moves).toBeGreaterThan(600);
    expect(pushed).toBeGreaterThan(20);
  }, 600000);
  it.each([[0], [5]])('whoever lets walls go through themselves is taken along all the same (%i ticks away)', (lag) => {
    for (const cheat of ['ignores', 'freezes'] as const) {
      const o = afar(lag, cheat);
      for (let t = 0; t < 1500 && o.seat('a').up; t++) { o.step(); o.run(1); }
      expect(o.guard.total, cheat).toBeGreaterThan(0);
      expect(o.seat('a').up, cheat).toBe(false);
    }
  }, 60000);
});
