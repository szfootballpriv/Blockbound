import { afterAll, beforeAll, expect, it } from 'vitest';
import { cleanChoice } from '../../src/mcc/games';
import type { HoleWall } from '../../src/mcc/games/holeWall';
import type { MccView } from '../../src/mcc/view';
import { poseHeight, PLAYER_WIDTH, tickPhysics } from '../../src/player/physics';
import { slide } from '../../src/player/shove';
import { GliderField, type Glider } from '../../src/world/gliding';
import { testApp } from './app';
import { BadLine } from './line';
import { NetPlayer, until, wait } from './player';

let app: Awaited<ReturnType<typeof testApp>>, line: BadLine;
beforeAll(async () => { app = await testApp(); line = new BadLine(app.port); line.oneWay = 140; line.jitter = 20; });
afterAll(async () => { line.close(); await app.stop(); });

const view = (n: NetPlayer) => (n.notice('mcc').at(-1) as { view: MccView } | undefined)?.view;
const mcc = (n: NetPlayer, a: unknown) => n.ask<{ why: string | null }>('mcc', a).then((r) => r.why);

/** As the game does it: walls stand where they were in the moment that is shown, take one along, and one says which moment that was. `cheat`: they are not there for this one. */
function walls(n: NetPlayer, before: () => void = () => undefined) {
  const own = { cheat: false, field: null as GliderField | null };
  n.tick = () => {
    n.link?.tick();
    const m = view(n)?.match, at = m?.walled, fields = n.world.gliders.fields;
    if (!at) { fields.clear(); own.field = null; }
    else {
      const now = Math.round(n.link!.playback.showing ?? view(n)!.tick);
      let f = own.field;
      if (!f || f.x !== at.x || f.z !== at.z) { own.field = f = new GliderField(at.x, at.y, at.z, at.half); f.tick = f.was = now; }
      const ids = new Set((m.walls ?? []).map((g) => g.id));
      f.all = m.walls?.length ? [...f.all.filter((g) => !ids.has(g.id) && g.way[g.way.length - 2] >= f!.tick - 10), ...m.walls] : [];
      f.to(now);
      fields.clear(); if (!own.cheat) fields.set('', f);
    }
    if (!n.away && !n.stats?.dead && n.world.isLoadedAt(n.p.x, n.p.z)) {
      before();
      const h = poseHeight(false);
      if (n.mode !== 'spectator' && !own.cheat) own.field?.shove(n.p, h, (q, dx, dy, dz) => slide(n.world, q, PLAYER_WIDTH / 2, h, dx, dy, dz));
      tickPhysics(n.p, { forward: 0, strafe: 0, jump: false, descend: false, sneak: false, sprint: false, yaw: n.yaw, speed: n.stats?.speed ?? 1, ...n.input } as never, n.world);
      n.do({ t: 'move', x: n.p.x, y: n.p.y, z: n.p.z, yaw: n.yaw, pitch: n.pitch, onGround: n.p.onGround, flying: n.p.flying, sprinting: n.p.sprinting, sneaking: n.p.crouching, jumped: n.p.jumped, tp: n.tp, ...(own.field ? { w: own.field.tick } : {}) });
    }
    n.link?.flush();
  };
  return own;
}

