import { afterAll, beforeAll, expect, it } from 'vitest';
import { cleanChoice } from '../../src/mcc/games';
import { WAY_POINTS, type ParkourWarrior } from '../../src/mcc/games/parkourWarrior';
import type { MccView } from '../../src/mcc/view';
import { testApp } from './app';
import { BadLine } from './line';
import { NetPlayer, until, wait } from './player';

let app: Awaited<ReturnType<typeof testApp>>, line: BadLine;
beforeAll(async () => { app = await testApp(); line = new BadLine(app.port); line.oneWay = 140; line.jitter = 20; });
afterAll(async () => { line.close(); await app.stop(); });

const view = (n: NetPlayer) => (n.notice('mcc').at(-1) as { view: MccView } | undefined)?.view;
const mcc = (n: NetPlayer, a: unknown) => n.ask<{ why: string | null }>('mcc', a).then((r) => r.why);

it('Parkour Warrior over a slow line: a fall counts once, checkpoints only in order, and nobody gets on by saying so', async () => {
  const a = await NetPlayer.signUp(await line.open(), 'Way_1'), b = await NetPlayer.signUp(app.url, 'Way_2');
  const s = await a.ask('createServer', { name: 'Way', visibility: 'public', rules: { mode: 'mcc' } });
  await a.join(s.id, { view: 4 }); await b.join(s.id, { view: 4 });
  await until(() => view(a)?.here === 2 && view(b)?.at === 'lobby', 6000, 'both in the lobby');
  expect(await mcc(a, { do: 'play', choice: cleanChoice({ game: 'parkour_warrior', mode: 'race', map: 'ascent', rounds: 1 })! })).toBeNull();
  await until(() => view(b)?.matches[0]?.people === 1);
  expect(await mcc(b, { do: 'join', key: view(b)!.matches[0].key })).toBeNull();
  expect(await mcc(a, { do: 'begin' })).toBeNull();
  await until(() => view(a)?.match?.phase === 'play' && view(b)?.match?.phase === 'play', 45_000, 'the start');
  const room = app.room(s.id), m = room.mcc!.matches[0] as ParkourWarrior, seat = (n: NetPlayer) => m.seat(n.info.playerId)!, run = (n: NetPlayer) => m.runOf(seat(n)), { checks } = m.places;
  for (const bot of room.mcc!.botsOf(m)) bot.tick = () => undefined;

  // To a checkpoint on foot, from a few steps before it, with the keys of somebody far away.
  const before = (c: (typeof checks)[0]) => ({ x: c.x + Math.sin(c.yaw!) * 2.4, z: c.z + Math.cos(c.yaw!) * 2.4 });
  const n = checks.findIndex((c, i) => { const u = i % 3 === 1 && m.ground.under(before(c).x, c.y, before(c).z); return !!u && Math.abs(u.h - c.y) < 0.1; }), q = checks[n], yaw = q.yaw!;
  run(a).at = n - 1;
  room.server.teleport(app.body(a), before(q).x, q.y, before(q).z, yaw);
  await until(() => Math.hypot(a.p.x - q.x, a.p.z - q.z) < 3, 4000, 'being there');
  await wait(500);
  expect(run(a).at).toBe(n - 1);
  a.yaw = yaw; a.input = { forward: 1 }; await wait(600); a.input = {};

  await until(() => run(a).at === n, 4000, 'the checkpoint');
  await until(() => view(a)?.match?.run?.stage === n, 4000, 'its light on the screen');
  expect(seat(a).score).toBe(WAY_POINTS.main);

  // Off the edge, in full run: one fall, and back where one was, though the line is slow.
  a.yaw = yaw + Math.PI / 2; a.input = { forward: 1, sprint: true };
  await until(() => run(a).falls === 1, 8000, 'the fall');
  a.input = {};
  await wait(1500);
  expect(run(a).falls).toBe(1);
  expect(Math.hypot(a.p.x - q.x, a.p.z - q.z)).toBeLessThan(2.5);
  expect(app.body(a).stats.health).toBe(20);

  // Somebody who simply says they are further on is not believed.
  const at = { x: b.p.x, z: b.p.z }, end = checks[15];
  b.p.x = end.x; b.p.y = end.y; b.p.z = end.z;
  await wait(1200);
  expect(run(b).at).toBe(0);
  expect(Math.hypot(app.body(b).x - at.x, app.body(b).z - at.z)).toBeLessThan(6);
  expect(run(b).done).toBeNull();

  // A line that is cut: the run is kept, and goes on from the same checkpoint.
  a.close();
  await until(() => seat(a).away !== null, 8000, 'being away');
  const again = await a.again(app.url);
  await again.join(s.id, { view: 4 });
  await until(() => view(again)?.match?.run?.stage === n, 8000, 'the same run');
  expect(run(again).at).toBe(n);
  await until(() => Math.hypot(again.p.x - q.x, again.p.z - q.z) < 2, 6000, 'the same place');
  again.close(); b.close();
}, 120_000);
