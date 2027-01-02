import { afterAll, beforeAll, expect, it } from 'vitest';
import { cleanChoice } from '../../src/mcc/games';
import type { ParkourTag } from '../../src/mcc/games/parkourTag';
import type { MccView, News } from '../../src/mcc/view';
import { testApp } from './app';
import { NetPlayer, until, wait } from './player';

let app: Awaited<ReturnType<typeof testApp>>;
beforeAll(async () => { app = await testApp(); });
afterAll(() => app.stop());

const view = (n: NetPlayer) => (n.notice('mcc').at(-1) as { view: MccView } | undefined)?.view;
const mcc = (n: NetPlayer, a: unknown) => n.ask<{ why: string | null }>('mcc', a).then((r) => r.why);
/** Everything a player was told of the match, each number once. */
const told = (n: NetPlayer) => { const seen = new Map<number, News>(); for (const o of n.notice('mcc') as unknown as { view: MccView }[]) for (const e of o.view.match?.news ?? []) seen.set(e.n, e); return [...seen.values()]; };

it('Parkour Tag online: one hunts, the other runs, a touch counts once for both, and nobody else can tag', async () => {
  const [a, b] = await Promise.all(['Tag_1', 'Tag_2'].map((n) => NetPlayer.signUp(app.url, n)));
  const s = await a.ask('createServer', { name: 'Tag', visibility: 'public', rules: { mode: 'mcc' } });
  await a.join(s.id, { view: 4 }); await b.join(s.id, { view: 4 });
  await until(() => view(a)?.here === 2 && view(b)?.at === 'lobby', 4000, 'both in the lobby');
  expect(await mcc(a, { do: 'play', choice: cleanChoice({ game: 'parkour_tag', mode: '2v2', map: 'rooftops', rounds: 2 })! })).toBeNull();
  await until(() => view(b)?.matches[0]?.people === 1);
  expect(await mcc(b, { do: 'join', key: view(b)!.matches[0].key })).toBeNull();
  expect(await mcc(a, { do: 'begin' })).toBeNull();
  await until(() => view(a)?.match?.phase === 'count' && view(b)?.match?.phase === 'count', 15_000, 'the rooms');
  const room = app.room(s.id), m = room.mcc!.matches[0] as ParkourTag, sa = m.seat(a.info.playerId)!, sb = m.seat(b.info.playerId)!;
  expect(sa.team).not.toBe(sb.team);
  // a hunts; b leaves it to the bot of its side.
  expect(await mcc(a, { do: 'hunt' })).toBeNull();
  await until(() => view(a)?.match?.hunt?.mine === true, 3000, 'the hunter on the screen');
  expect(m.isHunter(sa)).toBe(true);
  if (!m.hunters.has(sb.team)) m.hunters.set(sb.team, m.inIt.find((o) => o.bot && o.team === sb.team)!);
  await until(() => view(a)?.match?.phase === 'play', 30_000, 'the start');
  for (const bot of room.mcc!.botsOf(m)) bot.tick = () => undefined;
  expect(a.inventory.slots[0]?.item).toBe('blockbound:blaze_rod');
  await until(() => b.inventory.slots[0]?.item === 'blockbound:ender_eye');
  // Runner Vision: b sees who comes, for three seconds.
  b.now({ t: 'useItem', yaw: 0, pitch: 0 });
  await until(() => !!view(b)?.match?.outline?.includes(a.info.playerId), 3000, 'the vision');
  // Side by side, and a touch.
  const body = app.body(b), spot = [[1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]].map(([dx, dz]) => ({ x: body.x + dx, z: body.z + dz })).find((q) => { const u = m.arena.under(q.x, body.y, q.z); return u && Math.abs(u.h - body.y) < 0.1; })!;
  room.server.teleport(app.body(a), spot.x, body.y, spot.z, Math.atan2(-(body.x - spot.x), -(body.z - spot.z)));
  await wait(400);
  // Whoever runs cannot tag.
  b.now({ t: 'attack', id: app.body(a).entityId });
  await wait(200);
  expect(sa.up).toBe(true);
  a.now({ t: 'attack', id: app.body(b).entityId });
  await until(() => view(b)?.match?.you?.up === false, 3000, 'being out');
  expect([sa.kills, sb.deaths]).toEqual([1, 1]);
  await until(() => told(a).some((e) => e.how === 'tagged') && told(b).some((e) => e.how === 'tagged'), 3000, 'the news on both screens');
  expect(told(a).filter((e) => e.how === 'tagged').length).toBe(1);
  expect(told(b).filter((e) => e.how === 'tagged').length).toBe(1);
  // Out: looking on, and seen by nobody.
  expect(b.mode).toBe('spectator');
  m.timer = 1;
  await until(() => m.round === 2, 15_000, 'round two');
  // (Their page hears of it a moment after the server has begun it.)
  await until(() => b.mode !== 'spectator', 3_000, 'in play again');
  a.close(); b.close();
}, 100_000);