it('Hole in the Wall over a slow line: real walls got through, one that takes along, one that is not believed, a line that is cut, and the end', async () => {
  const a = await NetPlayer.signUp(await line.open(), 'Wall_1'), b = await NetPlayer.signUp(app.url, 'Wall_2');
  const s = await a.ask('createServer', { name: 'Walls', visibility: 'public', rules: { mode: 'mcc' } });
  await a.join(s.id, { view: 4 }); await b.join(s.id, { view: 4 });
  await until(() => view(a)?.here === 2 && view(b)?.at === 'lobby', 6000, 'both in the lobby');
  expect(await mcc(a, { do: 'play', choice: cleanChoice({ game: 'hole_in_the_wall', mode: 'solo', map: 'coral_lagoon', rounds: 1 })! })).toBeNull();
  await until(() => view(b)?.matches[0]?.people === 1);
  expect(await mcc(b, { do: 'join', key: view(b)!.matches[0].key })).toBeNull();
  const room = app.room(s.id), m = room.mcc!.matches[0] as HoleWall, own = m as never as { sendAt: number; crossing: { at: number }[]; played: number };
  const seat = (n: NetPlayer) => m.seat(n.info.playerId)!, guard = room.guard;
  // Both look for the hole of whatever comes next and walk to it, by what is on their own screen.
  let steer = true;
  const seek = (n: NetPlayer) => () => {
    if (!steer || n.mode === 'spectator') return;
    const c = m.coming(n.p), f = m.field, to = c?.at ?? { x: f.x, z: f.z, jump: false }, dx = to.x - n.p.x, dz = to.z - n.p.z, d = Math.hypot(dx, dz);
    n.yaw = Math.atan2(-dx, -dz);
    n.input = { forward: d > 0.25 ? Math.min(1, d) : 0, sprint: d > 2, jump: !!c?.at?.jump && c.gap < 2.2 };
  };
  const wa = walls(a, seek(a)), wb = walls(b, seek(b));
  expect(await mcc(a, { do: 'begin' })).toBeNull();
  await until(() => view(a)?.match?.phase === 'play' && view(b)?.match?.phase === 'play', 45_000, 'the start');
  for (const bot of room.mcc!.botsOf(m)) bot.tick = () => undefined;
  expect(m.inIt.length).toBe(8);

  // A while of the real thing at the second speed: nobody who plays by the rules is ever put back, and both see the same walls.
  own.played = 31 * 20;
  const from = guard.total, both = new Set<string>();
  for (let i = 0; i < 200 && m.phase === 'play' && (seat(a).up || seat(b).up); i++) {
    await wait(100);
    const [p, q] = [view(a)?.match?.walls ?? [], view(b)?.match?.walls ?? []];
    for (const g of p) if (q.some((o) => o.id === g.id && JSON.stringify(o) === JSON.stringify(g))) both.add(String(g.id));
  }
  expect(guard.total - from, guard.why).toBe(0);
  expect(both.size).toBeGreaterThanOrEqual(3);
  expect(Math.max(m.passed.get(seat(a)) ?? 0, m.passed.get(seat(b)) ?? 0), `${m.walls} walls, up ${seat(a).up} ${seat(b).up}`).toBeGreaterThanOrEqual(2);

  // From here on the walls of this test, and both stand still. (Whoever fell is up again for it.)
  steer = false; a.input = {}; b.input = {};
  const quiet = setInterval(() => { own.sendAt = Infinity; }, 20);
  own.sendAt = Infinity; m.field.all = []; own.crossing = []; own.played = 0; (m as never as { host: { changed(): void } }).host.changed();
  for (const n of [a, b]) if (!seat(n).up) { seat(n).up = true; seat(n).down = null; room.server.setGameMode(app.body(n), 'survival'); }
  const all = (1 << 19) - 1, send = (holes: number[], ticks: number, side: 0 | 1 | 2 | 3 = 0) => {
    const t = m.tick + 2, g: Glider = { id: 5000 + t, side, rows: [0, 1, 2, 3, 4].map((y) => (y < 2 ? holes.reduce((r, x) => r & ~(1 << x + 9), all) : all)), way: [t, -18, t + ticks, 13], look: 0 };
    m.field.all = [g]; own.crossing = [{ at: t + ticks - 10 }]; (m as never as { host: { changed(): void } }).host.changed();
  };
  const to = async (n: NetPlayer, x: number, z: number) => { room.server.teleport(app.body(n), m.field.x + x, m.field.y, m.field.z + z); await until(() => Math.hypot(n.p.x - m.field.x - x, n.p.z - m.field.z - z) < 0.3, 4000, 'being there'); await wait(400); };
  await to(a, -3, 2); await to(b, 4, 2);
  expect([a.mode, b.mode]).toEqual(['survival', 'survival']);

  // A hole for each of them: both are still there, and it is worth two points to each.
  const score = [seat(a).score, seat(b).score], put = guard.total;
  send([-3, 4], 100);
  await until(() => view(b)?.match?.walls?.length === 1 && view(a)?.match?.walls?.length === 1, 2000, 'the wall on both screens');
  await until(() => seat(a).score === score[0] + 2 && seat(b).score === score[1] + 2, 8000, 'two points each');
  await wait(700);
  expect(Math.hypot(a.p.x - m.field.x + 3, a.p.z - m.field.z - 2)).toBeLessThan(0.1);
  expect(guard.total - put, guard.why).toBe(0);

  // The line of one is cut with nothing on its way: the place is kept, and they see the next wall like everybody.
  a.close();
  await until(() => seat(a).away !== null, 8000, 'being away');
  const again = await a.again(app.url), wc = walls(again);
  await again.join(s.id, { view: 4 });
  await until(() => view(again)?.match?.phase === 'play' && Math.hypot(again.p.x - m.field.x + 3, again.p.z - m.field.z - 2) < 1, 8000, 'the same place');
  expect(seat(again).up).toBe(true); void wa; void wc;

  // One for whom walls are not there: what they say is not believed, and the wall takes them along all the same.
  wb.cheat = true;
  const told = guard.total;
  await to(again, -3, 2);
  send([-3], 100);
  await until(() => guard.total > told, 8000, 'not being believed');
  await until(() => !seat(b).up, 12_000, 'being out');
  expect(seat(again).up).toBe(true);
  await until(() => view(b)?.match?.you?.up === false && b.mode === 'spectator', 4000, 'looking on');

  // The last wall has no hole: it pushes this one off the floor on their own screen, and down they go.
  await wait(600);
  const before = guard.total;
  send([], 90);
  let pushed = false;
  await until(() => { if (again.p.z - m.field.z > 4 && again.p.y > m.field.y - 0.5) pushed = true; return !seat(again).up; }, 12_000, 'falling');
  expect(pushed).toBe(true); expect(guard.total - before, guard.why).toBe(0);
  for (const o of m.inIt.filter((o) => o.up && o.bot).slice(1)) room.server.teleport(m.body(o)!, m.field.x, 20, m.field.z);
  await until(() => view(b)?.match?.results, 30_000, 'the results');
  clearInterval(quiet);
  const r = view(b)!.match!.results!;
  expect(r.length).toBe(8); expect(r.map((o) => o.score)).toEqual(r.map((o) => o.score).sort((x, y) => y - x));
  expect(room.server.world.gliders.size).toBe(0);
  again.close(); b.close();
}, 180_000);
