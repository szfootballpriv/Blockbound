import { afterAll, beforeAll, expect, it } from 'vitest';
import { cleanChoice } from '../../src/mcc/games';
import type { Tgttos } from '../../src/mcc/games/tgttos';
import type { MccView } from '../../src/mcc/view';
import { testApp } from './app';
import { BadLine } from './line';
import { NetPlayer, until, wait } from './player';

let app: Awaited<ReturnType<typeof testApp>>, line: BadLine;
beforeAll(async () => { app = await testApp(); line = new BadLine(app.port); line.oneWay = 140; line.jitter = 20; });
afterAll(async () => { line.close(); await app.stop(); });

const view = (n: NetPlayer) => (n.notice('mcc').at(-1) as { view: MccView } | undefined)?.view;
const mcc = (n: NetPlayer, a: unknown) => n.ask<{ why: string | null }>('mcc', a).then((r) => r.why);

it('To Get to the Other Side over a slow line: the server alone says who is through, and when', async () => {
  const a = await NetPlayer.signUp(await line.open(), 'Hen_1'), b = await NetPlayer.signUp(app.url, 'Hen_2');
  const s = await a.ask('createServer', { name: 'Hens', visibility: 'public', rules: { mode: 'mcc' } });
  await a.join(s.id, { view: 4 }); await b.join(s.id, { view: 4 });
  await until(() => view(a)?.here === 2 && view(b)?.at === 'lobby', 6000, 'both in the lobby');
  expect(await mcc(a, { do: 'play', choice: cleanChoice({ game: 'tgttos', mode: 'race', map: 'cliffs', rounds: 1 })! })).toBeNull();
  await until(() => view(b)?.matches[0]?.people === 1);
  expect(await mcc(b, { do: 'join', key: view(b)!.matches[0].key })).toBeNull();
  const room = app.room(s.id), m = room.mcc!.matches[0] as Tgttos;
  m.force = 'none';
  expect(await mcc(a, { do: 'begin' })).toBeNull();
  await until(() => view(a)?.match?.phase === 'play' && view(b)?.match?.phase === 'play', 45_000, 'the start');
  const seat = (n: NetPlayer) => m.seat(n.info.playerId)!, race = (n: NetPlayer) => m.raceOf(seat(n)), hens = m.places.hens;
  for (const bot of room.mcc!.botsOf(m)) bot.tick = () => undefined;
  const at = (n: NetPlayer) => { const p = app.body(n); return m.places.start.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < 1.2); };
  expect(at(a) && at(b)).toBe(true);

  // Off at full speed with the keys of somebody far away: further along, on both screens.
  a.yaw = 0; a.input = { forward: 1, sprint: true }; await wait(1200); a.input = {};
  await until(() => (view(b)?.match?.race?.all.find((o) => o.id === a.info.playerId)?.far ?? 0) > 1, 4000, 'being ahead on the other screen');
  expect(view(a)!.match!.race!.place).toBeLessThan(view(b)!.match!.race!.place);

  // Whoever only says they are at the other side is not believed, nor is a blow at a chicken from there.
  const hen = hens[0], was = { x: b.p.x, z: b.p.z };
  b.p.x = hen.x; b.p.y = hen.y; b.p.z = hen.z + 1.5;
  b.now({ t: 'attack', id: m.henAt(hen)! });
  await wait(1000);
  expect(race(b).done).toBeNull();
  expect(Math.hypot(app.body(b).x - was.x, app.body(b).z - was.z)).toBeLessThan(8);

  // A fall: counted once, and back at the start, though the line is slow.
  room.server.teleport(app.body(a), m.ox + 0.5, m.plan.kill + 3, m.oz + 30.5);
  await until(() => race(a).falls === 1, 6000, 'the fall');
  await wait(1200);
  expect(race(a).falls).toBe(1); expect(at(a)).toBe(true);
  await until(() => Math.hypot(a.p.x - app.body(a).x, a.p.z - app.body(a).z) < 1, 4000, 'seeing oneself at the start');

  // The line is cut, and the place in the race is kept.
  const far = m.places.lanes[0][3];
  room.server.teleport(app.body(a), far.x, far.y, far.z);
  await until(() => Math.hypot(a.p.x - far.x, a.p.z - far.z) < 1.5, 4000, 'being on the way');
  await wait(500);
  a.close();
  await until(() => seat(a).away !== null, 8000, 'being away');
  const again = await a.again(app.url);
  await again.join(s.id, { view: 4 });
  await until(() => view(again)?.match?.race !== undefined && Math.hypot(again.p.x - far.x, again.p.z - far.z) < 2, 8000, 'the same place');

  // Two at the same chicken, one after the other: each through once, in that order, with the right points.
  const go = async (n: NetPlayer) => { const h = hens[1]; room.server.teleport(app.body(n), h.x, h.y - 1, h.z + 1.8); await until(() => Math.hypot(n.p.x - h.x, n.p.z - h.z - 1.8) < 0.5, 4000, 'the chickens'); n.now({ t: 'attack', id: m.henAt(h)! }); n.now({ t: 'attack', id: m.henAt(h)! }); await until(() => race(n).done !== null, 4000, 'the finish'); };
  await go(b); await go(again);
  expect([race(b).place, race(again).place]).toEqual([1, 2]);
  expect([seat(b).score, seat(again).score]).toEqual([120, 114]);
  await until(() => view(again)?.match?.race?.done === true, 4000, 'being told');
  const told = view(b)!.match!.news.filter((o) => o.what === 'finish');
  expect(told.map((o) => [o.place, o.pts])).toEqual([[1, 120], [2, 114]]);
  again.close(); b.close();
}, 120_000);
